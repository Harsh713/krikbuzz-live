# 08 — Premium Minimal UI Redesign Plan ("Zero AI Slop")

> **Scope Guarantee:** Strictly `apps/web/` (styles, layout, icons, components). **Zero** changes to `apps/api/`, `packages/shared/`, WebSocket protocol, database schema, Neon, or Render. All existing features (`M1–M7`, `G1–G2`, `B1–B3`) keep identical wiring and behavior.

---

## How All 5 Sources Work Together (No Overlap, Zero Bloat)

| # | Source | Exact Role in Krikbuzz Live |
|---|--------|-----------------------------|
| 1 | **[Astryx](https://github.com/facebook/astryx)** (`@astryxdesign/core` + `@astryxdesign/theme-neutral`) | **Foundation & Accessibility:** React 19 native primitives & neutral base theme tokens (`Theme`, accessible `Button`, `Dialog`/modal patterns, form fields). Keeps styling open via Tailwind `className`. |
| 2 | **[Hairline UI](https://hairlineui.com/)** (`hairline-icons` + micro-interactions) | **Precision & "Expensive" Feel:** Razor-thin `1px` hairline borders (replacing heavy glowing boxes), crisp 16px/20px stroke SVG icons (replacing **all** emojis), **animated rolling digits** on live score/run-rate updates, calm micro-transitions. |
| 3 | **[`heydamir/unslop`](https://github.com/heydamir/unslop)** | **Refinement Process:** Slop Audit → 5-line Creative Direction → strict **9-pass order** (*Spacing → Color → Icons → Copy → Typography → Layout → Details → Visuals → Motion*) so nothing is rewritten blindly. |
| 4 | **[`nutlope/hallmark`](https://github.com/nutlope/hallmark)** | **Token Discipline & Multi-Width Audit:** Every color, radius, surface, border, and font derives from **root CSS custom properties** in `globals.css` (zero random Tailwind palette literals scattered in JSX). Final visual check at **375px mobile** & **1280px+ desktop**. |
| 5 | **[21st.dev](https://21st.dev/)** | **Minimal Component Patterns:** Crisp underline tab navigation, clean AI prompt/voice bar (inspired by minimal chat inputs), restrained empty states, high-density editorial scorecard & leaderboard tables — all harmonized to our root tokens. |

> **Pragmatic Build Note (~5 hrs left before Round 2 close):**
> We will test installing `@astryxdesign/core`, `@astryxdesign/theme-neutral`, and `@stylexjs/stylex` on a **safe revertable branch/checkpoint** first. If Next.js 15 + StyleX compiles cleanly, we use Astryx directly; if any bundler incompatibility slows us down, we keep Astryx's exact neutral token spec & accessible primitives via lightweight headless components + Tailwind v4 so **zero risk** ever touches our live link.

---

## Step 1 — Current UI "Slop Audit" (from `unslop` + `hallmark`)

| What Currently Screams "AI Template" | File(s) | Replacement |
|--------------------------------------|---------|-------------|
| Emoji icons (`🔔`, `🔕`, `🎤`, `🥇`, `🥈`, `🥉`) | `WicketAlertsButton.tsx`, `AskTab.tsx`, `PredictTab.tsx` | Crisp 16px 1.5px-stroke outline SVG icons (`Bell`, `BellOff`, `Mic`, `Square`, `X`, `Send`, `ArrowUpRight`) |
| Dark-blue `slate-900` / `#060a14` cliché + stacked bordered cards | All components | True obsidian neutral (`#0A0A0B` canvas, `#111113` subtle surface, `#18181B` elevated, `1px` `#242428` hairlines) |
| Neon gradient logo square (`from-rose-500 to-amber-500`) | `ScoreboardHeader.tsx` | Clean typographic wordmark + sharp minimal SVG mark (flat, crisp, monochrome + 1 emerald live dot) |
| Rainbow glowing borders on feed items (`border-rose-500/40`, `bg-indigo-950/20`, `bg-emerald-950/20`) | `LiveFeedTab.tsx` | Flat scannable editorial rows separated by `1px` bottom hairlines; outcome color lives **only** in the compact delivery badge (`4`, `6`, `W`) |
| Chunky green pill-box tab bar (`grid-cols-5 bg-slate-900 p-1`) | `MatchCentre.tsx` | Razor-thin **underline tab bar** with crisp active indicator line (Apple Sports / FotMob / Linear feel) |
| Noisy filler badges (`"AI Grounded"`, `"Verified Stats"`, `"Bonus B3"`) | `LiveFeedTab.tsx`, `AskTab.tsx` | Clean, authentic cricket copy (`Innings 1 Summary`, `Match stats only`, `Voice input`) |
| Default system font | `layout.tsx`, `globals.css` | **`Geist`** (or **`Inter`**) + **`Geist Mono`** via `next/font/google`, tight display tracking (`-0.03em`), disciplined `tabular-nums` |
| Cramped single-column desktop | `MatchCentre.tsx` | **Mobile (`< 1024px`):** sleek single-column match centre · **Desktop (`>= 1024px`):** balanced **2-column broadcast layout** (Live Feed / Scorecard main column + sticky Predict / Chat / Ask rail!) |

---

## Step 2 — 5-Line Creative Direction (`unslop`)

> **Product:** Krikbuzz Live — a fast, calm, broadcast-grade cricket scoreboard fans actually keep open for 3 hours on their phone.
> **Aesthetic:** *Swiss sports editorial meets Linear precision* — quiet obsidian canvas, razor-thin hairlines, generous breathing room, zero neon glow.
> **Hierarchy:** The live score (`47/1` + overs) owns the eye immediately; every ball, prediction, and stat sits cleanly on an invisible 4px grid.
> **Color Discipline:** 92% neutral monochrome, **1 primary turf-emerald accent** (`#22C55E` / `#16A34A` for Live dot & primary action), restrained semantic tones reserved strictly for cricket events (`W` crimson, `4` sky-cobalt, `6` turf-emerald, extras muted amber).
> **Motion:** Deliberate & quiet — smooth numeric roll when runs/wickets change, crisp underline slide on tabs, zero distracting pulses or bounces (except the single 6px live dot).

---

## Step 3 — Root Design Tokens (`hallmark` rule: zero stray literals)

Define all tokens once in `apps/web/src/app/globals.css`:

```css
:root {
  /* Surfaces (obsidian neutral, zero blue tint) */
  --kb-bg: #0a0a0b;
  --kb-surface: #111113;
  --kb-surface-elevated: #18181b;
  --kb-surface-hover: #1f1f23;

  /* Hairlines */
  --kb-border: rgba(255, 255, 255, 0.08);
  --kb-border-strong: rgba(255, 255, 255, 0.14);

  /* Ink */
  --kb-text: #fafafa;
  --kb-text-secondary: #a1a1aa;
  --kb-text-muted: #71717a;

  /* Single Brand Accent (Turf Emerald) */
  --kb-accent: #10b981;
  --kb-accent-fg: #04130d;

  /* Semantic Ball Events Only */
  --kb-four: #3b82f6;
  --kb-six: #10b981;
  --kb-wicket: #ef4444;
  --kb-extra: #d97706;

  /* Radii */
  --kb-radius-sm: 6px;
  --kb-radius-md: 10px;
  --kb-radius-lg: 14px;
}
```

*(Optionally also define `[data-theme="light"]` tokens for an editorial white Cricinfo-style toggle if desired — kept off by default to stay ultra-focused!)*

---

## Step 4 — The 9-Pass Execution Order (`unslop` + `Astryx` + `Hairline UI` + `21st.dev`)

1. **Dependencies & Fonts (Checkpoint Branch `ui/minimal-redesign`):**
   - Load `Geist` + `Geist Mono` via `next/font/google` in `apps/web/src/app/layout.tsx`.
   - Install `@astryxdesign/core`, `@astryxdesign/theme-neutral`, `@stylexjs/stylex` in `@krikbuzz/web` and wrap root in `<Theme value={themes[defaultThemeSlug]}>` (override tokens with `--kb-*`).
   - Add crisp inline vector icon set (`apps/web/src/components/Icons.tsx`) modeled on `hairline-icons` (16px/20px, crisp stroke, zero extra bundle bloat).
2. **Pass 1 — Spacing & Grid:** Standardize 4px/8px rhythm, unify max-width (`max-w-2xl` mobile, `max-w-6xl` 2-col desktop), tighten sticky header vertical footprint so more live balls show above the fold on 375px phones.
3. **Pass 2 — Color:** Strip every `slate-*` / `indigo-*` / neon gradient glow; replace strictly with `--kb-*` root tokens.
4. **Pass 3 — Icons:** Remove **every single emoji** from `ScoreboardHeader`, `WicketAlertsButton`, `AskTab`, `PredictTab`, `AuthModal`; swap in crisp vector icons.
5. **Pass 4 — Copy:** Cut AI-sounding hype/filler labels (`"AI Grounded"`, `"Verified Stats"`, `"Bonus B3"`, `"Start the stadium roar!"`, `"Join Krikbuzz Live"` → crisp editorial cricket copy like `"Match Stats"`, `"Innings 1 Summary"`, `"Voice"`, `"No messages yet"`).
6. **Pass 5 — Typography:** Hero score (`40px`, `-0.04em` tracking, `tabular-nums`), overs/RR mono alignment, crisp `11px` uppercase tracked labels (`0.06em`) for table headers and section kickers.
7. **Pass 6 — Layout:**
   - Sleek hairline **underline tabs** (with keyboard arrow navigation preserved!).
   - Flat hairline-divided ball-by-ball rows (no boxes around every ball!).
   - Desktop 2-column layout: **Left** = Live Feed / Scorecard; **Right** = tabbed side rail (Predict / Chat / Ask AI) so desktop fans see score + feed + chat/predictions simultaneously!
8. **Pass 7 — Details:** Refined `21st.dev`-style minimal chat input & Ask prompt bar with embedded mic & send buttons, sharp tabular Leaderboard (numeric `01`, `02`, `03` instead of medal emojis), crisp compact `Last 6` strip.
9. **Pass 8 — Visuals & States:** Calm loading skeletons (subtle shimmer on `--kb-surface`), tasteful empty states, restrained inline banners for Offline / Reconnecting / `422` Moderation / `429` Rate Limit.
10. **Pass 9 — Motion (`Hairline UI`):** Smooth `<RollingNumber />` digit transition on the live score (`runs`/`wickets`), crisp `150ms` tab underline transition, subtle `fade-in-up` on newly arrived balls (respecting `prefers-reduced-motion`).

---

## Step 5 — Verification & Safe Ship Checklist

- [ ] `npm.cmd run build -w @krikbuzz/web` — zero errors
- [ ] `npm.cmd run typecheck -w @krikbuzz/web` — zero errors
- [ ] All backend/shared files untouched (`git diff --stat apps/api packages/shared` is **empty**)
- [ ] All interactive features preserved: Live WS replay, Offline banner, Auth modal, Admin simulate, Predict locking + leaderboard, Chat `422`/`429`, Ask + Voice mic (transcribe-first!), Wicket Push bell, Scorecard
- [ ] Token audit check: zero stray emojis, zero `from-rose-500`, zero glowing `bg-indigo-950` / `bg-emerald-950` boxes
- [ ] Visual check on **375px mobile** & **1280px desktop**
- [ ] Merge to `main` + push to GitHub + `npx.cmd vercel@latest --prod` *(Render & Neon completely untouched!)*
