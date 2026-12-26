/**
 * Evaluator Contract Test Suite — verifies EVERY required REST & WebSocket endpoint verbatim.
 * Usage: node tests/contract/contract.test.mjs
 * Targets API_URL (default http://127.0.0.1:4000) and WS_URL (default ws://127.0.0.1:4000).
 */
import assert from 'node:assert/strict';
import WebSocket from 'ws';

const API_URL = (process.env.API_URL ?? 'http://127.0.0.1:4000').replace(/\/+$/, '');
const WS_URL = (process.env.WS_URL ?? API_URL.replace(/^http/i, 'ws')).replace(/\/+$/, '');
const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? 'admin@krikbuzz.local';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? 'ChangeMe123!';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function req(path, opts = {}) {
  const res = await fetch(`${API_URL}${path}`, {
    ...opts,
    headers: { 'content-type': 'application/json', ...(opts.headers ?? {}) },
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, headers: res.headers, body };
}

async function run() {
  const passed = [];
  const check = async (name, fn) => {
    await fn();
    passed.push(name);
    console.log(`  ✓ ${name}`);
  };

  console.log(`[contract] Running against ${API_URL}`);

  let fanToken = '';
  let adminToken = '';
  const fanEmail = `contract_fan_${Date.now()}@test.local`;
  const fanPassword = 'Password123';

  await check('GET /api/health -> { status: "ok" }', async () => {
    const r = await req('/api/health');
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, { status: 'ok' });
  });

  await check('POST /api/auth/signup -> { token, user } with forced role=fan', async () => {
    const r = await req('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        email: fanEmail,
        password: fanPassword,
        name: 'Contract Fan',
        role: 'admin', // Must be ignored!
      }),
    });
    assert.equal(r.status, 201);
    assert.equal(typeof r.body.token, 'string');
    assert.equal(r.body.user.role, 'fan');
    assert.equal(r.body.user.passwordHash, undefined);
    fanToken = r.body.token;
  });

  await check('POST /api/auth/login -> { token, user } for fan & admin', async () => {
    const fanRes = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: fanEmail, password: fanPassword }),
    });
    assert.equal(fanRes.status, 200);
    assert.equal(fanRes.body.user.role, 'fan');

    const adminRes = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
    });
    assert.equal(adminRes.status, 200);
    assert.equal(adminRes.body.user.role, 'admin');
    adminToken = adminRes.body.token;
  });

  let startSeq = 0;
  await check('GET /api/matches includes always-live demo match', async () => {
    const r = await req('/api/matches');
    assert.equal(r.status, 200);
    const demo = r.body.matches.find((m) => m.id === 'demo');
    assert.ok(demo, 'demo match missing');
    startSeq = demo.lastSeq;
  });

  await check('POST /api/matches/demo/simulate enforces admin-only (401/403/201)', async () => {
    const noAuth = await req('/api/matches/demo/simulate', { method: 'POST' });
    assert.equal(noAuth.status, 401);

    const asFan = await req('/api/matches/demo/simulate', {
      method: 'POST',
      headers: { authorization: `Bearer ${fanToken}` },
    });
    assert.equal(asFan.status, 403);

    const asAdmin = await req('/api/matches/demo/simulate', {
      method: 'POST',
      headers: { authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ outcome: '4' }),
    });
    assert.equal(asAdmin.status, 201);
    assert.equal(asAdmin.body.ball.type, 'ball');
    assert.ok(Number.isInteger(asAdmin.body.ball.seq) && asAdmin.body.ball.seq > startSeq);
  });

  await check('GET /api/matches/demo/balls?since=<seq> returns strictly newer balls', async () => {
    const r = await req(`/api/matches/demo/balls?since=${startSeq}`);
    assert.equal(r.status, 200);
    assert.ok(Array.isArray(r.body.balls) && r.body.balls.length >= 1);
    for (let i = 0; i < r.body.balls.length; i++) {
      assert.ok(r.body.balls[i].seq > startSeq);
      if (i > 0) assert.ok(r.body.balls[i].seq > r.body.balls[i - 1].seq);
    }
  });

  await check('WS /ws?matchId=demo&since=<seq> replays missed balls then streams live', async () => {
    const ws = new WebSocket(`${WS_URL}/ws?matchId=demo&since=${startSeq}`);
    const received = [];
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'ball') received.push(msg.seq);
    });
    await new Promise((resolve, reject) => {
      ws.once('open', resolve);
      ws.once('error', reject);
    });
    await wait(250);
    const liveEmit = await req('/api/matches/demo/simulate', {
      method: 'POST',
      headers: { authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ outcome: '6' }),
    });
    await wait(350);
    ws.close();

    assert.ok(received.includes(liveEmit.body.ball.seq), 'missing live ball on WS');
    assert.ok(received.every((s) => s > startSeq), 'received seq <= since');
    for (let i = 1; i < received.length; i++) {
      assert.ok(received[i] > received[i - 1], 'WS ball seqs not strictly increasing');
    }
  });

  await check('POST /api/matches/demo/predictions enforces auth & bucket enum', async () => {
    const noAuth = await req('/api/matches/demo/predictions', {
      method: 'POST',
      body: JSON.stringify({ innings: 1, over: 5, bucket: '6-10' }),
    });
    assert.equal(noAuth.status, 401);

    const badBucket = await req('/api/matches/demo/predictions', {
      method: 'POST',
      headers: { authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ innings: 1, over: 5, bucket: '99+' }),
    });
    assert.equal(badBucket.status, 400);
  });

  await check('GET /api/matches/demo/leaderboard returns array', async () => {
    const r = await req('/api/matches/demo/leaderboard');
    assert.equal(r.status, 200);
    assert.ok(Array.isArray(r.body.leaderboard));
  });

  await check('POST /api/matches/demo/chat moderates abuse (422) & rate-limits (429)', async () => {
    const abused = await req('/api/matches/demo/chat', {
      method: 'POST',
      headers: { authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ text: 'You are an idiot' }),
    });
    assert.equal(abused.status, 422);

    const statuses = [];
    for (let i = 1; i <= 6; i++) {
      const r = await req('/api/matches/demo/chat', {
        method: 'POST',
        headers: { authorization: `Bearer ${fanToken}` },
        body: JSON.stringify({ text: `Go team! Cheer #${i}` }),
      });
      statuses.push(r.status);
    }
    assert.ok(statuses.includes(429), `expected 429 in ${JSON.stringify(statuses)}`);
  });

  await check('POST /api/matches/demo/ask returns grounded answer & refuses unknown', async () => {
    const top = await req('/api/matches/demo/ask', {
      method: 'POST',
      body: JSON.stringify({ question: 'Who is the top scorer?' }),
    });
    assert.equal(top.status, 200);
    assert.equal(typeof top.body.answer, 'string');
    assert.ok(top.body.answer.length > 5);

    const refused = await req('/api/matches/demo/ask', {
      method: 'POST',
      body: JSON.stringify({ question: 'What is the weather in Mumbai?' }),
    });
    assert.equal(refused.status, 200);
    assert.equal(refused.body.refused, true);
  });

  console.log(`\n[contract] ALL ${passed.length} CONTRACT CHECKS PASSED!`);
}

run().catch((err) => {
  console.error('[contract] FAILED:', err);
  process.exit(1);
});
