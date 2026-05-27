# Bujhchi — Agent Entry Point

You are working on **Bujhchi**, a teacher-led AI assessment platform for O/A-Level batches. Read this file first, then the docs it points to.

## Start here

1. `design/99999-build-order.md` — the 44-block build order. Source of truth for what to build next and at what ceremony level (🟢 Lean / 🟡 Standard / 🔴 Rigorous).
2. `design/901-lean-workflow.md` — what 🟢 Lean and 🟡 Standard require.
3. `design/999. Workflow.md` — what 🔴 Rigorous requires.
4. `design/902-founder-tool-workflow.md` — which tool does which job.
5. `docs/workflows/` — current and historical block mini-specs.
6. `docs/ai/compass/` — per-module ownership and patterns.
7. `docs/ai/consumer-registry.yaml` — blast-radius tracking for public surfaces.

Cursor-specific behaviour is enforced by `.cursor/rules/bujhchi-blocks.mdc` (always on) and file-scoped rules in `.cursor/rules/`.

## Current state

- **Committed blocks:** 01–06 (shared types, grading prototype, image-capture spike, prompt builder, eval dataset, eval runner + `grade()` adapter).
- **Latest commit:** `f773240 Add founder tool workflow guide`.
- **Block 07 complete (pending Docker validation):** Monorepo + Supabase local + typegen. Mini-spec at `docs/workflows/block-07-monorepo-supabase-typegen-mini-spec.md`. Mode: 🟢 Lean. `pnpm install` and `pnpm test:grading` pass; `pnpm migrate` / `pnpm db:types` require Docker + local Supabase.
- **Next:** Block 08 (migrations part 1 — identity + classroom + assignment), 🟡 Standard.
- **Launch targets:** July 23 2026 teacher beta · August 15 2026 student self-practice.

Update this section after each accepted block. Don't let it go stale.

## Repo shape

```
apps/web/         Next.js — UI + /api/v1 route handlers (scaffold)
apps/mobile/      Expo — teacher/student app (Block 03 spike done)
apps/worker/      background jobs (scaffold; needs runtime)
packages/types/   shared TS contracts — single source of truth for cross-package types
packages/contracts/  request/response schemas (Zod, planned)
packages/domain/  pure business rules (placeholder modules)
packages/db/      Supabase migrations + generated types (Block 07)
packages/integrations/  server-only adapters (planned)
packages/shared/  utils, request-id helpers
packages/ui/      shared components (planned)
packages/grading/ prompt, eval runner, grade() adapter — real code
supabase/         local config + migrations (Block 07)
docs/ai/          compasses + consumer registry
docs/workflows/   per-block mini-specs
design/           product, architecture, schema, RLS, workflows
reference/        old prototypes — IGNORED by AI context
```

## Tool roles

| Job | Tool |
|---|---|
| Mini-spec / contract | Claude Code (Opus) — `claude -p` |
| Implementation | **Cursor** (you, by default) |
| Adversarial review | OpenCode Kimi — `opencode run -m opencode-go/kimi-k2.6` |
| Hidden tests (🔴 only) | OpenCode GLM — `opencode run -m opencode-go/glm-5.1` |
| Bulk mechanical refactor | Codex (scarce, budgeted) |
| Final approval | The user (Monir) |

No tool plans, implements, reviews, and approves its own work. See `design/902-founder-tool-workflow.md`.

## Validation commands

- `pnpm install` — install workspace deps (pnpm, not npm).
- `pnpm test` — run all package tests.
- `pnpm test:grading` — run grading vitest (34 tests, must stay green).
- `pnpm typecheck` — repo-wide typecheck.
- `pnpm migrate` — apply Supabase migrations (needs Docker + local Supabase).
- `pnpm db:types` — regenerate `packages/db/src/types.ts` from local schema.

## Operating defaults

- One block per session. Don't widen scope to the next block.
- pnpm only. Don't reintroduce `package-lock.json`.
- snake_case JSON and SQL; kebab-case URLs; ISO 8601 UTC timestamps; money in integer paisa.
- Never edit `reference/` unless explicitly mining prototypes.
- Never commit unless explicitly asked.

## When in doubt

Ask. The cost of asking a clarifying question is far less than the cost of widening a 🔴 block's scope or producing a spec the user has to throw away.
