# 06 — Evaluation Walkthrough Prep

The problem statement explicitly notes the walkthrough will ask three questions. Here are crisp, honest, production-grade answers grounded in our architecture.

---

## Q1: How does a reconnecting fan get missed balls (without gaps or duplicates)?

**Short answer:** Monotonic `seq` + server-side `REPLAYING` buffer + client-side `Map<seq, Ball>` deduplication.

**Detailed walkthrough:**
1. Every delivery is assigned a strictly increasing integer `seq` inside a PostgreSQL transaction using `SELECT last_seq FROM matches WHERE id = $1 FOR UPDATE`. Even when the `demo` match loops to a new cycle, `seq` keeps climbing (only `cycle` increments).
2. The client persists `lastSeq` and reconnects to `/ws?matchId=demo&since=<lastSeq>` with jittered exponential backoff.
3. On connect, the server does **not** just query the DB first and subscribe second (that creates a classic race condition where a ball emitted *between* query and subscribe is permanently lost!). Instead:
   - First, mark the socket `REPLAYING` and register it to the room so incoming live balls append to an in-memory `buffer[]`.
   - Second, query Postgres: `SELECT * FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq ASC`.
   - Third, send all DB replay balls in order, recording `lastSentSeq`.
   - Fourth, drain `buffer[]` sorted by `seq`, sending **only** items where `seq > lastSentSeq` (eliminating any overlap duplicates).
   - Fifth, switch socket to `LIVE`.
4. Client-side safety net: Balls are stored in a `Map` keyed by `seq` (idempotent), rendered sorted by `seq`. If a live ball ever skips a number (`seq > lastSeq + 1`), the client immediately calls `GET /api/matches/:id/balls?since=<lastSeq>`.

---

## Q2: How do you stop the AI from inventing stats?

**Short answer:** Three-layer grounding — deterministic SQL calculations, `temperature: 0` strict prompt, and a post-generation numeric verifier.

**Detailed walkthrough:**
1. **No LLM arithmetic:** Batting totals, strike rates, bowling figures, extras, run rates, top scorer, top wicket-taker, and over summaries are all computed deterministically in SQL/TypeScript from the `balls` table. The LLM receives a compact JSON `FACTS` block — never raw logs to "sum up."
2. **Scoped, strict prompt:** `temperature: 0` with explicit instructions to answer **only** from `FACTS`, never use outside cricket knowledge or predictions, and prefix unanswerable questions with `REFUSE:`.
3. **Numeric Grounding Verifier (deterministic guardrail):** After the LLM responds, we extract every number from the answer and verify it exists in the `FACTS` JSON (or the user's question itself, like `"over 2"`). If any unverified number appears, we reject the answer and return a safe refusal.
4. **Bonus — Commentary isolation:** Per-ball commentary only sees that single delivery's JSON and runs asynchronously after the ball is broadcast, so it can neither invent historical stats nor delay the live feed.

---

## Q3: What breaks first at 100,000 concurrent fans? (And how to fix it)

Be concrete about bottlenecks in order of failure:

| Order | Bottleneck | Why It Breaks | How to Fix It |
|-------|------------|---------------|---------------|
| 1 | **Single-node WS hub (CPU / RAM / file descriptors)** | 100k sockets eat ~2–5 GB RAM, hit default OS `ulimit`, and a single Node event loop sending 100k JSON frames starts breaching the 1s SLA | Run horizontally scaled WS gateway pods (e.g. 20 pods × 5k conns behind L4/ALB), pre-serialize payloads once, tune `ulimit -n`, or switch to a dedicated edge/pub-sub layer (Go/Elixir, Ably, Pusher, Cloudflare Durable Objects) |
| 2 | **Reconnect "thundering herd" on Postgres** | A brief mobile carrier blip causes 20k fans to reconnect simultaneously with `since=X`, hammering Postgres with identical `SELECT ... WHERE seq > X` queries | Cache the last 200 balls per match in **Redis** (sorted set / stream) or in-memory ring buffer inside every WS pod! Serve 99% of reconnects from RAM/Redis in < 1 ms; hit Postgres only for deep historical replays |
| 3 | **LLM RPM/TPM limits & cost** | Even 1% of 100k fans asking questions (1,000 req/s) or chatting crushes LLM quotas and latency | Cache identical/common questions (`"who is top scorer?"`) per `last_seq` in Redis (instant 0-cost hit until next ball!), run fast local/rule-based routing for top intents before calling LLM, queue non-critical work, apply per-user quotas |
| 4 | **Chat broadcast amplification** | 100 msgs/sec × 100k fans = 10M outgoing WS frames/sec — far bigger than 1 ball every 3s! | Batch chat frames into 200–500 ms micro-batches, drop or paginate slow clients, and/or shard chat into regional rooms (`match:demo:room:42`) instead of one global firehose |
| 5 | **DB write contention on predictions / leaderboard** | Thousands of fans submitting predictions seconds before over lock causes row lock contention & expensive `GROUP BY` leaderboard scans | Maintain leaderboard scores incrementally in a **Redis Sorted Set (`ZINCRBY`)** or materialized summary table updated only at over end; CDN/Redis cache `GET /leaderboard` with 1–2s TTL |
| 6 | **Redis Pub/Sub single-channel fan-out** | One giant Redis cluster node relaying to 20+ WS pods gets CPU-bound under chat bursts | Shard by match/room, use Redis Cluster / NATS / Kafka, and keep payload sizes tiny |

---

## Likely Bonus Follow-Up Questions

- **Why native `ws` instead of Socket.IO?** The contract specifies raw WebSocket `/ws?matchId=&since=`. Socket.IO wraps messages in its own framing protocol and breaks standard WS test clients.
- **How do you prevent race conditions when a prediction arrives at the exact moment an over starts?** Both prediction insertion and ball insertion run inside Postgres transactions referencing the same match row lock (or check `EXISTS (SELECT 1 FROM balls ...)` inside a `SERIALIZABLE` / locked transaction on `matches`), so one strictly wins and the other gets `409 Conflict`.
- **How do you guarantee prediction scoring isn't doubled?** `UPDATE predictions SET actual_runs = ..., actual_bucket = ..., points = ..., scored_at = now() WHERE match_id = $1 AND cycle = $2 AND innings = $3 AND over_number = $4 AND scored_at IS NULL`.
- **Why not reset `seq` to 1 when the demo match loops?** Any client holding `lastSeq = 180` would reconnect with `since=180` and receive zero balls until the new match passed ball 180! Keeping `seq` strictly monotonic and incrementing `cycle` keeps replay 100% continuous.
