# 01 — Requirements & Evaluation Checklist

This document translates the problem statement into unambiguous, testable engineering requirements.

## Evaluation Scoreboard

| Area | What Evaluators Check | Points | Mapped Req |
|------|----------------------|--------|------------|
| Auth & roles | Secure auth, roles enforced server-side | 10 | M1 |
| Live feed & data model | Sequenced balls, replay, correct scoreboard | 12 | M2 |
| Realtime | 50 clients receive every ball within 1 s; reconnect replay | 20 | M3 |
| Predictions & leaderboard | Locking, scoring, no double predictions | 15 | M4 |
| Fan chat | Realtime, rate limit, AI moderation | 10 | M5 |
| AI features | Grounded commentary & answers, guardrails | 18 | M6 |
| Engineering | Contract tests, unit tests, docs, commits, UX | 15 | M7 + Process |
| Bonus | Working live bonus features | +30 | B1–B3 |
| **Total** | | **100 (+30)** | |

---

## Mandatory Requirements (M1–M7)

### M1 — Auth & Roles (10 pts)
- Users can sign up (`name`, `email`, `password`) and log in (`email`, `password`).
- Password stored hashed (never plaintext) using `bcryptjs` or `argon2`.
- Stateless Bearer JWT returned on both signup and login (`{ token, user }`).
- Roles: `fan` and `admin`.
  - Signup **always** assigns `role: "fan"` — ignores any `role` field sent by the client.
  - Admin user is seeded via script / env vars (never self-registered).
- Server enforces roles on protected endpoints:
  - Unauthenticated → `401 Unauthorized`
  - Insufficient role (e.g., `fan` calling `POST /api/matches/:id/simulate`) → `403 Forbidden`

### M2 — Live Feed & Scoreboard (12 pts)
- Always-live demo match with exact ID `demo`.
- Built-in ball simulator emits **at least 1 ball every 3 seconds**, looping forever.
- Every delivery persisted with a strictly increasing integer sequence number (`seq`) scoped per match.
- Scoreboard computed **accurately to the ball**:
  - **Runs:** batter runs + all extras (wides, no-balls, byes, leg-byes).
  - **Wickets:** count of dismissals (max 10 per innings).
  - **Overs:** legal deliveries **only** formatted as `completedOvers.ballsInOver` (e.g., 14 legal balls = `2.2`).
  - **Run rate:** `runs / (legalBalls / 6)` rounded to 2 decimals (`0.00` if `legalBalls === 0`).
- **Demo loop gotcha:** When the demo match loops back to a new game, `seq` **must keep increasing** (never reset to 1) so reconnecting clients with an old `since` never get stuck thinking they are caught up. See [`03-data-model-and-api.md`](./03-data-model-and-api.md).

### M3 — Realtime & Reconnect Replay (20 pts)
- WebSocket endpoint: `/ws?matchId=<id>&since=<seq>`.
- Every ball broadcast as JSON containing `"type": "ball"` and strictly increasing integer `"seq"`.
- Fan-out SLA: **50 concurrent clients** on the live link receive every ball within **< 1 second** of emission.
- Reconnect replay guarantee:
  - Client sends its last processed `seq`.
  - Server delivers every missed ball (`ball.seq > since`) **in ascending `seq` order** **before** any live balls.
  - Zero dropped balls and zero duplicate `seq` deliveries during the replay → live handoff.
- Also works over HTTP polling/recovery via `GET /api/matches/:id/balls?since=<seq>`.

### M4 — Predictions & Live Leaderboard (15 pts)
- Fans predict total runs scored in the **next** over before it starts.
- Allowed buckets (exact enum): `"0-5"`, `"6-10"`, `"11+"`.
- Request: `POST /api/matches/:id/predictions { innings, over, bucket }`.
- **Locking:** As soon as the first delivery of `(innings, over)` is recorded (or `over` has already completed), reject predictions with `409 Conflict`.
- **One prediction per fan per over:** Enforced at the database level via unique constraint `(match_id, user_id, innings, over)`. Duplicate returns `409 Conflict`.
- **Scoring (runs automatically when an over finishes):**
  - Exact bucket match: **+10 points**
  - Adjacent bucket (`|predIdx - actualIdx| === 1`): **+3 points**
    - `"0-5"` ↔ `"6-10"` (adjacent, +3)
    - `"6-10"` ↔ `"11+"` (adjacent, +3)
    - `"0-5"` ↔ `"11+"` (NOT adjacent, 0)
  - Otherwise: **0 points**
- Scoring must be **idempotent** (re-running scorer never double-awards points).
- Live leaderboard (`GET /api/matches/:id/leaderboard`) updates immediately via DB query + WebSocket event when an over is scored.

### M5 — Fan Chat (10 pts)
- Realtime chat scoped per match.
- Endpoint: `POST /api/matches/:id/chat { text }` (auth required).
- **Rate limit:** **5 messages per 10 seconds** per user → reject excess with `429 Too Many Requests` (+ `Retry-After` header).
- **AI Moderation:** Block abusive, hateful, harassing, or spam content with **HTTP `422 Unprocessable Entity`** — do NOT store or broadcast blocked messages.
- Approved messages are persisted and fanned out to all WS subscribers of that match.

### M6 — AI Features (18 pts)
- **(a) Ball-by-ball commentary:**
  - One concise line per delivery.
  - Generated **strictly from the ball event data** (batter, bowler, outcome, runs, extras, score, wicket, over).
  - **Never blocks the live feed:** ball is committed and broadcast first; AI commentary arrives asynchronously via DB update + WS `commentary` event.
- **(b) "Ask the match":**
  - Endpoint: `POST /api/matches/:id/ask { question }` → `{ "answer": "..." }`.
  - Answers grounded strictly in stored match data (top scorer, wicket-taker, last over runs, run rate, partnerships, extras, etc.).
  - **Never invents a number or stat.**
  - Clearly refuses questions the stored data cannot answer (e.g., weather, player biography, pitch report, predictions about who will win, external match history).

### M7 — Product Quality & Engineering (15 pts)
- Mobile-first responsive UI (primary target ~375–430px width, clean desktop scaling too).
- Distinct loading (skeletons), empty, disconnected/reconnecting, and error states.
- Accessibility basics: semantic HTML, keyboard navigation, visible focus states, `aria-live="polite"` for live score updates, sufficient color contrast, labeled form inputs.
- Engineering hygiene: clean Git history with meaningful commits, unit tests (cricket math, prediction scoring, replay buffer, guardrails), contract tests matching the evaluator's required API/WS spec, 50-client WS latency test script, clear setup README.

---

## Good-to-Have Requirements (G1–G2)

- **G1 — Horizontal WS scaling:** Run **2 API/WS instances** connected via **Redis Pub/Sub** so a ball produced on Instance A reaches clients connected to Instance B (and vice versa) within 1 s.
- **G2 — AI Innings Summary:** When an innings ends, generate and store a concise summary with **3 grounded highlights** (broadcast via WS and shown in UI).

## Bonus Features (+30 pts)

Pick after all Mandatory + Good-to-Have items are solid and tested:
- **B1 — Push notifications for wickets:** Web Push (VAPID) + Service Worker alert on wickets.
- **B2 — Offline PWA scorecard:** Installable manifest + Service Worker caching the app shell and last-known scoreboard/balls in IndexedDB/`localStorage`.
- **B3 — Voice "Ask the match":** Web Speech API (`SpeechRecognition`) mic button that transcribes the question into `POST /api/matches/:id/ask`, with optional speech synthesis playback.

---

## Required Contract Quick Reference (Must Match Exactly)

| Method & Path | Auth | Notes |
|---------------|------|-------|
| `GET /api/health` | Public | Returns `{ "status": "ok" }` |
| `POST /api/auth/signup` | Public | `{ email, password, name }` → `{ token, user }` |
| `POST /api/auth/login` | Public | `{ email, password }` → `{ token, user }` |
| `GET /api/matches` | Public | Lists matches (includes `demo`) |
| `GET /api/matches/:id/balls?since=<seq>` | Public | `{ balls: [...] }` where every ball has `seq > since` |
| `WS /ws?matchId=<id>&since=<seq>` | Public (optional token for user events) | Ball messages: `{ type: "ball", seq: <int>, ... }` |
| `POST /api/matches/:id/predictions` | Bearer | `{ innings, over, bucket }` (`"0-5"`, `"6-10"`, `"11+"`) |
| `GET /api/matches/:id/leaderboard` | Public | Ranked list of fans and total points |
| `POST /api/matches/:id/chat` | Bearer | `{ text }` — rate limited (429), moderated (422) |
| `POST /api/matches/:id/ask` | Public or Bearer* | `{ question }` → `{ answer }` |
| `POST /api/matches/:id/simulate` | Bearer (`admin`) | `401` if no token, `403` if `fan` |

> **\*Note on `ask` auth:** Check whether evaluator calls `ask` with or without a Bearer token. Making `POST /api/matches/:id/ask` work with **optional auth** (plus IP-based rate limiting to protect LLM quota) prevents accidental `401` failures during automated contract tests!
