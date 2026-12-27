# Krikbuzz Live

A real-time, mobile-first cricket match centre with AI commentary, zero-hallucination match Q&A, over-by-over predictions, live leaderboard, and moderated fan chat.

## Highlights

- **Sub-second Realtime (`M3`):** Native `ws` hub (`/ws?matchId=<id>&since=<seq>`) with gapless `REPLAYING → buffer → drain (seq > lastSentSeq) → LIVE` replay.
- **Always-Live `demo` Simulator (`M2`):** Bowls a realistic delivery every 2.5 seconds forever, incrementing `cycle` on reset while keeping `seq` strictly monotonic so reconnecting fans never miss balls.
- **Cricket-Accurate Engine (`M2`):** Legal balls vs wides/no-balls/byes/leg-byes, fractional run rate (`legalBalls / 6`), and unit-tested scoring helpers in `@krikbuzz/shared`.
- **Race-Free Predictions (`M4`):** Match-row locking prevents locking races (even on a wide at `0.0`), DB unique constraint blocks double predictions (`409`), idempotent scoring (`+10` exact / `+3` adjacent).
- **Moderated Fan Chat (`M5`):** Sliding-window rate limit (5 msgs / 10s → `429` + `Retry-After`) + two-stage moderation (deterministic filter + LLM classifier allowing sports banter, blocking abuse with `422`).
- **Grounded AI (`M6`):** Non-blocking ball commentary + **3-layer zero-hallucination Ask the Match** (SQL Fact Pack + `temperature: 0` + numeric grounding verifier) with free-tier fallback chain (`Groq → Gemini → OpenRouter → deterministic templates`).
- **Good-to-Have & Bonus:**
  - **G1:** Horizontal WS scaling across 2 instances via Redis Pub/Sub + atomic Lua simulator leader lock
  - **G2:** AI innings summary with **3 grounded highlights** at innings end
  - **B1:** Web Push notifications for wickets (`web-push` + VAPID + Service Worker `push` handler)
  - **B2:** Installable offline PWA (`manifest.webmanifest`, `sw.js`, `localStorage` scorecard cache)
  - **B3:** Voice "Ask the Match" via Web Speech API

## Feature Status

| Req | Feature | Status | Notes |
|-----|---------|--------|-------|
| **M1** | Auth & server-enforced roles (`fan` / `admin`) | ✅ Complete | `bcryptjs`, JWT Bearer, signup forces `role: "fan"`, `401`/`403` enforced |
| **M2** | Live feed, monotonic `seq`, accurate scoreboard, `demo` simulator | ✅ Complete | 2.5s cadence, infinite loop (`cycle++`, `seq` never resets), legal-ball overs & fractional RR |
| **M3** | Realtime WS `< 1 s` (50 clients) & reconnect replay | ✅ Complete | Native `ws`, `REPLAYING → buffer → LIVE`, measured **`max=31ms`**, 0 gaps/dups |
| **M4** | Locked predictions, no duplicates, `+10`/`+3` scoring, leaderboard | ✅ Complete | Row-locked race-free check (locks on wide at `0.0`), `UNIQUE` DB constraint, idempotent scorer |
| **M5** | Realtime fan chat, `5/10s` rate limit, AI moderation (`422`) | ✅ Complete | Sliding window (`429` + `Retry-After`), regex + LLM banter-safe moderation |
| **M6** | Non-blocking commentary + grounded "Ask the match" | ✅ Complete | Viewer-gated async commentary + SQL Fact Pack + `temp=0` + numeric grounding verifier |
| **M7** | Responsive mobile UI, states, keyboard & screen-reader basics | ✅ Complete | Next.js 15 + Tailwind v4, `aria-live="polite"`, arrow-key tabs, skeletons/offline/error states |
| **G1** | Scale WS hub across 2 instances with Redis Pub/Sub | ✅ Complete | Verified locally (`21 ms` A → Redis → B) + Lua leader lock |
| **G2** | AI innings summary with 3 highlights | ✅ Complete | Generated & broadcast at innings end, Zod-enforced 3 highlights |
| **B1** | Push notifications for wickets | ✅ Complete | `web-push` + VAPID + `push_subscriptions` + header bell toggle + SW `push` handler |
| **B2** | Offline PWA scorecard | ✅ Complete | `manifest.webmanifest`, `sw.js`, `localStorage` cache |
| **B3** | Voice "Ask the match" | ✅ Complete | Web Speech API mic input in Ask AI tab |

## Measured Benchmarks (Local Docker)

| Benchmark | Result | SLA |
|-----------|--------|-----|
| 50 concurrent WS clients live fan-out (150 deliveries) | `min=13ms` · `p50=14ms` · `p95=31ms` · **`max=31ms`** | `< 1,000 ms` |
| Reconnect replay (10 dropped clients, 3 missed + 1 live) | **0 gaps, 0 duplicates** | 0 gaps / dups |
| G1 cross-instance (`A:4101 → Redis → B:4102`) | **`21 ms`** | `< 1,000 ms` |

## Local Quick Start

> **Windows PowerShell tip:** If `npm.ps1` is blocked by execution policy, use `npm.cmd` (or run from Git Bash / CMD).

```bash
# 1. Start PostgreSQL 16 + Redis 7
docker compose up -d

# 2. Configure environment
cp .env.example .env

# 3. Install & build
npm install
npm run build

# 4. Push schema & seed admin + demo match
npm run db:push
npm run db:seed

# 5. Start API (http://localhost:4000) and Web (http://localhost:3000)
npm run dev:api
# In a second terminal:
npm run dev:web
```

Seeded admin account (configurable in `.env`): `admin@krikbuzz.local` / `ChangeMe123!`.

## Running Tests & Benchmarks

```bash
# Unit tests (cricket math & scoring)
npm test

# Full evaluator API + WS contract suite (with API running)
npm run test:contract

# 50-client WS latency & reconnect replay benchmark
npm run test:ws

# G1 2-instance Redis Pub/Sub verification
npm run test:g1
```

## \$0 Free-Tier Deployment Guide

No credit card required for any layer:

| Layer | Service | Config |
|-------|---------|--------|
| **PostgreSQL** | [Neon Free](https://neon.tech) | Copy `DATABASE_URL` (0.5 GB, no 30-day expiry) |
| **Redis (optional / G1)** | [Upstash Free](https://upstash.com) | Copy `rediss://` URL as `REDIS_URL` (500k cmds/mo) |
| **Backend (`apps/api` + WS)** | [Render Free](https://render.com) or Koyeb Free | Blueprint included in [`render.yaml`](./render.yaml) |
| **Frontend (`apps/web`)** | [Vercel Free](https://vercel.com) | Set Root Directory to `apps/web` (uses [`apps/web/vercel.json`](./apps/web/vercel.json)); set `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_WS_URL` (`wss://...`) |
| **LLM Keys (optional)** | Groq / Gemini AI Studio / OpenRouter | Free tiers work in fallback order; app also runs cleanly on deterministic grounded fallbacks if unset |

> **Demo-day tip:** Render Free sleeps after 15 minutes of inactivity (~30–50s cold start). Hit `GET <api-url>/api/health` once before evaluating or sharing the link.

## AI Usage Log

This project was built solo with **Antigravity (AI pair-programming assistant)** during the Round 2 window, with every architectural decision, code path, and test verified locally:

| Area | How AI Was Used | Human Verification / Engineering Ownership |
|------|-----------------|--------------------------------------------|
| **Planning & Docs** | Drafted `docs/01–07` and `ARCHITECTURE.md` | Confirmed \$0 free-tier stack (Groq/OpenRouter/Vercel/Render/Neon) & trade-offs |
| **Backend (`M1–M6`, `G1–G2`)** | Scaffolded Drizzle schema, Express routes, `ws` hub, AI services | Fixed real-world bugs caught in testing: `dotenv` `override: true` breaking host `PORT`, Groq `gpt-oss-20b` empty output (`reasoning_effort: "low"`), retired OpenRouter model (`openrouter/free`) |
| **Frontend (`M7`, `B2`, `B3`)** | Built mobile-first Next.js 15 UI, PWA assets, Voice Ask | Fixed React 19 Strict Mode duplicate WS race (`cancelled` flag in `useMatchSocket.ts`) |
| **Testing & Benchmarks** | Generated Vitest unit tests, 11-check contract suite, 50-client WS & G1 scripts | Executed locally against Docker Postgres & Redis; verified every assertion passes |

## Architecture & Planning Docs

| # | Document | Purpose |
|---|----------|---------|
| — | [ARCHITECTURE.md](./ARCHITECTURE.md) | System diagram, data model, trade-offs, 100k scaling |
| 01 | [Requirements & Checklist](./docs/01-requirements.md) | M1–M7, G1–G2, Bonus, and API contract reference |
| 02 | [System Architecture](./docs/02-architecture.md) | Stack, Mermaid diagrams, WS replay protocol, Redis scaling |
| 03 | [Data Model & API Contract](./docs/03-data-model-and-api.md) | DB schema, cricket math rules, REST & WS specs |
| 04 | [AI Design & Guardrails](./docs/04-ai-design-and-guardrails.md) | Non-blocking commentary, zero-hallucination Ask, `422` moderation |
| 05 | [Implementation Roadmap](./docs/05-implementation-roadmap.md) | Build phases 0–8 & deploy guide |
| 06 | [Walkthrough Prep](./docs/06-walkthrough-prep.md) | Answers to the 3 evaluation walkthrough questions |
| 07 | [Status & Next Steps](./docs/07-status-and-next-steps.md) | What's done so far & your exact action checklist |
