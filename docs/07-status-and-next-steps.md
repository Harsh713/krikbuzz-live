# 07 — Project Status & Your Next Steps

> **Last updated:** 2026-12-27 · **Current state:** All Mandatory (`M1–M7`), Good-to-Have (`G1–G2`), and 2 Bonus (`B2`, `B3`) features are built, verified, and committed cleanly across 9 Git commits.

---

## Part 1 — Everything Done So Far

### Commit History

| Commit | Phase | What Was Delivered |
|--------|-------|--------------------|
| `2bb8d7c` | Phase 0 | Monorepo scaffold (`packages/shared`, `apps/api`, `apps/web`), `docker-compose.yml` (Postgres 16 + Redis 7), `.env.example`, planning docs `01–06`, `GET /api/health` |
| `f4a518c` | Phase 1 (`M1`) | `bcryptjs` password hashing, JWT Bearer auth, forced `role: "fan"` on signup, server-side RBAC (`401`/`403`), idempotent `db:seed` (admin + `demo` match) |
| `544d369` | Phase 2 (`M2`) | Pure cricket math (`packages/shared/src/cricket.ts`) + 7 Vitest tests, atomic `recordBall()` (`SELECT ... FOR UPDATE`, monotonic `seq`), `GET /api/matches`, `GET /api/matches/:id/balls?since=`, admin-only `POST /api/matches/:id/simulate`, always-live 2.5s `demo` simulator |
| `9f17a9d` | Phase 3 (`M3`, `G1`) | `PubSubBus` (`LocalEventBus` + `RedisPubSubBus` with Lua leader lock), native `ws` hub (`/ws?matchId=&since=`) with gapless `REPLAYING → buffer → drain → LIVE` replay, 50-client latency & replay benchmark, G1 2-instance Redis test |
| `8996467` | Phase 4 (`M4`) | Race-free locked over predictions (`409` on duplicate or started over—even after a wide at `0.0`), idempotent over scoring (`+10` exact / `+3` adjacent / `0`), live leaderboard + `leaderboard_update` WS broadcast |
| `f82acfc` | Phase 5 (`M5`) | Free multi-provider LLM fallback chain (`Groq → Gemini → OpenRouter → null`), sliding-window rate limiter (`5 msgs / 10s → 429 + Retry-After`), two-stage chat moderation (regex + LLM allowing sports banter, blocking abuse with `422`), realtime `chat` WS broadcast |
| `dd0dbf3` | Phase 6 (`M6`, `G2`) | Deterministic SQL/TS Fact Pack, numeric grounding verifier, non-blocking viewer-gated commentary worker, cached `POST /api/matches/:id/ask` with out-of-scope refusal, **G2** innings summaries (3 grounded highlights), `/scorecard` & `/summaries` endpoints |
| `12dfe0f` | Phase 7 (`M7`, `B2`, `B3`) | Mobile-first Next.js 15 + Tailwind v4 UI (`128 kB` First Load JS), sticky scoreboard, `useMatchSocket` hook with backoff/dedup/gap-healing, offline PWA (`manifest.webmanifest`, `sw.js`, `localStorage` cache = **B2**), Voice "Ask the Match" (**B3**), Auth modal, Admin simulate controls, keyboard-accessible tabs |
| `fd680ad` | Phase 8 | Evaluator contract test suite (`tests/contract/contract.test.mjs`), `render.yaml`, `apps/web/vercel.json`, updated `README.md`, `1 four` / `1 six` grammar polish |

### Requirements Status Checklist

| Req | Description | Status |
|-----|-------------|--------|
| **M1** | Auth & server-enforced `fan` / `admin` roles | Done & verified |
| **M2** | Sequenced live feed, accurate cricket math, always-live `demo` simulator | Done & verified |
| **M3** | Native WS fan-out `< 1 s` (50 clients) + gapless reconnect replay | Done & verified (`max=31ms`, 0 gaps/dups) |
| **M4** | Locked predictions, no double predictions, `+10`/`+3` scoring, live leaderboard | Done & verified |
| **M5** | Realtime fan chat, `5/10s` rate limit (`429`), AI moderation (`422`) | Done & verified |
| **M6** | Non-blocking commentary + zero-hallucination "Ask the match" | Done & verified |
| **M7** | Mobile-first UI, loading/empty/error/offline states, a11y basics | Done & built |
| **G1** | Scale WS hub across 2 instances with Redis Pub/Sub | Done & verified (`21ms` cross-instance) |
| **G2** | AI innings summary with 3 grounded highlights | Done & verified |
| **B2** | Offline PWA scorecard (`manifest.webmanifest` + `sw.js` + cache) | Done & built |
| **B3** | Voice "Ask the Match" (Web Speech API mic button) | Done & built |
| **B1** | Web Push notifications for wickets | Not built yet (optional extra) |

### Verified Automated Results

- **Unit tests (`npm.cmd test`):** `7/7` passed (`6 ms`)
- **Evaluator contract suite (`npm.cmd run test:contract`):** `11/11` passed
- **50-client WS fan-out benchmark:** `150/150` deliveries · `min=13ms` · `p50=14ms` · `p95=31ms` · **`max=31ms`**
- **Reconnect replay (10 dropped clients, 3 missed + 1 live):** **0 gaps, 0 duplicates**
- **G1 2-instance Redis Pub/Sub (`A:4101 → Redis → B:4102`):** **`21 ms`**
- **Production build & typecheck:** Clean across `@krikbuzz/shared`, `@krikbuzz/api`, and `@krikbuzz/web`

### Local Environment Already Set Up

- `.env` created from `.env.example` (gitignored — secrets stay out of Git)
- Docker containers running: `krikbuzz-postgres` (`:5432`) and `krikbuzz-redis` (`:6379`)
- Drizzle schema pushed (all 6 tables live in Postgres)
- Database seeded:
  - Admin account: `admin@krikbuzz.local` / `ChangeMe123!`
  - Demo match: `demo` (`India vs Australia — Live Demo T5`)

---

## Part 2 — What You Need To Do Next

### 1. Run & Explore Locally (Right Now)

Open **two PowerShell terminals** in `d:\India Ai Open`:

```powershell
# Terminal 1 — Backend API + WebSocket + Live Simulator (http://localhost:4000)
npm.cmd run dev:api

# Terminal 2 — Mobile-First Frontend (http://localhost:3000)
npm.cmd run dev:web
```

Then open **`http://localhost:3000`** and test:
- [ ] Watch live balls & commentary stream in automatically
- [ ] Sign up a **Fan** account → place a prediction on the **Predict** tab → wait for the over to finish & see leaderboard update
- [ ] Test **Chat** tab: send normal hype (*"What a massive 6!"*), try an insult (expect `422` block), send 6 rapid messages (expect `429`)
- [ ] Test **Ask AI** tab: click `"Who is the top scorer?"`, `"What is the weather in Mumbai?"` (expect refusal), and test the **🎤 voice button** (Chrome/Edge)
- [ ] Open DevTools → **Network → Offline** to verify the cached offline scorecard banner (**B2**)
- [ ] Log out and log in as Admin (`admin@krikbuzz.local` / `ChangeMe123!`) to test the **Admin Controls** buttons on the Live tab
- [ ] Optional: shrink browser width to `375px` (or DevTools mobile view) to check mobile layout

### 2. Add Free AI API Key(s) (Recommended Before Demo)

Currently `.env` has no LLM keys set, so AI runs on built-in deterministic fallbacks. Grab **at least one** free key (no credit card needed) and paste it into `.env`:

- [ ] **Groq (1st choice, fastest):** [console.groq.com/keys](https://console.groq.com/keys) → set `GROQ_API_KEY=...`
- [ ] **Gemini (2nd choice, fallback):** [aistudio.google.com/apikey](https://aistudio.google.com/apikey) → set `GEMINI_API_KEY=...`
- [ ] **OpenRouter (3rd choice, fallback):** [openrouter.ai/keys](https://openrouter.ai/keys) → set `OPENROUTER_API_KEY=...`
- [ ] Save `.env`, restart Terminal 1 (`Ctrl+C`, then `npm.cmd run dev:api`), and verify live LLM commentary + moderation + Ask responses!

### 3. Push to GitHub

- [ ] Create a new repository on GitHub (e.g., `krikbuzz-live`)
- [ ] Connect remote and push your 9 commits:
  ```powershell
  git remote add origin https://github.com/<your-username>/krikbuzz-live.git
  git branch -M main
  git push -u origin main
  ```
- [ ] Double-check `.env` is **NOT** visible on GitHub (it's already in `.gitignore`)

### 4. Deploy Live for \$0 (Optional, If Sharing a Public URL)

- [ ] **Database — [Neon Free](https://neon.tech):** Create project → copy `DATABASE_URL`
- [ ] **Redis (optional, only for G1) — [Upstash Free](https://upstash.com):** Create DB → copy `rediss://...` as `REDIS_URL`
- [ ] **Backend — [Render Free](https://render.com):** New Blueprint → select your GitHub repo (reads [`render.yaml`](../render.yaml)) → fill in `DATABASE_URL`, `ADMIN_PASSWORD`, `GROQ_API_KEY` (and/or `GEMINI_API_KEY`), and leave `CORS_ORIGIN` ready to update after Vercel deploys
- [ ] **Frontend — [Vercel Free](https://vercel.com):** Import the same GitHub repo → set **Root Directory** to `apps/web` → add env vars:
  - `NEXT_PUBLIC_API_URL=https://<your-render-service>.onrender.com`
  - `NEXT_PUBLIC_WS_URL=wss://<your-render-service>.onrender.com`
- [ ] Go back to Render → set `CORS_ORIGIN=https://<your-vercel-app>.vercel.app` (redeploy)
- [ ] Run the contract suite against your live URL:
  ```powershell
  $env:API_URL="https://<your-render-service>.onrender.com"
  $env:ADMIN_PASSWORD="<your-render-admin-password>"
  npm.cmd run test:contract
  ```
- [ ] **Demo-day tip:** Hit `https://<your-render-service>.onrender.com/api/health` ~1 minute before an evaluator opens your site so Render wakes up from free-tier sleep

### 5. Optional Security Hardening Before Sharing Publicly

- [ ] Change `ADMIN_PASSWORD` in `.env` / Render from `ChangeMe123!` to a strong password
- [ ] Replace `JWT_SECRET` in local `.env` (Render's `render.yaml` auto-generates a strong one via `generateValue: true`)

### 6. Prepare for the Evaluation Walkthrough

- [ ] Read [`docs/06-walkthrough-prep.md`](./06-walkthrough-prep.md) once so you can explain smoothly:
  1. How a reconnecting fan gets missed balls (buffer-before-query `REPLAYING → LIVE` + monotonic `seq`)
  2. How you stop the AI from inventing stats (SQL Fact Pack + `temperature: 0` + numeric grounding verifier)
  3. What breaks first at 100,000 fans (single WS node, Postgres reconnect thundering herd, LLM quota, chat fan-out amplification)

### 7. Optional Extra Feature (Only If You Want More Bonus Points)

- [ ] **Bonus B1 — Web Push notifications for wickets** (VAPID keys + push subscription table + SW `push` event listener) — ask me whenever you want to add it!
