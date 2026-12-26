# 04 — AI Design & Guardrails

AI accounts for **18 points** directly (plus moderation in Fan Chat = 10 pts) and is **Walkthrough Question #2**: *"how you stop the AI from inventing stats?"*

## Design Principle

> **LLMs are narrators, never calculators or databases.**
> Every number, name, wicket count, run rate, and score is computed **deterministically in SQL / TypeScript** and handed to the LLM as immutable structured facts.

Use a clean multi-provider fallback abstraction (`apps/api/src/services/ai/provider.ts`) so the app stays **100% free** and never breaks on rate limits:
- `generateText({ system, prompt, maxTokens, temperature })`
- `generateJson<T>({ system, prompt, schema })`
- **Fallback chain (free tiers, no credit card required):**
  1. **Groq** (fast LPU inference; ~10 RPM / ~100 RPD free per model)
  2. **Gemini AI Studio** (~5–15 RPM free)
  3. **OpenRouter `:free` models** (~20 RPM / ~50 RPD free)
  4. **Deterministic local fallback** (crisp cricket templates / safe refusal) so CI, contract tests, and quota-exhausted demos never fail.

> **Free-tier quota math (critical!):**
> A `demo` ball every 3 seconds = **20/min = 1,200/hr = 28,800/day**. Calling an LLM blindly on every ball drains *any* free daily cap in minutes. Therefore:
> - Gate LLM commentary on **`connectedClients > 0`** (idle match = **0 LLM calls**).
> - Reserve LLM quota by priority: **Ask the Match & Chat Moderation > Wickets / 4s / 6s / Innings Summary > Routine dots & singles**.
> - Cache common **Ask the Match** answers per `(matchId, lastSeq, normalizedQuestion)` so duplicate questions cost **1** call.
> - Stage 1 deterministic chat filter blocks obvious abuse in `< 1 ms` with **0 LLM calls**.

---

## Feature 1: Non-Blocking Ball-by-Ball Commentary (M6a)

- **Trigger:** Fired asynchronously *after* the ball row is committed and broadcast over WS.
- **Latency isolation:** Wrapped in a short timeout (e.g., 5 s) and `try/catch`. A slow or failed LLM call **never** delays or crashes the ball feed.
- **Strict Grounding Prompt:**
  - `temperature: 0.4` (energetic cricket voice, low hallucination drift)
  - Input JSON **only** contains facts for this ball (batter, bowler, event type, runsBatter, runsExtras, extraType, isWicket, wicketType, overLabel, scoreRuns, scoreWickets, scoreOvers, scoreRunRate).
  - System instruction: *"Write exactly ONE short line (max 22 words) of cricket commentary describing ONLY the facts in the JSON. Do NOT mention fielding positions, shot speeds, stadium details, weather, past matches, or numbers not present in the JSON."*
- **Post-check Guardrail (lightweight):**
  - Strip quotes/newlines; truncate if > 160 chars.
  - Fallback template if LLM fails/times out (e.g., `FOUR! V. Kohli adds 4 runs off J. Bumrah (38/1 in 2.4).`) so every ball still gets a line!
- **Broadcast:** Persist to `balls.commentary` and emit `{ type: "commentary", matchId, seq, commentary }`.

---

## Feature 2: "Ask the Match" — Zero-Hallucination Q&A (M6b)

This is where we guarantee the AI **never invents a number** and **refuses what the data cannot answer**.

### Step-by-Step Pipeline

```mermaid
flowchart LR
    Q["User Question"] --> Scope["1. Scope / Intent Classifier"]
    Scope -->|"Out of scope"| Refuse["Return deterministic refusal"]
    Scope -->|"In scope"| FactPack["2. Build Deterministic Fact Pack from Postgres"]
    FactPack --> Gen["3. LLM Answer (temp=0, JSON facts only)"]
    Gen --> Verify["4. Numeric Grounding Verifier"]
    Verify -->|"All numbers exist in Fact Pack"| Out["Return grounded answer"]
    Verify -->|"Unverified number / error"| SafeFallback["Return deterministic refusal / safe stat"]
```

#### Layer 1 — Deterministic Fact Pack (from PostgreSQL, scoped to active cycle)
Never dump raw unstructured text and ask the LLM to "count runs". Pre-compute in TypeScript/SQL:
- Match state (`teamA`, `teamB`, `status`, `currentInnings`, `targetRuns`, `winner`)
- Per-innings scoreboard (`runs`, `wickets`, `overs`, `legalBalls`, `runRate`, `extrasBreakdown`: wides, noBalls, byes, legByes)
- **Batting scorecard** per player per innings (`runs`, `ballsFaced`, `fours`, `sixes`, `strikeRate`, `isOut`, `dismissal`)
- **Bowling figures** per player per innings (`legalBalls`, `overs`, `runsConceded`, `wickets`, `economy`, `wides`, `noBalls`)
- **Over-by-over summary** (`innings`, `over`, `runs`, `wickets`, `bucket`)
- **Pre-ranked leaders** (`topScorerInnings1`, `topScorerInnings2`, `overallTopScorer`, `topWicketTaker`, `lastBall`, `lastOver`)
- **Prediction leaderboard top 5** (optional, clearly separated)

#### Layer 2 — Strict Grounding Prompt
- `temperature: 0` (deterministic!)
- System rules:
  1. Answer **ONLY** using the JSON `FACTS` block provided.
  2. Never calculate, guess, extrapolate, or use outside cricket knowledge (no real-world career stats, player ages, weather, stadium capacity, or future win probabilities).
  3. If the question cannot be answered **solely** from `FACTS`, reply exactly with `"REFUSE: "` followed by a brief reason stating what data is unavailable.
  4. Keep answers crisp (1–3 sentences).

#### Layer 3 — Post-Generation Numeric Verifier (The Secret Weapon!)
Before returning the answer to the user:
1. Extract every number appearing in the LLM's answer (regex for integers & decimals, e.g. `/\b\d+(?:\.\d+)?\b/g`).
2. Compare each extracted number against the set of all numeric values present in `FACTS` (plus trivial constants from the question itself, like over numbers `"over 3"`).
3. If the answer contains a **number not found in `FACTS`**, reject the LLM response and return a safe refusal or deterministic fallback message!
4. Also log/handle `REFUSE:` prefix cleanly so `{ answer: "I don't have that information in this match's stored data...", grounded: false }`.

> **Why evaluators love this:** Even if a prompt-injection or edge question tricks the LLM into hallucinating `"Kohli has 72 career centuries"` or `"scoring 84 runs"`, Layer 3 catches `72` / `84` as ungrounded and blocks it deterministically.

---

## Feature 3: Chat Moderation — HTTP 422 (M5)

Target: Fast, accurate abuse blocking **without** breaking legitimate cricket banter (`"What a massive 6!"`, `"Crush them!"`, `"Out! Bowled him!"` must be **ALLOWED**!).

### Two-Stage Pipeline
1. **Stage 1 — Fast Deterministic Filter (< 1 ms):**
   - Normalize text (lowercase, collapse repeated chars/leetspeak basics).
   - Block blatant slurs, severe profanity list, or phishing/spam links immediately → `422`.
2. **Stage 2 — LLM Moderation (~200–600 ms):**
   - Structured JSON response: `{ "allowed": boolean, "category": "none|abuse|harassment|hate|spam|threat", "reason": string }`.
   - Prompt explicitly distinguishes **sports banter** (allowed: *"bowler got smashed"*, *"terrible shot"*, *"boom what a wicket"*) from **real abuse** (blocked: insults toward users/players, hate speech, slurs, threats, harassment, spam).
   - Timeout: 3 seconds.
   - **Fail-mode decision:** If LLM API errors/times out *after* Stage 1 passed, log a warning and choose **fail-open** (keep chat alive during evaluator tests if LLM is briefly throttled) OR configurable `MODERATION_FAIL_CLOSED=true` for strict production safety. Document this tradeoff clearly!
3. **Response when blocked:**
   - HTTP **`422 Unprocessable Entity`**
   - Body: `{ "error": "Message blocked by moderation", "category": "...", "reason": "..." }`
   - Never persist or broadcast the message.

---

## Feature 4: Innings Summary (G2)

- Triggered once per `(matchId, cycle, innings)` when an innings concludes (all 10 wickets or `oversPerSide` completed).
- Uses the exact same **Deterministic Fact Pack** from Postgres.
- Returns JSON `{ "summary": "...", "highlights": ["...", "...", "..."] }` (validated with Zod to guarantee exactly **3 highlights**).
- Runs the same numeric grounding verifier before persisting to `innings_summaries` and broadcasting `{ type: "innings_summary", ... }`.
