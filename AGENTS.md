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

Cursor-specific behaviour is enforced by `.cursor/rules/bujhchi-blocks.mdc` (always on). **For Blocks 14–18:** mandatory Opus plan → Kimi plan review → implement → review → validate — see the handoff override at the top of that rule and `docs/workflows/cursor-handoff-blocks-14-18.md`. Do not skip the CLIs.

## Current state

- **Committed blocks:** 01–16 (through web/mobile login, teacher batch create, and join-code rotation).
- **Block 17:** Student join + teacher accept/reject + enrollment events — complete locally, uncommitted. `POST /api/v1/enrollments/join`, `:id/accept`, `:id/reject`; migration `016_enrollment_join_respond_rpc.sql`; `apps/web/tests/enrollments.test.ts` (11) + full web suite (46). Opus-planned; Kimi review attempts through `opencode` timed out during final Codex audit.
- **Block 18:** Enrollment backfill worker — complete locally, uncommitted. Migration `017_enrollment_backfill_rpc.sql`; `apps/worker` run-once backfill (`pnpm --filter apps-worker backfill:once`); `apps/worker/tests/enrollment-backfill.test.ts` (9). Opus-planned; Kimi review attempts through `opencode` timed out, but Docker-backed reset, worker tests, RLS regressions, typegen, and run-once validation are green locally.
- **Block 19:** Assignment create + PDF upload — complete locally, uncommitted. `POST /api/v1/assignments`, `POST /api/v1/assignments/:id/upload-material`; migration `018_assignment_create_material.sql`; private buckets `assignment-question-papers` / `assignment-mark-schemes`; `apps/web/tests/assignments.test.ts` (8) + full web suite (54). Opus-planned; Kimi plan review via `opencode` timed out with no output; implementation validated locally (db reset, typegen, web tests, `rls:11`, `typecheck`, `check:docs`).
- **Next:** Block 20 (Question extraction from PDF), 🔴 Rigorous.
- **Launch targets:** July 23 2026 teacher beta · August 15 2026 student self-practice.

Update this section after each accepted block. Don't let it go stale.

## Cursor handoff

`docs/workflows/cursor-handoff-blocks-14-18.md` covers Blocks 17-18. Blocks 14–16 are complete and committed in the current block batch; do not rerun them.

## Repo shape

```
apps/web/         Next.js — UI + /api/v1 route handlers (scaffold)
apps/mobile/      Expo — teacher/student app (Block 03 spike done)
apps/worker/      background jobs — Block 18 enrollment backfill run-once worker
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
- Block 10 RLS test (PowerShell): `$status = pnpm exec supabase status -o json | ConvertFrom-Json; $env:SUPABASE_SERVICE_ROLE_KEY = $status.SERVICE_ROLE_KEY; $env:SUPABASE_ANON_KEY = $status.ANON_KEY; node packages/db/tests/rls.mjs`
- Block 11 RLS test (PowerShell): `$status = pnpm exec supabase status -o json | ConvertFrom-Json; $env:SUPABASE_SERVICE_ROLE_KEY = $status.SERVICE_ROLE_KEY; $env:SUPABASE_ANON_KEY = $status.ANON_KEY; node packages/db/tests/rls-11.mjs`
- Block 12 seed smoke (PowerShell): `$status = pnpm exec supabase status -o json | ConvertFrom-Json; $env:SUPABASE_SERVICE_ROLE_KEY = $status.SERVICE_ROLE_KEY; $env:SUPABASE_ANON_KEY = $status.ANON_KEY; pnpm smoke:12`
- Block 13 signup API tests (PowerShell): `$status = pnpm exec supabase status -o json | ConvertFrom-Json; $env:SUPABASE_SERVICE_ROLE_KEY = $status.SERVICE_ROLE_KEY; $env:SUPABASE_ANON_KEY = $status.ANON_KEY; $env:NEXT_PUBLIC_SUPABASE_URL = $status.API_URL; $env:NEXT_PUBLIC_SUPABASE_ANON_KEY = $status.ANON_KEY; pnpm --filter apps-web test`
- Block 14 web auth (PowerShell): same env as Block 13 signup tests; `pnpm --filter apps-web test` includes `apps/web/tests/auth-login.test.ts`. Optional browser check: `pnpm --filter apps-web dev` then open `http://localhost:3000/login`.
- Block 16 batch APIs (PowerShell): same env as Block 13; `pnpm exec supabase db reset --workdir .`; `pnpm rls:10`; `pnpm --filter apps-web test` includes `apps/web/tests/batches.test.ts`.
- Block 18 enrollment backfill (PowerShell): `$status = pnpm exec supabase status -o json | ConvertFrom-Json`; set `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_URL`; `pnpm exec supabase db reset --workdir .`; `pnpm db:types`; `pnpm --filter apps-worker test`; optional `pnpm --filter apps-worker backfill:once`.
- Block 19 assignment APIs (PowerShell): same env as Block 13; `pnpm exec supabase db reset --workdir .`; `pnpm db:types`; `pnpm rls:11`; `pnpm --filter apps-web test` includes `apps/web/tests/assignments.test.ts`.
- Block 17 enrollment APIs (PowerShell): same env as Block 13; `pnpm exec supabase db reset --workdir .`; `pnpm db:types`; `pnpm rls:10`; `pnpm --filter apps-web test` includes `apps/web/tests/enrollments.test.ts`.
- `pnpm db:seed` — creates one teacher with active included credits, one batch, one delivery with a grading snapshot, and three enrolled students with submissions.

## Operating defaults

- One block per session. Don't widen scope to the next block.
- pnpm only. Don't reintroduce `package-lock.json`.
- snake_case JSON and SQL; kebab-case URLs; ISO 8601 UTC timestamps; money in integer paisa.
- Never edit `reference/` unless explicitly mining prototypes.
- Never commit unless explicitly asked.

## When in doubt

Ask. The cost of asking a clarifying question is far less than the cost of widening a 🔴 block's scope or producing a spec the user has to throw away.
