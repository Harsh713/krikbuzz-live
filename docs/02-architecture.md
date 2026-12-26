# 02 — System Architecture

## Confirmed \$0 Tech Stack & Free Hosting

| Layer | Choice | Free Host (\$0/mo) | Why It Fits Krikbuzz Live |
|-------|--------|--------------------|--------------------------|
| Frontend | **Next.js (App Router, TypeScript, Tailwind CSS)** | **Vercel** (Hobby Free) | Mobile-first, fast CDN/HTTPS, PWA support (B2), great a11y |
| Backend API | **Node.js + TypeScript + Express** | **Render** Free *or* **Koyeb** Free | Persistent process for simulator + WebSockets (**cannot** run on Vercel serverless!) |
| WebSocket | **Native `ws` library** | Same backend host | Direct match for `/ws?matchId=&since=`, zero protocol overhead, fast 50+ fan-out |
| Database | **PostgreSQL + Drizzle ORM** | **Neon** Free (local Docker in dev) | 0.5 GB, no 30-day expiry, strict UNIQUE constraints, fast SQL stats for AI grounding |
| Pub/Sub & Rate Limit | **Redis** (`ioredis`) — optional | **Upstash** Free (local Docker in dev) | G1 scaling across 2 WS instances + atomic rate limiting; avoid tight polling loops to stay under 500k cmds/mo |
| AI / LLM | **Groq → Gemini → OpenRouter** fallback chain | All free tiers (no card) | Multi-provider `LLMProvider` abstraction + deterministic template fallback so quota never breaks the app |
| Validation | **Zod** (in `packages/shared`) | — | Single source of truth for request/response & WS message schemas |
| Testing | **Vitest** + **Supertest** + custom `ws` load script | — | Fast unit, API contract, and 50-client latency tests |

> **Free-tier gotchas to remember:**
> - **Render Free** sleeps after 15 min of HTTP inactivity (~30–50s cold start). Ping `GET /api/health` before demos/evaluations.
> - **Upstash Free** caps at 500k commands/month — only publish on real events and skip busy polling; use `LocalEventBus` in single-node dev.
> - **Neon Free** wakes quickly from suspend and avoids Render Free Postgres's 30-day expiration.

> **Monorepo layout (npm/pnpm workspaces):**
> ```text
> krikbuzz-live/
> ├── apps/
> │   ├── api/          # Express REST + ws hub + ball simulator + AI services
> │   └── web/          # Next.js mobile-first client
> ├── packages/
> │   └── shared/       # Zod schemas, cricket math, bucket scoring, WS types
> ├── tests/
> │   ├── contract/     # Exact evaluator contract checks
> │   └── load/         # 50-client WebSocket fan-out & reconnect benchmark
> └── docs/             # These planning documents
> ```

---

## High-Level Architecture

```mermaid
flowchart LR
    Client["Mobile Web Client (Next.js)"]
    REST["Express REST API"]
    WSHub["WebSocket Hub (ws)"]
    Sim["Ball Simulator (demo, <=3s)"]
    DB[("PostgreSQL")]
    Redis[("Redis Pub/Sub & Rate Limit")]
    LLM["LLM Provider (Gemini / Groq)"]

    Client -->|"HTTPS + Bearer JWT"| REST
    Client <-->|"WS /ws?matchId=&since="| WSHub

    REST --> DB
    REST --> Redis
    REST -->|"Ask / Moderation"| LLM

    Sim -->|"Persist ball + Score over"| DB
    Sim -->|"Publish ball event"| Redis

    Redis -->|"Fan-out to all instances"| WSHub
    Sim -.->|"Async job (never blocks ball)"| LLM
    LLM -.->|"Save + publish commentary"| DB
    LLM -.->|"Publish commentary event"| Redis
```

---

## Critical Flow 1: Ball Emission & Non-Blocking Commentary

Latency budget from simulator tick to client screen: **< 200 ms** (well under the 1,000 ms SLA).

```mermaid
sequenceDiagram
    participant Sim as Ball Simulator
    participant DB as PostgreSQL
    participant Redis as Redis Pub/Sub
    participant Hub as WS Hub (Instance A & B)
    participant Fan as 50 Connected Clients
    participant AI as Async Commentary Worker

    Sim->>DB: INSERT ball (next seq in txn) + update match snapshot
    DB-->>Sim: Committed ball row (seq = N)
    opt Over just completed
        Sim->>DB: Score predictions for (innings, over) idempotently
    end
    Sim->>Redis: PUBLISH match:{id} { type: "ball", seq: N, ... }
    opt Over scored
        Sim->>Redis: PUBLISH match:{id} { type: "leaderboard_update", ... }
    end
    Redis-->>Hub: Deliver event (~1-2 ms)
    Hub->>Fan: ws.send(JSON string, serialized once)
    Note over Hub,Fan: Total emission → client: ~15-80 ms
    Sim-)AI: Fire-and-forget enqueue(matchId, seq, ballData)
    AI->>AI: Generate 1-line commentary from ball JSON only
    AI->>DB: UPDATE balls SET commentary = ... WHERE match_id = ? AND seq = N
    AI->>Redis: PUBLISH match:{id} { type: "commentary", seq: N, commentary }
    Redis-->>Hub: Deliver commentary update
    Hub->>Fan: Update commentary line in place
```

> **Performance tip:** In the WS Hub, call `JSON.stringify(payload)` **once** per broadcast and pass the same string to every open socket in the match room (`Set<WebSocket>`). Skip sockets whose `readyState !== OPEN` and guard against slow consumers using `ws.bufferedAmount`.

---

## Critical Flow 2: Reconnect Replay (Zero Missed Balls, Zero Duplicates)

This is the core of **M3 (20 pts)** and **Walkthrough Question #1**.

Suppose a fan drops off at `seq = 10`, and balls `11, 12, 13` happen while offline. Ball `14` arrives right while the server is querying Postgres for missed balls.

```mermaid
sequenceDiagram
    participant Client as Reconnecting Client
    participant Hub as WS Hub
    participant DB as PostgreSQL

    Client->>Hub: Connect /ws?matchId=demo&since=10
    Hub->>Hub: 1. Mark socket state = REPLAYING, create buffer[]
    Hub->>Hub: 2. Subscribe socket to live room (pushes new balls into buffer[])
    Hub->>DB: 3. SELECT * FROM balls WHERE match_id='demo' AND seq > 10 ORDER BY seq ASC
    Note over Hub: Live ball seq=14 arrives → appended to buffer[] (NOT sent yet!)
    DB-->>Hub: Returns [11, 12, 13] (or [11, 12, 13, 14])
    Hub->>Client: 4. Send {type:"ball", seq:11}, {seq:12}, {seq:13}...
    Hub->>Hub: Track lastSentSeq = max sent seq
    Hub->>Hub: 5. Drain buffer[] sorted by seq, skipping any seq <= lastSentSeq
    Hub->>Client: Send only unseen balls (e.g. seq=14 if not already sent)
    Hub->>Hub: 6. Mark socket state = LIVE
    Note over Hub,Client: All future balls go straight to socket
```

**Client-side belt-and-suspenders:**
- Client keeps a `lastSeq` pointer (also saved in `localStorage` for offline/refresh) and a `seenSeqs` / `Map<number, Ball>` keyed by `seq` so rendering is strictly idempotent and sorted by `seq`.
- On reconnect, use exponential backoff with jitter (`0.5s, 1s, 2s, 4s... capped at 10s`) and immediately pass `?matchId=<id>&since=${lastSeq}`.
- Also add a fallback gap detector: if a live ball arrives with `seq > lastSeq + 1`, immediately fetch `GET /api/matches/:id/balls?since=${lastSeq}` to heal the gap.

---

## Horizontal Scaling (G1 — 2 Instances with Redis Pub/Sub)

- Every API/WS instance runs the same stateless image.
- Only **one** process (or a leader holding a short Redis lock `lock:simulator:demo`, e.g. `SET NX PX 10000` renewed every 3s) runs the `demo` ball simulator — preventing duplicate balls when running 2 instances!
- Chat rate limiting uses Redis (sliding window `ZSET` or atomic Lua script) so users cannot bypass the 5-msg/10s limit by hitting different instances.
- Broadcasts go through Redis channel `match:<id>`, reaching sockets on both Instance A and Instance B.
- **Dev fallback:** When `REDIS_URL` is unset, swap Redis Pub/Sub for a tiny local `EventEmitter` adapter behind the same `PubSubBus` interface.

---

## What Breaks First at 100,000 Fans? (Quick Summary)

Full deep-dive is in [`06-walkthrough-prep.md`](./06-walkthrough-prep.md):
1. **Single Node.js WS process:** OS file descriptors, RAM per TLS/WS socket (~20–50 KB+), and single-thread `send()` loop latency (> 1s for 100k writes).
2. **DB read storm on reconnect ("thundering herd"):** After a brief network blip, 20k fans reconnecting with `since=X` all run `SELECT ... FROM balls WHERE seq > X` against Postgres simultaneously.
3. **LLM API rate limits / cost:** 100k fans firing "Ask the match" or chat moderation simultaneously will hit RPM/TPM limits and explode cost.
4. **Broadcast amplification:** Serializing and pushing every chat message to 100k fans (`100k * N msgs/sec`) dwarfs ball traffic.
