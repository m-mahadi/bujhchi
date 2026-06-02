# Bujhchi — Visual Direction Notes

> **The design system is realized in `ui/`** — `ui/tokens.css` (teacher/light), `ui/tokens-dark.css` (student/dark), `ui/tokens-mobile.css` (mobile), and the per-screen mockups (`ui/screens-*.jsx`). Those files are the source of truth for **exact** values. This note is the **why** behind them, kept in sync with what `ui/` actually ships so it doesn't go stale. When building a `ui` block, read the matching mockup and implement against the tokens — see `ui/README.md`. The web app mirrors these tokens in `apps/web/src/app/globals.css`; mobile in `apps/mobile/src/theme/tokens.ts`.

## The feeling

Bujhchi is a **minimal, calm, precise** interface. The north star is:

> **quiet academic intelligence**

Composed, premium, trustworthy, modern without being flashy — more reduced than typical SaaS dashboards or colorful edtech. It must never become childish edtech, loud AI futurism, generic dashboard SaaS, or a dense feature wall.

## One design language, two temperatures

Teacher and student surfaces are the **same system** — same typography, spacing discipline, card/surface logic, hairline structure, and restraint — split only by *temperature*:

| | Teacher (light) | Student (dark) |
|---|---|---|
| Mood | light, calm, analytical, report-like | focused, immersive study energy |
| Canvas | warm white (`--bg` ≈ `oklch(0.985 0.004 80)`) | deep charcoal / near-black (`--bg` ≈ `oklch(0.18 …)`) |
| Text | charcoal ink (`--ink` ≈ `oklch(0.22 …)`) | off-white (`--ink` ≈ `oklch(0.96 …)`) |
| Sole accent | academic **ink-blue** (`--accent` ≈ `oklch(0.40 0.07 245)`) | warm **gold** (`--accent` ≈ `oklch(0.78 0.10 78)`) |
| Promise | *"Bujhchi has organized the classroom mess for me."* | *"Sit down, focus, and understand exactly how to improve."* |

The dark theme is the same hue family re-lit (`.bj-dark` / `.mob.dark` just remap the variables), not a different brand. **One accent per temperature** — don't introduce a second.

## Typography (realized)

Three families, each with a fixed role:

- **Source Serif 4** (`--serif`, `.bj-serif`) — headings, marks, and numbers. Uses lining + **tabular** numerals so scores and tables align. Slight negative letter-spacing.
- **IBM Plex Sans** (`--sans`) — all body, labels, controls.
- **IBM Plex Mono** (`--mono`, `.bj-mono`) — question numbers, tags, codes, anything tabular/technical.

Numbers in data (marks, percentages) use `font-variant-numeric: tabular-nums lining-nums` (`.bj-num`).

## Color system (realized)

- **One accent per surface** (ink-blue for teacher, gold for student) — used sparingly.
- **Semantic tones are low-saturation and share a lightness (~0.6 on light), so they read as a calm set, not alerts:**
  - `--clay` (`oklch(0.58 0.10 28)`, warm red) — **attention / weak / underperformance** (students to check in, low marks, missed).
  - `--sage` (`oklch(0.58 0.06 150)`, muted green) — **notable / positive** (high marks, standouts).
  - `--straw` (`oklch(0.66 0.08 80)`, amber) — **completion / input issues** (unreadable answers, in-progress).
- **Text is a four-step ink ramp** (`--ink` → `--ink-4`) for hierarchy instead of weight or color.
- **Structure is hairlines, not heavy borders or shadows** (`--hairline`), with cards on `--surface` at `--r-lg` (14px). Scrollbars stay quiet. Status is a 6–7px dot, not a badge, where possible.

## Mobile conventions

Same brand DNA, native-tuned (`ui/tokens-mobile.css`): grouped-list backgrounds, pure-white cards (`.mob-card` / `.mob-group`), 44px minimum touch targets, row items separated by hairlines, native nav patterns, slightly tighter heading letter-spacing.

## Minimalism principle

Be **more minimal** than the references that inspired this:

- fewer simultaneous modules per screen; one primary idea per view where possible;
- stronger hierarchy; less decorative UI; fewer competing cards;
- detail revealed on demand (progressive disclosure), not displayed by default.

Minimalism should communicate **"We know what matters,"** not **"There is nothing here."** The teacher insight experience especially must avoid becoming a generic gradebook: it uses the minimal system to give controlled emphasis to the most important class pattern, the batch-wide picture, who under/over-performed, and the next useful drill-down — restrained, but with a clear **aha** on first view.

## Working labels

- **Quiet academic intelligence**
- **Calm precision**
- **One design language, two emotional temperatures**

## Status

Directional intent only. For exact tokens, layouts, and screens, use **`ui/`** (`ui/tokens.css`, `ui/tokens-dark.css`, `ui/tokens-mobile.css`, `ui/screens-*.jsx`) — see `ui/README.md`. Keep this note aligned with `ui/` when the realized system changes.
