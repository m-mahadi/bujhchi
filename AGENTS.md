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

- **Committed blocks:** 01–07 (shared types, first grading call, image-capture spike, grading prompt v1, eval dataset, eval runner + `grade()` adapter, monorepo + Supabase local + typegen).
- **Latest commit:** `9e661ff Rename workflow design docs to 901/902 numbering`.
- **Block 08 complete (not yet committed):** Migrations part 1 — identity + classroom + assignment. Migrations `001_identity.sql` – `003_assignments.sql`. Smoke test `packages/db/tests/smoke-08.mjs` passes.
- **Block 09 complete (not yet committed):** Migrations part 2 — submission + grading + payment + notify + queue. Migrations `004_submissions.sql` – `008_queue.sql`. All 35 smoke-test steps pass. See `docs/workflows/block-09-migrations-part-2-mini-spec.md`.
- **Next:** Block 10 (RLS harness + identity/classroom policies), 🔴 Rigorous. Design: `design/12-rls-design.md`.
- **Full block-by-block status:** `docs/ai/block-status.md` — read this before starting any new block.
- **Launch targets:** July 23 2026 teacher beta · August 15 2026 student self-practice.

Update this section after each accepted block. Don't let it go stale.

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

## Tool roles (by block mode)

The block's mode (🟢/🟡/🔴 from `design/99999-build-order.md`) decides who conducts the work. Tool allocation is defined in `design/902-founder-tool-workflow.md`.

| Mode | Conductor | Plan | Implement | Review | Approve |
|---|---|---|---|---|---|
| 🟢 Lean | Cursor | Cursor mini-spec | Cursor | Cursor self-review | Monir |
| 🟡 Standard | Cursor | Cursor mini-spec + error table | Cursor | Cursor self-review + 1 OpenCode Kimi pass | Monir |
| 🔴 Rigorous | **Codex** (Cursor = fallback) | Claude Opus contract pack | Codex blind (Cursor fallback) | OpenCode Kimi contract + safety; GLM hidden tests | Monir |

CLIs: Opus — `claude -p`; Kimi — `opencode run -m opencode-go/kimi-k2.6`; GLM — `opencode run -m opencode-go/glm-5.1`. Codex is reserved for 🔴 Rigorous (its conductor) and rare large mechanical refactors — keep it off 🟢/🟡 blocks.

No tool plans, implements, reviews, and approves its own work. For 🟢/🟡, the human self-review (and the Kimi pass on 🟡) is the independent check; for 🔴, the full ritual enforces role separation.

## Validation commands

Shell: **PowerShell** on Windows. Use `$env:VAR = ...` syntax, not `export VAR=...`.

- `pnpm install` — install workspace deps (pnpm, not npm).
- `pnpm test` — run all package tests.
- `pnpm test:grading` — run grading vitest (34 tests, must stay green).
- `pnpm typecheck` — repo-wide typecheck.
- `pnpm db:start` — start local Supabase (requires Docker Desktop running).
- `pnpm exec supabase db reset --workdir .` — wipe and re-apply all migrations from scratch.
- `pnpm migrate` — apply pending migrations against running local Supabase.
- `pnpm db:types` — regenerate `packages/db/src/types.ts` from current schema.
- `pnpm --filter @bujhchi/db typecheck` — typecheck the db package (catches broken generated types).
- Block 08 smoke test (PowerShell): `$env:SUPABASE_SERVICE_ROLE_KEY = (pnpm exec supabase status -o json | ConvertFrom-Json).SERVICE_ROLE_KEY; node packages/db/tests/smoke-08.mjs`
- Block 09 smoke test (PowerShell): `$env:SUPABASE_SERVICE_ROLE_KEY = (pnpm exec supabase status -o json | ConvertFrom-Json).SERVICE_ROLE_KEY; node packages/db/tests/smoke-09.mjs`

## Operating defaults

- One block per session. Don't widen scope to the next block.
- pnpm only. Don't reintroduce `package-lock.json`.
- snake_case JSON and SQL; kebab-case URLs; ISO 8601 UTC timestamps; money in integer paisa.
- Never edit `reference/` unless explicitly mining prototypes.
- Never commit unless explicitly asked.

## When in doubt

Ask. The cost of asking a clarifying question is far less than the cost of widening a 🔴 block's scope or producing a spec the user has to throw away.
