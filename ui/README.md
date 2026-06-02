# ui/ — realized design system + screen mockups

This folder is the **source of truth for what Bujhchi looks like**: the design tokens and the per-screen mockups. For any UI-shaped block (e.g. a teacher web screen, a mobile screen), read the relevant mockup here **before** building, and implement against these tokens — do not invent new visual direction.

## What's here

- **`tokens.css`, `tokens-dark.css`, `tokens-mobile.css`** — the canonical design tokens (color via `oklch`, typography: Source Serif 4 / IBM Plex Sans / IBM Plex Mono, radii, spacing). These are the authority. The app themes implement them:
  - `apps/web/src/app/globals.css` (web)
  - `apps/mobile/src/theme/tokens.ts` (mobile)
  If a token changes here, update those to match.
- **`screens-web-*.jsx`, `screens-student-web.jsx`** — web screen mockups (teacher + student).
- **`screens-m-*.jsx`, `screens-mobile*.jsx`, `screens-student-practice.jsx`** — mobile screen mockups.
- **`shared.jsx`, `shared-mobile.jsx`** — shared mockup components (top bars, pills, cards) showing the intended composition.
- **`android-frame.jsx`, `ios-frame.jsx`, `design-canvas.jsx`, `index.html`, `Bujhchi-Teacher-Tracking.html`** — the canvas/harness that renders the mockups in a browser.
- **`.design-canvas.state.json`** — design-canvas tool state (not authored by hand).

These are **mockups, not shipping code** — JSX with inline styles for visual reference. Don't import them into `apps/`. Translate the layout + tokens into the real component (Next.js / Expo).

## Relationship to `design/`

- **`design/` owns the product thinking** (product definition, scope, roles, journeys, domain model, state machines, business model) and the **directional** visual note `design/08-visual-direction-notes.md` (the "why / feeling"). This folder is the realized **"what / how"**.
- **`ui/uploads/*.md` are tool-ingested COPIES of the `design/*.md` product docs** (the design canvas stored them when those docs were fed in). They are **not** a second source of truth — `design/` is authoritative for the product docs. Don't edit `ui/uploads/`; if a product doc changes, change it in `design/`.

## For agents

When `design/99999-build-order.md` marks a block **`ui`** (or `logic+ui`), consult the matching mockup here for the intended layout, then build against `tokens.css`. Blocks 23–31 were built this way.
