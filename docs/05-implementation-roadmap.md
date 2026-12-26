# 05 — Implementation Roadmap (Step-by-Step)

We build in **vertical slices** so the app is always runnable and testable at the end of every phase. Each phase ends with a concrete verification step and a clean Git commit.

---

## Phase 0 — Project Setup & Foundation
**Goal:** Repo, workspace tooling, database running, shared package ready.
- Initialize Git repo + `.gitignore` + `.env.example`
- Set up workspaces: `apps/api`, `apps/web`, `packages/shared`
- Add `docker-compose.yml` for local **PostgreSQL** + **Redis**
- Define Zod schemas & TS types in `packages/shared`
- Implement `GET /api/health` → `{ "status": "ok" }`
- **Verify:** `GET /api/health` returns `200`, DB migrations run cleanly
- **Commit:** `chore: scaffold monorepo, docker services, and health endpoint`

---

## Phase 1 — Auth, Roles & Seeded Admin (M1)
**Goal:** Secure auth with server-enforced roles.
- Users table migration + seed script (creates `demo` match + 1 admin account from env vars)
- `POST /api/auth/signup` (bcrypt/argon2, forces `role: 'fan'`, returns `{ token, user }`)
- `POST /api/auth/login` (returns `{ token, user }`)
- Middleware: `requireAuth`, `optionalAuth`, `requireRole('admin')`
- **Verify:** Unit/integration tests confirm signup ignores `role: "admin"`, wrong password → `401`, fan calling admin route → `403`
- **Commit:** `feat(auth): signup, login, JWT auth, and server-side RBAC`

---

## Phase 2 — Cricket Engine, DB Sequencer & Ball Simulator (M2)
**Goal:** Bulletproof math, sequenced append-only balls, always-live `demo` match.
- Pure helpers in `packages/shared/src/cricket.ts` (legal balls, wides/no-balls/byes/leg-byes, over labels, run rate, bucket lookup, adjacent scoring)
- Unit tests covering edge cases (0 legal balls RR, wide at start of over, 6th ball transition, innings change, target chase win)
- Atomic DB service `recordBall(matchId, input)` using `SELECT ... FOR UPDATE` on `matches`
- `GET /api/matches`, `GET /api/matches/:id`, `GET /api/matches/:id/balls?since=<seq>`
- `POST /api/matches/:id/simulate` (admin only)
- Background `demo` simulator emitting a ball every **2.5 seconds** (under the 3s ceiling), looping endlessly while keeping `seq` strictly increasing
- **Verify:** Run unit tests + curl `balls?since=0` and `balls?since=5` and verify strict ordering & scoreboard math
- **Commit:** `feat(match): cricket engine, sequenced balls, and always-live demo simulator`

---

## Phase 3 — WebSocket Hub, Reconnect Replay & Redis Bus (M3 + G1)
**Goal:** < 1s fan-out to 50+ clients with gapless, duplicate-free reconnect replay.
- `PubSubBus` interface with `LocalEventBus` (default) and `RedisPubSubBus` (enabled when `REDIS_URL` is set)
- Native `ws` server mounted at `/ws?matchId=<id>&since=<seq>` on the same HTTP server as Express
- Implement `REPLAYING` → buffer → drain (`seq > lastSentSeq`) → `LIVE` state machine
- Ping/pong heartbeat & single-serialize fan-out loop
- Redis leader lock so running **2 API instances** produces only 1 ball stream
- **Verify:** Write `tests/load/ws-50-clients.ts` — spawn 50 clients, measure max delivery latency (< 1000 ms), drop 10 clients mid-match, reconnect with `since=<lastSeq>`, assert **0 missed & 0 duplicate** balls
- **Commit:** `feat(realtime): WebSocket hub with gapless replay and Redis pub/sub`

---

## Phase 4 — Predictions & Live Leaderboard (M4)
**Goal:** Exact locking, no double predictions, idempotent scoring.
- `predictions` table + unique constraint `(match_id, cycle, user_id, innings, over_number)`
- `POST /api/matches/:id/predictions` (validates enum, checks over hasn't started, catches `23505` unique violation → `409`)
- Auto-scorer invoked inside `recordBall()` when an over completes (10 exact / 3 adjacent / 0 otherwise, idempotent `WHERE scored_at IS NULL`)
- `GET /api/matches/:id/leaderboard` + `leaderboard_update` WS broadcast
- **Verify:** Integration tests for exact (+10), adjacent (+3), far (0), duplicate (409), locked after wide at `0.1` (409), idempotency
- **Commit:** `feat(predictions): locked over predictions, scoring engine, and live leaderboard`

---

## Phase 5 — Fan Chat, Rate Limiting & AI Moderation (M5)
**Goal:** Realtime moderated chat with strict 5 msgs / 10s limit.
- `LLMProvider` interface + Gemini Flash adapter + fallback mock mode
- Sliding-window rate limiter (Redis sorted set with in-memory dev fallback): 5 msgs / 10s → `429` + `Retry-After`
- Two-stage moderation (fast deterministic filter + LLM classifier allowing sports banter, blocking abuse → `422`)
- `POST /api/matches/:id/chat`, `GET /api/matches/:id/chat`, WS `chat` broadcast
- **Verify:** Tests verify 6th rapid message → `429`, abusive message → `422` (not stored/broadcast), cricket banter (`"What a smash for 6!"`) → `201`
- **Commit:** `feat(chat): realtime fan chat with rate limiting and AI moderation`

---

## Phase 6 — AI Commentary, Ask the Match & Innings Summary (M6 + G2)
**Goal:** Non-blocking commentary + zero-hallucination Q&A + 3-highlight innings summaries.
- Async commentary worker triggered after ball broadcast → updates DB + emits WS `commentary` event
- Deterministic Fact Pack builder (SQL/TS aggregates for batting, bowling, overs, leaders, extras)
- `POST /api/matches/:id/ask` with `temperature: 0`, strict refusal prompt, and **Layer 3 numeric grounding verifier**
- G2 innings summary generator triggered at innings end (3 grounded highlights)
- **Verify:** Test suite checks:
  - Ball WS message arrives immediately even if LLM takes 4s
  - `"Who is the top scorer?"` returns exact DB number
  - `"What is the weather in Mumbai?"` / `"Who will win the World Cup?"` refused cleanly
  - Simulated hallucinated number caught & blocked by Layer 3 verifier
- **Commit:** `feat(ai): async commentary, grounded Ask the Match, and innings summaries`

---

## Phase 7 — Mobile-First Frontend & A11y Polish (M7)
**Goal:** A live match centre fans actually want to keep open on their phone.
- Design system: crisp dark sports-broadcast theme (or clean high-contrast light/dark toggle), big live score typography, clear status dot (Live / Reconnecting / Offline)
- Mobile layout with sticky scoreboard header + swipeable/tabbed sections:
  - **Live:** Ball-by-ball feed (runs badges `4`, `6`, `W`, extras) + async commentary line + innings summary banner
  - **Predict:** Next-over bucket picker (`0-5`, `6-10`, `11+`) with lock countdown + live leaderboard
  - **Chat:** Realtime fan chat with clear `422` moderation & `429` rate-limit feedback
  - **Ask AI:** Chat-style Q&A drawer with suggested questions & grounded badge
  - **Scorecard:** Batting & bowling tables
- Auth modal (Sign Up / Log In) + Admin Controls panel (visible only to `role === 'admin'`, triggers `/simulate`)
- All UI states: loading skeletons, empty states, reconnect banner with gap recovery, error toasts
- Accessibility: `aria-live="polite"` score updates, keyboard tab navigation, focus rings, labeled inputs, WCAG AA contrast
- **Verify:** Test at 375×812 mobile viewport & desktop; keyboard-only tab walkthrough; offline/online throttle test in DevTools
- **Commit:** `feat(web): mobile-first Krikbuzz Live UI with realtime sync and a11y`

---

## Phase 8 — Bonus Features, Contract Tests & Deployment
Pick **after** Phases 0–7 pass 100%:
- **B2 (easiest high-value):** PWA manifest + Service Worker + cached last scoreboard/balls for offline viewing
- **B3 (fast wow-factor):** Voice "Ask the match" using browser `SpeechRecognition`
- **B1:** Web Push notifications for wickets (VAPID keys + subscription endpoint)
- Run full evaluator contract test suite (`tests/contract/`)
- Run 50-client WS benchmark (`tests/load/`) and record measured p50/p95/p99 latency in `README.md`
- Deploy (**\$0 free-tier stack**):
  - **Postgres:** **Neon** Free (0.5 GB, no 30-day expiry)
  - **Redis (optional / G1):** **Upstash** Free (500k cmds/mo — no polling loops)
  - **API + WS + Simulator (`apps/api`):** **Render** Free Web Service *or* **Koyeb** Free (ping `/api/health` before demos to wake from sleep)
  - **Web (`apps/web`):** **Vercel** Hobby Free (points `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_WS_URL` at Render/Koyeb)
- Test live deployed URL end-to-end with contract tests & 50-client script
- **Commit:** `test: add contract suite, 50-client load test, and deployment config`
