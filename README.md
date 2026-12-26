# Krikbuzz Live — Project Documentation

Real-time cricket match centre with AI commentary, grounded match Q&A, over-by-over predictions, live leaderboard, and moderated fan chat.

> **Status:** Phase 0 in progress — \$0 stack confirmed (Vercel Free + Render/Koyeb Free + Neon Free + Upstash Free + Groq/Gemini/OpenRouter free fallback chain).

## Planning Docs Index

| # | Document | Purpose |
|---|----------|---------|
| 01 | [Requirements & Checklist](./docs/01-requirements.md) | M1–M7, G1–G2, Bonus, API contract, and evaluation point breakdown |
| 02 | [System Architecture](./docs/02-architecture.md) | Stack decision, Mermaid diagrams, WS replay protocol, Redis scaling |
| 03 | [Data Model & API Contract](./docs/03-data-model-and-api.md) | DB schema, cricket math rules, exact REST & WebSocket contracts |
| 04 | [AI Design & Guardrails](./docs/04-ai-design-and-guardrails.md) | Non-blocking commentary, grounded Ask-the-Match, HTTP 422 moderation |
| 05 | [Implementation Roadmap](./docs/05-implementation-roadmap.md) | Step-by-step build phases, commit milestones, test & deploy plan |
| 06 | [Walkthrough Prep](./docs/06-walkthrough-prep.md) | Answers to the 3 evaluation walkthrough questions & edge-case notes |

## Quick Start Checklist (Before Coding)

1. Confirm tech stack (Frontend, Backend, Database, LLM provider)
2. Decide which Good-to-Have (G1, G2) and Bonus items to target
3. Obtain an LLM API key (e.g., Gemini, Groq, or OpenRouter)
4. Start Phase 0 in [`docs/05-implementation-roadmap.md`](./docs/05-implementation-roadmap.md)
