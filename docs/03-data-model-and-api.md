# 03 — Data Model & API Contract

## Core Domain Rules (Cricket Math)

Getting these wrong costs points in M2, M4, and Ask-the-Match. Keep all pure helpers in `packages/shared/src/cricket.ts` and unit-test them thoroughly.

### Delivery Types & Accounting

| Outcome / Extra | Legal Ball? | Counts Toward Team Runs? | Counts Toward Batter Runs? | Counts Toward Over Bucket? |
|-----------------|-------------|--------------------------|----------------------------|----------------------------|
| Dot / 1 / 2 / 3 / 4 / 6 | Yes (`+1`) | Yes | Yes | Yes |
| Wicket (bowled, caught, lbw, stumped) | Yes (`+1`) | Yes (if any runs) | Yes (if any runs) | Yes |
| Run out (on legal ball) | Yes (`+1`) | Yes | Yes | Yes |
| Wide (`extraType = 'wide'`) | **No** (`+0`) | Yes (`1 + extraRuns`) | **No** | **Yes** |
| No-ball (`extraType = 'no_ball'`) | **No** (`+0`) | Yes (`1 + batRuns + extraRuns`) | Yes (`batRuns` only) | **Yes** |
| Bye / Leg-bye (`bye`, `leg_bye`) | Yes (`+1`) | Yes | **No** | **Yes** |

### Formulas
- **Overs display:** `oversStr = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`` (e.g., `14` legal balls → `"2.2"`).
- **Run rate:** `legalBalls === 0 ? 0 : Number((totalRuns / (legalBalls / 6)).toFixed(2))`
  - **Never** parse `"2.2"` as a float `2.2`! Always divide by `legalBalls / 6`.
- **Over numbering (1-indexed for users & predictions):**
  - Before the first ball of an innings (`legalBalls === 0`, no balls in innings), the **current/upcoming over is `1`** (balls `0.1`–`0.6`).
  - Once the 6th legal ball of over `1` is bowled (`legalBalls === 6`), over `1` is **complete** → score predictions for `(innings, 1)` → upcoming over is **`2`**.
  - `ballOverNumber = completedOversBeforeThisBall + 1`.
- **Prediction locking rule:**
  - A prediction for `(innings, over)` is allowed **only if** zero balls have been recorded yet for `(innings, over)` AND `(innings, over)` is not in a past innings.
  - Even a wide/no-ball at the start of over `N` counts as the over having started → immediately lock `(innings, N)`.
- **Prediction scoring rule:**
  - Total runs in over = `SUM(runsTotal)` across all deliveries with matching `(matchId, cycle, innings, over)`.
  - Bucket mapping:
    - `0 <= runs <= 5` → `"0-5"` (index `0`)
    - `6 <= runs <= 10` → `"6-10"` (index `1`)
    - `runs >= 11` → `"11+"` (index `2`)
  - Points:
    - `predIdx === actualIdx` → **10 pts**
    - `Math.abs(predIdx - actualIdx) === 1` → **3 pts**
    - Otherwise → **0 pts**
- **Demo match infinite loop & `seq` monotonicity:**
  - When `demo` completes both innings, wait ~6 seconds (for fans/evaluators to read the summary), increment `current_cycle = current_cycle + 1`, reset scoreboard/current innings display to `1`, **and keep `seq` strictly increasing** (`seq` never resets to 1!).
  - Scope predictions, scoreboard stats, and Ask-the-Match aggregates to `match.current_cycle` so a fresh loop starts with clean stats, **while** `balls.seq` stays globally monotonic per `match_id` so reconnect replay with `since=<oldSeq>` always works seamlessly!

---

## Database Schema (PostgreSQL)

```sql
-- 1. Users
CREATE TABLE users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  name          TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'fan' CHECK (role IN ('fan', 'admin')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Matches
CREATE TABLE matches (
  id              TEXT PRIMARY KEY,              -- e.g. 'demo'
  title           TEXT NOT NULL,
  team_a          TEXT NOT NULL,
  team_b          TEXT NOT NULL,
  overs_per_side  INT NOT NULL DEFAULT 5,        -- Short T5/T10 keeps demo loops exciting
  status          TEXT NOT NULL DEFAULT 'live' CHECK (status IN ('upcoming', 'live', 'innings_break', 'completed')),
  current_cycle   INT NOT NULL DEFAULT 1,
  current_innings INT NOT NULL DEFAULT 1 CHECK (current_innings IN (1, 2)),
  last_seq        INT NOT NULL DEFAULT 0,        -- Updated atomically in transaction
  batting_team    TEXT NOT NULL,
  bowling_team    TEXT NOT NULL,
  target_runs     INT,                           -- Set when innings 2 begins
  winner          TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Balls (append-only, strictly sequenced per match)
CREATE TABLE balls (
  id              BIGSERIAL PRIMARY KEY,
  match_id        TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  seq             INT NOT NULL,                  -- Strictly increasing per match_id (never resets!)
  cycle           INT NOT NULL DEFAULT 1,        -- Which loop of demo match
  innings         INT NOT NULL CHECK (innings IN (1, 2)),
  over_number     INT NOT NULL,                  -- 1-indexed over (1, 2, 3...)
  ball_in_over    INT NOT NULL,                  -- Legal ball count after this delivery (1..6, or 0 before first legal)
  over_label      TEXT NOT NULL,                 -- e.g. '1.3'
  batter          TEXT NOT NULL,
  bowler          TEXT NOT NULL,
  runs_batter     INT NOT NULL DEFAULT 0,
  runs_extras     INT NOT NULL DEFAULT 0,
  runs_total      INT NOT NULL,                  -- runs_batter + runs_extras
  extra_type      TEXT CHECK (extra_type IN ('wide', 'no_ball', 'bye', 'leg_bye')),
  is_legal        BOOLEAN NOT NULL,
  is_wicket       BOOLEAN NOT NULL DEFAULT false,
  wicket_type     TEXT,                          -- 'bowled', 'caught', 'lbw', 'run_out', 'stumped'
  dismissed_player TEXT,
  commentary      TEXT,                          -- Populated asynchronously by AI
  -- Snapshot after this ball (fast O(1) reads & scoreboard display)
  score_runs      INT NOT NULL,
  score_wickets   INT NOT NULL,
  score_legal_balls INT NOT NULL,
  score_overs     TEXT NOT NULL,
  score_run_rate  NUMERIC(5,2) NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (match_id, seq)
);

CREATE INDEX idx_balls_replay ON balls (match_id, seq);
CREATE INDEX idx_balls_cycle_innings ON balls (match_id, cycle, innings, over_number);

-- 4. Predictions
CREATE TABLE predictions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id      TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  cycle         INT NOT NULL DEFAULT 1,
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  innings       INT NOT NULL CHECK (innings IN (1, 2)),
  over_number   INT NOT NULL,
  bucket        TEXT NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
  actual_runs   INT,
  actual_bucket TEXT CHECK (actual_bucket IN ('0-5', '6-10', '11+')),
  points        INT,                             -- NULL until scored, then 0, 3, or 10
  scored_at     TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (match_id, cycle, user_id, innings, over_number)
);

CREATE INDEX idx_predictions_unscored ON predictions (match_id, cycle, innings, over_number) WHERE scored_at IS NULL;

-- 5. Chat Messages (only approved messages stored)
CREATE TABLE chat_messages (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id    TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_name   TEXT NOT NULL,
  text        TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_chat_match_time ON chat_messages (match_id, created_at DESC);

-- 6. Innings Summaries (G2)
CREATE TABLE innings_summaries (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id    TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  cycle       INT NOT NULL DEFAULT 1,
  innings     INT NOT NULL CHECK (innings IN (1, 2)),
  summary     TEXT NOT NULL,
  highlights  JSONB NOT NULL,                    -- Array of 3 grounded highlight strings
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (match_id, cycle, innings)
);
```

> **Concurrency note on `seq` assignment:** Inside the DB transaction that inserts a new ball, run `SELECT last_seq, current_cycle FROM matches WHERE id = $1 FOR UPDATE`, increment `seq = last_seq + 1`, insert the ball, and `UPDATE matches SET last_seq = $2`. This guarantees strictly gapless, race-free, monotonic `seq` values even if an admin triggers `/simulate` at the exact same instant as the background simulator!

---

## REST API Contract

Base URL: `/api` · All JSON payloads · Bearer header: `Authorization: Bearer <token>`

### 1. Health
- `GET /api/health`
- `200 OK` → `{ "status": "ok" }`

### 2. Auth
- `POST /api/auth/signup`
  - Body: `{ "email": "a@b.com", "password": "secret", "name": "Aarav" }`
  - `201 Created` → `{ "token": "<jwt>", "user": { "id": "...", "email": "...", "name": "...", "role": "fan" } }`
  - Errors: `400` validation, `409` duplicate email
  - Security: Always forces `role: "fan"`, never returns `password_hash`.
- `POST /api/auth/login`
  - Body: `{ "email": "a@b.com", "password": "secret" }`
  - `200 OK` → `{ "token": "<jwt>", "user": { "id": "...", "email": "...", "name": "...", "role": "fan" } }`
  - Errors: `401` invalid credentials

### 3. Matches & Balls
- `GET /api/matches`
  - `200 OK` → `{ "matches": [ { id, title, teamA, teamB, status, currentInnings, currentCycle, lastSeq, scoreboard: { runs, wickets, overs, legalBalls, runRate, target, battingTeam, bowlingTeam }, nextPredictionOver, ... } ] }`
- `GET /api/matches/:id` (convenience endpoint for UI initial hydration)
  - Returns match details, scoreboard, batting/bowling cards, recent balls, recent chat, innings summaries.
- `GET /api/matches/:id/balls?since=<seq>`
  - `since` defaults to `0` if omitted (must be integer `>= 0`).
  - `200 OK` → `{ "balls": [ ... ] }` where every item has `seq > since`, sorted `seq ASC`.
  - Errors: `400` invalid `since`, `404` match not found.

### 4. Predictions & Leaderboard
- `POST /api/matches/:id/predictions` (Auth required)
  - Body: `{ "innings": 1, "over": 2, "bucket": "6-10" }` (also validate `bucket` ∈ `["0-5", "6-10", "11+"]`).
  - `201 Created` → `{ "prediction": { id, matchId, innings, over, bucket, points: null, createdAt } }`
  - Errors:
    - `400` invalid bucket/over/innings
    - `401` unauthenticated
    - `404` match not found
    - `409` over already started/locked OR duplicate prediction for this fan & over
- `GET /api/matches/:id/predictions/me` (Auth required, UI helper)
  - Returns current fan's predictions for the active cycle.
- `GET /api/matches/:id/leaderboard`
  - `200 OK` → `{ "leaderboard": [ { "rank": 1, "userId": "...", "name": "Aarav", "points": 23, "predictionsCount": 4, "exactHits": 2 } ] }`

### 5. Fan Chat
- `POST /api/matches/:id/chat` (Auth required)
  - Body: `{ "text": "What a yorker!" }` (1–280 chars after trim)
  - Checks:
    1. Auth (`401`)
    2. Input validation (`400`)
    3. Rate limit: **5 messages / 10 seconds** per user (`429` + `Retry-After`)
    4. AI Moderation (`422` `{ "error": "Message blocked by moderation", "reason": "..." }`)
  - `201 Created` → `{ "message": { id, matchId, userId, userName, text, createdAt } }`
  - Broadcasts `{ "type": "chat", "message": { ... } }` on WS.
- `GET /api/matches/:id/chat?limit=50` (UI helper)
  - Returns latest approved messages in chronological order.

### 6. Ask the Match (AI Q&A)
- `POST /api/matches/:id/ask` (Optional auth; IP + user rate limited)
  - Body: `{ "question": "Who is the top scorer?" }`
  - `200 OK` → `{ "answer": "...", "grounded": true }` (include `"sources"` optional metadata for UI transparency).
  - Never invents numbers; refuses unanswerable questions cleanly with `200 OK` and a clear refusal string (e.g., `"I can only answer questions from the stored ball-by-ball data for this match..."`).

### 7. Simulate (Admin Only)
- `POST /api/matches/:id/simulate` (Auth required, `role === 'admin'`)
  - Optional body: `{ "outcome": "6" | "4" | "wicket" | "wide" | ... }` (or random realistic delivery if empty).
  - `201 Created` (or `200 OK`) → `{ "ball": { ... } }`
  - Errors: `401` unauthenticated, `403` non-admin fan, `404` match not found.

---

## WebSocket Contract

Endpoint: `ws://<host>/ws?matchId=<id>&since=<seq>` (or `wss://` in production)

### Server → Client Messages

Every **ball** message matches the required contract strictly:
```json
{
  "type": "ball",
  "seq": 42,
  "matchId": "demo",
  "cycle": 1,
  "innings": 1,
  "over": 3,
  "ballInOver": 4,
  "overLabel": "2.4",
  "batter": "V. Kohli",
  "bowler": "J. Bumrah",
  "runsBatter": 4,
  "runsExtras": 0,
  "runsTotal": 4,
  "extraType": null,
  "isLegal": true,
  "isWicket": false,
  "wicketType": null,
  "dismissedPlayer": null,
  "commentary": null,
  "scoreboard": {
    "runs": 38,
    "wickets": 1,
    "legalBalls": 16,
    "overs": "2.4",
    "runRate": 14.25
  },
  "timestamp": "2026-12-26T17:30:00.000Z"
}
```

Additional realtime event types (same socket):
- `commentary`: `{ "type": "commentary", "matchId": "demo", "seq": 42, "commentary": "Crisp cover drive racing to the fence for four!" }`
- `chat`: `{ "type": "chat", "matchId": "demo", "message": { ... } }`
- `leaderboard_update`: `{ "type": "leaderboard_update", "matchId": "demo", "innings": 1, "over": 2, "actualRuns": 9, "actualBucket": "6-10", "leaderboard": [...] }`
- `innings_summary`: `{ "type": "innings_summary", "matchId": "demo", "cycle": 1, "innings": 1, "summary": "...", "highlights": ["...", "...", "..."] }`
- `match_reset`: `{ "type": "match_reset", "matchId": "demo", "newCycle": 2 }` (sent when demo loops — `seq` still keeps increasing!)
- `error`: `{ "type": "error", "code": "MATCH_NOT_FOUND", "message": "..." }`

Keep-alive: Server sends WS `ping` every 25s and terminates dead sockets that don't respond with `pong` so zombie connections never leak memory.
