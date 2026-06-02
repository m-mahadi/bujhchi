# Bujhchi - Claude Code Entry Point

You are working in `D:\bujhchi`, a teacher-led AI assessment platform for O/A-Level batches.

Read `AGENTS.md` first. It is the shared agent entry point and remains the source of truth for current block state, tool roles, repo shape, and validation commands. This file only adapts those rules for Claude Code.

## Current Baseline

- Latest committed baseline: Blocks 01-25 complete (`19642df block 25 done`) plus follow-up upload lifecycle/docs hardening.
- Blocks 01-25 are committed.
- Block 21, "Teacher confirms questions (web)", is committed in `475ecb0`.
- Block 22, "Publish delivery + create submission slots", is committed in `e0ea504`.
- Block 23, "Student dashboard + question view (mobile)", is committed in `9865289`.
- Block 24, "Answer image capture (mobile)", is committed in `847a9a6`.
- Block 25, "Answer upload to storage (signed URLs)", is committed in `19642df` plus follow-up hardening.
- Block 26, "Submit + reopen + deadline auto-submit worker" (🟡 Standard), is next.
- Always run `git status --short` and `git log -1 --oneline` before planning or editing.
- Never overwrite, revert, or "clean up" dirty files unless Monir explicitly asks. Treat them as active work from Cursor, Codex, or Monir.

## Load Order

For any block-shaped work, read only the smallest useful set:

1. `AGENTS.md`
2. `docs/ai/block-status.md`
3. `design/99999-build-order.md`
4. `design/901-lean-workflow.md` for Lean or Standard blocks
5. `design/999. Workflow.md` for Rigorous blocks
6. `design/902-founder-tool-workflow.md`
7. The current block mini-spec in `docs/workflows/`, if it exists
8. `docs/ai/module-compass.md`
9. Relevant files in `docs/ai/compass/`
10. `docs/ai/consumer-registry.yaml` before changing public surfaces, shared contracts, RPCs, queues, storage paths, or exported functions

Do not read `reference/` unless Monir explicitly asks to mine prototypes or past papers.

## Claude's Role

Claude is useful here as a planner, spec critic, careful implementer for explicitly delegated work, and recovery assistant. It is not the final approver.

Default role by block mode:

| Mode | Default Claude role |
|---|---|
| Lean | Optional spec assistant or implementation helper only when Monir routes the work to Claude. |
| Standard | Optional spec assistant or implementation helper; one OpenCode Kimi review is still required before acceptance. |
| Rigorous | Opus writes contract/spec artifacts. Codex normally conducts and implements; if Codex is unavailable and Monir routes work to Claude, declare the process exception and preserve independent Kimi reviews. |

No one model should plan, implement, review, and approve the same block. If Claude writes the plan and also implements because Monir asks, get an independent review from Kimi or Cursor before claiming the work is acceptable.

## Block Discipline

- One block per session unless Monir explicitly says otherwise.
- Identify the block number and mode from `design/99999-build-order.md`.
- If a mini-spec lists allowed paths, stay inside them.
- Do not widen a Lean block into auth, RLS, payments, grading correctness, prompt security, migrations, or multi-service state. Stop and ask Monir whether to escalate.
- Do not publish assignments, create deliveries, charge credits, grade answers, expose mark schemes to students, or create submissions unless the active block explicitly requires it.
- Never commit unless Monir explicitly says `commit`.

## Implementation Rules

- Use PowerShell commands from `D:\bujhchi`.
- Use `pnpm`, never `npm install`.
- Use snake_case for SQL and JSON, kebab-case for URLs, ISO 8601 UTC timestamps, and integer paisa for money.
- Apps orchestrate; packages decide.
- Service-role Supabase clients and provider SDKs stay server-side. Never put secrets in UI code, tests, docs, or logs.
- Shared API schemas live in `packages/contracts`.
- Shared domain logic belongs in `packages/domain` when it is framework-independent.
- DB row types come from `packages/db/src/types.ts`; regenerate with `pnpm db:types` after schema changes.
- Prefer small, local edits. Do not refactor unrelated code while completing a block.

## Validation

Run the commands named by the mini-spec. If no mini-spec exists, use the narrowest relevant checks plus:

```powershell
pnpm typecheck
pnpm check:docs
git diff --check
```

For web API/UI work, usually also run:

```powershell
pnpm --filter apps-web test
```

For migrations, also run:

```powershell
pnpm exec supabase db reset --workdir .
pnpm db:types
pnpm --filter @bujhchi/db typecheck
pnpm rls:10
pnpm rls:11
pnpm check:docs
```

If Docker, local Supabase, device tests, paid keys, or provider credentials are unavailable, say exactly which validation was skipped and why.

## Docs And Registry

After an accepted block, update only the docs that changed behavior actually affects:

- `AGENTS.md` current state
- `docs/ai/block-status.md`
- touched module compasses under `docs/ai/compass/`
- `docs/ai/consumer-registry.yaml` for new or changed stable public surfaces
- `packages/db/README.md` when migrations are added

Do not document planned future behavior as if it exists.

## Safe Claude Prompt Pattern

When Monir asks you to work on a block, start by restating:

```text
Repo: D:\bujhchi
Block: <number and name>
Mode: <Lean | Standard | Rigorous>
I will first anchor in repo state, read the relevant docs, define scope, then edit only after the boundary is clear.
```

For read-only planning, do not edit files unless explicitly asked. For implementation, report:

- files changed
- validation commands run
- skipped checks and reasons
- external review used, if any
- docs/registry updates
- whether a commit was made

Monir is the final approver.
