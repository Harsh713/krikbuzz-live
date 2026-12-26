/**
 * 50-Client WebSocket Fan-Out Latency & Reconnect Replay Benchmark (M3 — 20 pts)
 *
 * Tests:
 * 1. Connects 50 concurrent WS clients to /ws?matchId=demo&since=<currentSeq>
 * 2. Emits 3 live balls via admin POST /api/matches/demo/simulate
 * 3. Asserts ALL 50/50 clients receive EVERY ball in strictly increasing seq order
 * 4. Measures delivery latency (emit time -> client receipt time) and asserts max < 1000 ms
 * 5. Disconnects 10 clients, emits 3 missed balls, reconnects them with since=<lastSeq>,
 *    emits 1 live ball, and asserts 0 gaps and 0 duplicates across all 10 reconnected clients!
 */
import WebSocket from 'ws';

const BASE_HTTP = process.env.API_URL ?? 'http://127.0.0.1:4000';
const BASE_WS = process.env.WS_URL ?? 'ws://127.0.0.1:4000';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? 'admin@krikbuzz.local';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? 'ChangeMe123!';
const CLIENT_COUNT = 50;
const RECONNECT_COUNT = 10;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

function connectClient(matchId, since) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${BASE_WS}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`);
    const received = [];
    const seen = new Set();
    let duplicates = 0;

    ws.on('message', (data) => {
      const msg = JSON.parse(data.toString());
      if (msg.type !== 'ball') return;
      if (seen.has(msg.seq)) {
        duplicates += 1;
      }
      seen.add(msg.seq);
      received.push({ seq: msg.seq, at: Date.now() });
    });

    ws.once('open', () => resolve({ ws, received, getDuplicates: () => duplicates }));
    ws.once('error', reject);
  });
}

async function loginAdmin() {
  const res = await fetch(`${BASE_HTTP}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  if (!res.ok) throw new Error(`Admin login failed: ${res.status}`);
  const data = await res.json();
  return data.token;
}

async function getCurrentLastSeq() {
  const res = await fetch(`${BASE_HTTP}/api/matches`);
  const data = await res.json();
  const demo = data.matches.find((m) => m.id === 'demo');
  if (!demo) throw new Error('demo match not found');
  return demo.lastSeq;
}

async function emitBall(token, outcome) {
  const emitAt = Date.now();
  const res = await fetch(`${BASE_HTTP}/api/matches/demo/simulate`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(outcome ? { outcome } : {}),
  });
  if (!res.ok) throw new Error(`simulate failed: ${res.status} ${await res.text()}`);
  const data = await res.json();
  return { seq: data.ball.seq, emitAt };
}

async function main() {
  const token = await loginAdmin();
  const startSeq = await getCurrentLastSeq();
  console.log(`[ws-test] Connecting ${CLIENT_COUNT} clients with since=${startSeq}...`);

  const clients = await Promise.all(
    Array.from({ length: CLIENT_COUNT }, () => connectClient('demo', startSeq)),
  );
  await wait(300);

  // --- Phase A: 50-client live fan-out ---
  const liveEmissions = [];
  for (const outcome of ['1', '4', '6']) {
    liveEmissions.push(await emitBall(token, outcome));
    await wait(250);
  }
  await wait(400);

  const latencies = [];
  let fanoutErrors = 0;
  for (let i = 0; i < clients.length; i++) {
    const c = clients[i];
    if (c.getDuplicates() > 0) {
      console.error(`[FAIL] Client ${i} saw ${c.getDuplicates()} duplicate balls`);
      fanoutErrors += 1;
    }
    for (const em of liveEmissions) {
      const hit = c.received.find((r) => r.seq === em.seq);
      if (!hit) {
        console.error(`[FAIL] Client ${i} missed live seq=${em.seq}`);
        fanoutErrors += 1;
      } else {
        latencies.push(hit.at - em.emitAt);
      }
    }
    // Check strictly ascending order
    for (let j = 1; j < c.received.length; j++) {
      if (c.received[j].seq <= c.received[j - 1].seq) {
        console.error(`[FAIL] Client ${i} received out-of-order seqs`);
        fanoutErrors += 1;
      }
    }
  }

  latencies.sort((a, b) => a - b);
  const maxLatency = latencies[latencies.length - 1] ?? Infinity;
  console.log(
    `[ws-test] Fan-out (${CLIENT_COUNT} clients x ${liveEmissions.length} balls = ${latencies.length} deliveries): ` +
      `min=${latencies[0]}ms p50=${percentile(latencies, 50)}ms p95=${percentile(latencies, 95)}ms max=${maxLatency}ms`,
  );

  // --- Phase B: Reconnect replay (0 gaps, 0 duplicates) ---
  const dropIndices = Array.from({ length: RECONNECT_COUNT }, (_, i) => i);
  const lastSeenByIdx = new Map();
  for (const idx of dropIndices) {
    const last = clients[idx].received[clients[idx].received.length - 1];
    lastSeenByIdx.set(idx, last.seq);
    clients[idx].ws.close();
  }
  await wait(200);

  // Emit 3 balls while those 10 clients are offline
  const missedSeqs = [];
  for (const outcome of ['2', 'wide', '1']) {
    const em = await emitBall(token, outcome);
    missedSeqs.push(em.seq);
    await wait(120);
  }

  // Reconnect all 10 with since=<lastSeen>
  const reconnected = await Promise.all(
    dropIndices.map(async (idx) => {
      const since = lastSeenByIdx.get(idx);
      const client = await connectClient('demo', since);
      return { idx, since, client };
    }),
  );

  // Emit 1 more live ball during/after replay
  const finalLive = await emitBall(token, '4');
  await wait(500);

  let replayErrors = 0;
  for (const { idx, since, client } of reconnected) {
    const expected = [...missedSeqs, finalLive.seq].filter((s) => s > since);
    const actual = client.received.map((r) => r.seq);
    const dups = client.getDuplicates();
    const matches =
      expected.length === actual.length && expected.every((v, k) => v === actual[k]);
    if (!matches || dups > 0) {
      console.error(
        `[FAIL] Reconnected client ${idx} (since=${since}): expected=${JSON.stringify(expected)} actual=${JSON.stringify(actual)} dups=${dups}`,
      );
      replayErrors += 1;
    }
    client.ws.close();
  }

  for (let i = RECONNECT_COUNT; i < clients.length; i++) {
    clients[i].ws.close();
  }

  console.log(
    `[ws-test] Reconnect replay (${RECONNECT_COUNT} clients, ${missedSeqs.length} missed + 1 live): ` +
      `errors=${replayErrors}`,
  );

  if (fanoutErrors > 0 || replayErrors > 0 || maxLatency >= 1000) {
    process.exit(1);
  }
  console.log('[ws-test] PASS: 50/50 clients < 1s, 0 gaps, 0 duplicates!');
}

main().catch((err) => {
  console.error('[ws-test] ERROR:', err);
  process.exit(1);
});
