# Start Here

Use `D:\bujhchi` as the repo root.

## For Agents Entering A New Session

Read these files first:

1. `AGENTS.md` - shared agent entry point, current block status, tool roles, repo shape, and validation commands.
2. `CLAUDE.md` - Claude Code-specific operating rules. Claude should auto-load this file, but read it explicitly if needed.
3. `docs/ai/block-status.md` - full 44-block status table and schema reference.
4. `design/99999-build-order.md` - block-by-block source of truth and API/database conventions.
5. `design/901-lean-workflow.md` - Lean and Standard process.
6. `design/999. Workflow.md` - Rigorous process.
7. `design/902-founder-tool-workflow.md` - tool allocation and budget policy.
8. `docs/ai/module-compass.md` - short repo map.
9. `docs/ai/compass/<module>.md` - per-module compass for whichever module you are about to touch.
10. `docs/ai/consumer-registry.yaml` - stable public surfaces and their consumers.
11. `docs/workflows/block-XX-*-mini-spec.md` - the spec for the block you are working on, if it exists.

Do not read `reference/` unless Monir explicitly asks to mine prototypes or past papers.

## Current State

- Blocks 01-25 are committed; Block 26 is validated locally and awaiting commit.
- Last committed baseline when this page was refreshed: Block 25 complete (`19642df block 25 done`) plus follow-up upload lifecycle/docs hardening.
- Block 21, `Teacher confirms questions (web)`, is committed in `475ecb0`.
- Block 22, `Publish delivery + create submission slots`, is committed in `e0ea504`.
- Block 23, `Student dashboard + question view (mobile)`, is committed in `9865289`.
- Block 24, `Answer image capture (mobile)`, is committed in `847a9a6`.
- Block 25, `Answer upload to storage (signed URLs)`, is committed in `19642df` plus follow-up hardening.
- Block 26, `Submit + reopen + deadline auto-submit worker` (🟡→🔴), adds submission submit/reopen, deadline auto-close, upload deadline locking, and the finalize grace window.
- Block 27, `Processing worker (with adapters)` (🔴 Rigorous), is next.
- Migrations run through `022_submission_lifecycle.sql` in the current worktree; committed migrations run through `021_answer_upload.sql`.

## Repo Shape

```txt
apps/
  web/             Next.js - UI and /api/v1 route handlers
  mobile/          Expo - teacher and student app
  worker/          background jobs and run-once workers
packages/
  types/           shared TS contracts that are not API request/response schemas
  contracts/       request/response schemas and API contracts
  domain/          pure business rules and domain orchestrators
  db/              Supabase migrations, generated types, smoke/RLS/seed tests
  integrations/    server-only provider and processing adapters
  shared/          small shared utilities
  ui/              shared UI components when reuse is real
  grading/         grading adapter, evals, fakes, contract tests
supabase/          local Supabase config and migrations
docs/ai/           compasses and consumer registry
docs/workflows/    per-block mini-specs and review artifacts
design/            product, architecture, schema, RLS, workflows
reference/         prototypes and past papers - ignored unless requested
artifacts/         generated validation artifacts - ignored
```

## Coding Rules

- One block per session; do not widen into the next block.
- Use `pnpm`, never `npm install`.
- Use PowerShell from `D:\bujhchi`.
- Use snake_case in SQL and JSON; kebab-case in URLs.
- Use ISO 8601 UTC timestamps and integer paisa for money.
- Apps orchestrate. Packages decide.
- Provider SDKs and service-role clients stay out of UI and pure domain code.
- Shared API schemas live in `packages/contracts`.
- DB row types live in `packages/db`.
- Do not edit `reference/` unless the user explicitly says to mine the prototype.
- Do not commit unless Monir explicitly asks.

## Block Workflow

- Lean blocks: Cursor normally owns mini-spec, implementation, and self-review.
- Standard blocks: Cursor normally owns the work and runs one OpenCode Kimi adversarial pass.
- Rigorous blocks: Codex normally conducts the full ritual; Claude Opus writes contracts; Kimi reviews; Cursor is fallback.
- If Monir routes work to Claude because another tool is out of budget, keep role separation: Claude can help, but it must not be the only planner, implementer, reviewer, and approver.

## Validation

Run the commands listed in the block mini-spec. Common checks:

```powershell
pnpm typecheck
pnpm check:docs
git diff --check
```

For web/API work:

```powershell
pnpm --filter apps-web test
```

For schema/RLS work:

```powershell
pnpm exec supabase db reset --workdir .
pnpm db:types
pnpm --filter @bujhchi/db typecheck
pnpm rls:10
pnpm rls:11
pnpm check:docs
```

If Docker, local Supabase, a device, paid credentials, or provider keys are unavailable, say what was skipped and why.

## Older Planning Material

`docs/implementation/` contains earlier planning that predates the block-based workflow. Read it for historical context only. The current source of truth is `AGENTS.md`, `CLAUDE.md`, `docs/ai/block-status.md`, and `design/99999-build-order.md`.
