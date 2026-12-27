# Krikbuzz Live — Architecture

High-level architecture, data model, real-time delivery guarantees, AI guardrails, and engineering trade-offs for **Krikbuzz Live**.

> Deep-dive docs also live in [`docs/`](./docs/) (`01-requirements.md` through `07-status-and-next-steps.md`).

---

## 1. System Architecture

```mermaid
flowchart LR
    Client["Mobile-First Web Client\n(Next.js 15 + PWA + Voice Ask)"]
    REST["Express REST API\n(Auth, Matches, Predict, Chat, Ask)"]
    WSHub["Native WebSocket Hub\n(ws at /ws?matchId=&since=)"]
    Sim["Always-Live Ball Simulator\n(demo match, 2.5s cadence)"]
    DB[("PostgreSQL 16\n(Neon Free / Docker)")]
    PubSub["PubSubBus\n(LocalEventBus / Redis Pub/Sub)"]
    AI["Free LLM Fallback Chain\n(Groq -> Gemini -> OpenRouter -> Templates)"]

    Client -->|"HTTPS + Bearer JWT"| REST
    Client <-->|"WS /ws?matchId=&since="| WSHub

    REST --> DB
    REST -->|"Ask / Moderation"| AI
    REST -->|"Chat Events"| PubSub

    Sim -->|"Atomic Txn (FOR UPDATE)"| DB
    Sim -->|"Ball + Reset Events"| PubSub

    PubSub -->|"Single-Serialize Fan-Out"| WSHub
    Sim -.->|"Async (never blocks live ball)"| AI
    AI -.->|"Persist commentary / summary"| DB
    AI -.->|"commentary / innings_summary"| PubSub
```

---

## 2. Real-Time & Reconnect Replay Protocol (`M3`)

To guarantee **zero missed balls** and **zero duplicates** during network drops (and sub-second fan-out to 50+ concurrent clients):

1. Every delivery gets a strictly increasing integer `seq` inside a PostgreSQL transaction using `SELECT ... FROM matches WHERE id = $1 FOR UPDATE`. When the `demo` match loops forever, **`cycle` increments (`1 -> 2 -> ...`) while `seq` keeps climbing monotonically** so clients holding an old `since` never stall.
2. When a client connects to `/ws?matchId=<id>&since=<seq>`:
   - **Step 1 (`REPLAYING`):** Register socket in the match room *before* querying Postgres so live balls arriving during the query are buffered in memory (eliminating the classic query-then-subscribe gap).
   - **Step 2 (Replay):** Query `SELECT * FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq ASC` and send every missed ball in order, tracking `lastSentSeq`.
   - **Step 3 (Drain & Dedup):** Drain buffered live balls skipping any `seq <= lastSentSeq`.
   - **Step 4 (`LIVE`):** Switch socket to direct live broadcast.
3. **Client safety net:** `useMatchSocket` keeps a `Map<number, BallEvent>` keyed by `seq`, uses jittered exponential backoff with `since=<lastSeq>`, heals any detected `seq` jump via `GET /api/matches/:id/balls?since=`, and caches the last scorecard in `localStorage` for offline PWA viewing.

**Measured local benchmark:** `50 clients × 3 live balls (150 deliveries)` → `min=13ms · p50=14ms · p95=31ms · max=31ms` (`< 1,000 ms` SLA), `0` gaps and `0` duplicates on 10-client reconnect replay.

---

## 3. Data Model (PostgreSQL + Drizzle ORM)

Schema source: [`apps/api/src/db/schema.ts`](./apps/api/src/db/schema.ts)

| Table | Key Columns & Constraints | Purpose |
|-------|---------------------------|---------|
| `users` | `id (UUID PK)`, `email (UNIQUE)`, `password_hash`, `name`, `role ('fan' \| 'admin')` | Auth & RBAC (signup forces `role='fan'`) |
| `matches` | `id (PK, 'demo')`, `current_cycle`, `current_innings`, `last_seq`, `status`, `target_runs`, `winner` | Match state & row-level lock anchor for gapless `seq` |
| `balls` | `seq`, `cycle`, `innings`, `over_number`, `ball_in_over`, `is_legal`, `extra_type`, `commentary`, `score_*`, **`UNIQUE(match_id, seq)`** | Append-only ball stream with O(1) scoreboard snapshot |
| `predictions` | `user_id`, `cycle`, `innings`, `over_number`, `bucket`, `actual_runs`, `points`, `scored_at`, **`UNIQUE(match_id, cycle, user_id, innings, over_number)`** | Enforces 1 prediction per fan per over & idempotent scoring |
| `chat_messages` | `id (UUID PK)`, `match_id`, `user_id`, `user_name`, `text`, `created_at` | Stores **only** moderation-approved messages |
| `innings_summaries` | `match_id`, `cycle`, `innings`, `summary`, `highlights (JSONB[3])`, **`UNIQUE(match_id, cycle, innings)`** | Persists G2 AI innings summaries |
| `push_subscriptions` | `id (UUID PK)`, `match_id`, `endpoint (UNIQUE)`, `p256dh`, `auth`, `created_at` | Stores Web Push subscriptions for wicket alerts (**B1**) |

---

## 4. Zero-Hallucination AI Design (`M6`, `M5`, `G2`)

> **Core rule:** *LLMs are narrators, never calculators or databases.*

- **Non-blocking ball commentary (`M6a`):** Fired strictly *after* DB commit and WS ball broadcast. Viewer-gated (`connectedClients > 0`) and prioritized for high-impact events (wickets, 4s, 6s, no-balls, end-of-over) to preserve free-tier quotas.
- **3-layer "Ask the Match" grounding (`M6b`):**
  1. **Deterministic Fact Pack:** SQL/TS computes batting cards, bowling figures, extras, run rates, over summaries, and leaders from Postgres.
  2. **Strict prompt (`temperature: 0`):** Answers solely from `FACTS` JSON; prefixes unanswerable questions with `REFUSE:`.
  3. **Numeric Grounding Verifier:** Extracts every number from the LLM response and rejects any number absent from `FACTS` or the user's question (falling back to deterministic stats or explicit refusal).
- **Two-stage chat moderation (`M5`):** Stage 1 fast regex filter blocks severe abuse/slurs/spam in `< 1 ms` (`0` LLM calls); Stage 2 LLM classifier allows enthusiastic sports banter (*"What a massive 6!"*) while blocking abuse with **HTTP `422`**.
- **Provider fallback chain:** `Groq (openai/gpt-oss-20b, reasoning_effort: low) -> Gemini -> OpenRouter (openrouter/free) -> deterministic local templates`, with 60s cooldowns on `429`/`402`/`503`.

---

## 5. Horizontal Scaling (`G1`) & Trade-Offs

### `G1` — 2 Instances with Redis Pub/Sub
- `PubSubBus` switches seamlessly from `LocalEventBus` (zero-config dev) to `RedisPubSubBus` when `REDIS_URL` is configured.
- An atomic Lua leader lock (`lock:simulator:demo`) ensures only **one** instance emits balls while all instances fan them out via Redis channels.
- Verified locally: `Instance A (:4101) -> Redis -> Instance B (:4102)` delivered in **`21 ms`**.

### Key Engineering Trade-Offs

| Decision | Why We Chose It | Trade-Off Accepted |
|----------|-----------------|-------------------|
| **Native `ws` over Socket.IO** | Matches raw `/ws?matchId=&since=` contract tests directly with minimal overhead | Manual reconnect/backoff & heartbeat logic (implemented cleanly in `ws-hub.ts` & `useMatchSocket.ts`) |
| **PostgreSQL over MongoDB** | `SELECT ... FOR UPDATE` and `UNIQUE` constraints eliminate `seq` and double-prediction races | Slightly more upfront schema design |
| **Monotonic `seq` + `cycle` counter** | Reconnect replay never breaks when `demo` loops forever | Active stats/predictions must always filter by `cycle` |
| **Fail-open Stage 2 moderation** (configurable `MODERATION_FAIL_CLOSED`) | Keeps fan chat usable if free-tier LLM APIs briefly rate-limit after Stage 1 passes | Subtle abuse could slip through during an LLM outage |
| **Single-serialize broadcast** | Calls `JSON.stringify()` once per event before sending to all room sockets | Simple and fast up to thousands of conns/node; needs sharded pods beyond ~10k |
| **\$0 Free-Tier Hosting (Vercel + Render + Neon)** | Zero infrastructure cost for a solo build | Render Free sleeps after 15 min inactivity (~30–50s cold start; wake via `/api/health`) |

---

## 6. What Breaks First at 100,000 Fans?

1. **Single WS Node (CPU/RAM/FDs):** Scale horizontally across ~20 WS gateway pods behind an L4/ALB (or dedicated pub/sub edge).
2. **Reconnect thundering herd on Postgres:** Serve the last ~200 balls from a Redis stream/ring buffer so reconnects hit RAM/Redis (`< 1 ms`) instead of Postgres.
3. **LLM quota & cost:** Cache common `Ask` answers per `last_seq` in Redis (already implemented in memory!) and route top intents deterministically.
4. **Chat broadcast amplification:** `100 msgs/s × 100k fans = 10M frames/s` — micro-batch chat frames (250–500 ms) or shard chat into regional rooms.
5. **Prediction / leaderboard DB contention:** Move live rankings to Redis Sorted Sets (`ZINCRBY`) updated only at over end.
