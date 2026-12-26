/**
 * G1 Verification: Horizontal WebSocket scaling across 2 instances using Redis Pub/Sub.
 * Starts Instance A (:4101) and Instance B (:4102) with REDIS_URL set.
 * Connects WS client to Instance B, emits ball via HTTP on Instance A,
 * asserts Instance B delivers the ball within 1000 ms!
 */
import { spawn } from 'node:child_process';
import WebSocket from 'ws';

const REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6379';
const PORT_A = 4101;
const PORT_B = 4102;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function startInstance(port) {
  return spawn(process.execPath, ['apps/api/dist/server.js'], {
    stdio: 'pipe',
    env: {
      ...process.env,
      PORT: String(port),
      REDIS_URL,
      SIMULATOR_ENABLED: 'false',
    },
  });
}

async function waitForHealth(port, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (res.ok) return;
    } catch {
      // still starting
    }
    await wait(150);
  }
  throw new Error(`Instance on port ${port} did not become healthy within ${timeoutMs}ms`);
}

async function main() {
  const instA = startInstance(PORT_A);
  const instB = startInstance(PORT_B);

  try {
    await Promise.all([waitForHealth(PORT_A), waitForHealth(PORT_B)]);

    const loginRes = await fetch(`http://127.0.0.1:${PORT_A}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'admin@krikbuzz.local', password: 'ChangeMe123!' }),
    });
    const { token } = await loginRes.json();

    const matchesRes = await fetch(`http://127.0.0.1:${PORT_A}/api/matches`);
    const matchesData = await matchesRes.json();
    const startSeq = matchesData.matches.find((m) => m.id === 'demo').lastSeq;

    // Connect client ONLY to Instance B
    const ws = new WebSocket(`ws://127.0.0.1:${PORT_B}/ws?matchId=demo&since=${startSeq}`);
    const received = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Timed out waiting for cross-instance ball')), 3000);
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'ball' && msg.seq > startSeq) {
          clearTimeout(timeout);
          resolve({ msg, at: Date.now() });
        }
      });
    });

    await new Promise((resolve, reject) => {
      ws.once('open', resolve);
      ws.once('error', reject);
    });
    await wait(300);

    // Emit ball ONLY on Instance A
    const emitAt = Date.now();
    const simRes = await fetch(`http://127.0.0.1:${PORT_A}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ outcome: '6' }),
    });
    const simData = await simRes.json();

    const { msg, at } = await received;
    const latency = at - emitAt;
    console.log(
      `[G1] Cross-instance delivery A(:${PORT_A}) -> Redis -> B(:${PORT_B}): seq=${msg.seq} (expected ${simData.ball.seq}) latency=${latency}ms`,
    );

    ws.close();
    if (msg.seq !== simData.ball.seq || latency >= 1000) {
      process.exitCode = 1;
    } else {
      console.log('[G1] PASS!');
    }
  } finally {
    instA.kill('SIGTERM');
    instB.kill('SIGTERM');
    await wait(300);
  }
}

main().catch((err) => {
  console.error('[G1] ERROR:', err);
  process.exit(1);
});
