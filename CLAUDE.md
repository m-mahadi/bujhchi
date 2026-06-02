# Bujhchi - Claude Code Entry Point

You are working in `D:\bujhchi`, a teacher-led AI assessment platform for O/A-Level batches.

Read `AGENTS.md` first. It is the shared agent entry point and remains the source of truth for current block state, tool roles, repo shape, and validation commands. This file adapts those rules for Claude Code.

For block-shaped work, also use the project-local Claude skill:

- `.claude/skills/bujhchi-block-workflow/SKILL.md`

If Claude Code does not auto-load project skills, read that file manually before planning or editing.

## Current Baseline

- **This file does not restate which block is current** — that drifts and goes stale. The canonical source is `docs/ai/block-status.md` (which blocks are committed ✅ / validated-uncommitted 🏁 / next ➡️); the detailed per-block log with commit hashes is `AGENTS.md` → "Current state". Read both at session start.
- Always run `git pull origin main`, `git status --short --branch`, and `git log -1 --oneline` before planning or editing when Monir asks to start a block — that is the ground truth, not any prose in a doc.
- Never overwrite, revert, or clean up dirty files unless Monir explicitly asks. Treat them as active work from Cursor, Codex, Claude, or Monir.

## Load Order

For any block-shaped work, read the smallest useful set in this order:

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
11. For a `ui` (or `logic+ui`) block: `ui/` — read the matching screen mockup (`ui/screens-*.jsx`) and build against `ui/tokens.css`. `ui/README.md` maps the folder. This is the visual source of truth; `design/08-visual-direction-notes.md` is only the directional intent.

Do not read `reference/` unless Monir explicitly asks to mine prototypes or past papers.

## Claude's Role

Claude is useful here as a planner, spec critic, carefully delegated implementer, and recovery assistant. It is not the final approver.

Default role by block mode:

| Mode | Default Claude role |
|---|---|
| Lean | Optional spec assistant or implementation helper only when Monir routes the work to Claude. Cursor normally conducts. |
| Standard | Optional spec assistant or implementation helper; OpenCode Kimi review is still required before acceptance. Cursor normally conducts. |
| Rigorous | Claude Opus writes contract/spec artifacts. Codex normally conducts and implements. If Codex is unavailable and Monir routes implementation to Claude, declare the process exception and preserve independent Kimi reviews. |

No one model should plan, implement, review, and approve the same block. If Claude writes the plan and also implements because Monir asks, get an independent review from Kimi or Cursor before claiming the work is acceptable.

## Rigorous Block Ritual

For Rigorous blocks, preserve role separation:

1. Anchor repo state and dirty files.
2. Define boundary: task, allowed paths, non-goals, validation commands, and stop conditions.
3. Claude Opus writes the contract/spec pack only. No implementation code.
4. OpenCode Kimi audits the spec before code starts.
5. GLM writes hidden behavioral tests if Monir/Codex runs the full hidden-test path.
6. Kimi audits hidden tests if hidden tests are used.
7. Implement only from the locked contract and relevant compass docs.
8. Kimi does Contract Review first.
9. If Contract Review is clean, Kimi does Safety Review separately.
10. Terminal/local CI is the only authority on pass/fail.
11. Update docs and drift guards from the accepted diff.
12. Monir approves.

Never let Claude approve a block whose contract, implementation, or review it authored.

## Delegation Rules

- Opus: contract/spec pack, boundary shaping, ambiguity resolution.
- Kimi: adversarial spec audit, implementation contract review, safety review.
- GLM: hidden behavioral test authoring when the full Rigorous workflow is used.
- Codex: conductor and blind implementer for Rigorous blocks.
- Cursor: Lean/Standard conductor, Rigorous fallback, IDE/navigation/small fix loops.
- Terminal/CI: validation authority.
- Monir: final approval.

Use PowerShell from `D:\bujhchi`. Prefer direct CLI calls when helper scripts are absent:

```powershell
claude -p --model opus "<planning prompt>"
opencode run -m opencode-go/kimi-k2.6 "<review prompt>"
opencode run -m opencode-go/glm-5.1 "<hidden-test prompt>"
```

Keep delegated prompts compact and source-grounded. Pass artifact files and findings, not another model's private reasoning.

## Block Discipline

- One block per session unless Monir explicitly says otherwise.
- Identify the block number and mode from `design/99999-build-order.md`.
- If a mini-spec or Interface Contract lists allowed paths, stay inside them.
- Stop on scope violations, forbidden dependencies, contract ambiguity, hidden-test leaks, unexpected auth/payment/RLS/grading/migration touches, or unexplained diff sprawl.
- Do not publish assignments, create deliveries, charge credits, grade answers, expose mark schemes to students, or create submissions unless the active block explicitly requires it.
- Never edit `reference/` unless Monir explicitly asks.

## Implementation Rules

- Use `pnpm`, never `npm install`.
- Use snake_case for SQL and JSON, kebab-case for URLs, ISO 8601 UTC timestamps, and integer paisa for money.
- Apps orchestrate; packages decide.
- Shared API schemas live in `packages/contracts`.
- Shared cross-package types live in `packages/types`.
- DB row types come from `packages/db/src/types.ts`; regenerate with `pnpm db:types` after schema changes.
- Service-role Supabase clients and provider SDKs stay server-side. Never put secrets in UI code, tests, docs, or logs.
- Prefer small, local edits. Do not refactor unrelated code while completing a block.

## Validation

Run the commands named by the mini-spec or contract. If no mini-spec exists, use the narrowest relevant checks plus:

```powershell
pnpm typecheck
pnpm check:docs
git diff --check
```

For worker changes, usually also run:

```powershell
pnpm --filter apps-worker test
pnpm --filter apps-worker typecheck
```

For migrations or RPC changes, also run:

```powershell
pnpm exec supabase db reset --workdir .
pnpm db:types
pnpm --filter @bujhchi/db typecheck
pnpm rls:10
pnpm rls:11
pnpm check:docs
```

If Docker, local Supabase, device tests, paid keys, or provider credentials are unavailable, say exactly which validation was skipped and why.

## Docs, Registry, And Drift

After an accepted block, update only docs affected by behavior actually implemented:

- `AGENTS.md` current state
- `docs/ai/block-status.md`
- touched module compasses under `docs/ai/compass/`
- `docs/ai/consumer-registry.yaml` for new or changed stable public surfaces
- `packages/db/README.md` when migrations are added
- package README files for changed packages when they would otherwise go stale
- release-readiness docs for high-risk blocks

Before claiming docs are correct, grep for the table, function, RPC, queue, exported type, or endpoint you are documenting. Run `pnpm check:docs` before acceptance.

Do not document planned future behavior as if it exists.

## Safe Claude Prompt Pattern

When Monir asks you to work on a block, start by restating:

```text
Repo: D:\bujhchi
Block: <number and name>
Mode: <Lean | Standard | Rigorous>
I will first anchor in repo state, read the relevant docs, define scope, then edit only after the boundary is clear.
```

For implementation, report:

- files changed
- validation commands run
- skipped checks and reasons
- external review used
- docs/registry updates
- whether a commit was made

## Commit Discipline

Never commit unless Monir explicitly asks. If Monir asks for a prep or block commit, stage only related files and use a concise block-shaped commit message.

Monir is the final approver.
