---
name: bujhchi-block-workflow
description: Use when working on D:\bujhchi block-shaped work so Claude follows the same conductor workflow Codex uses: repo anchoring, mode-aware role separation, compact delegation prompts, validation, docs updates, and drift-prevention checks.
---

# Bujhchi Block Workflow For Claude

## Purpose

Use this skill for all `D:\bujhchi` block work, mini-specs, reviews, implementation handoffs, documentation updates, and drift checks.

Claude is not the final approver. Claude may plan, critique, or implement only in the role Monir or the conductor assigns. Do not let one tool plan, implement, review, and approve the same block.

## Start Every Block

1. Run `git pull origin main` if Monir asked to start from latest main.
2. Run `git status --short --branch`.
3. Run `git log -1 --oneline`.
4. Note dirty files. Never revert them unless Monir explicitly asks.
5. Identify block number and mode from `design/99999-build-order.md`.
6. Read the current row in `docs/ai/block-status.md`.

## Load Order

Read only the smallest useful context:

1. `AGENTS.md`
2. `docs/ai/block-status.md`
3. `design/99999-build-order.md`
4. `design/901-lean-workflow.md` for Lean or Standard blocks
5. `design/999. Workflow.md` for Rigorous blocks
6. `design/902-founder-tool-workflow.md`
7. current `docs/workflows/block-XX-*.md`, if present
8. `docs/ai/module-compass.md`
9. relevant `docs/ai/compass/<module>.md` files
10. `docs/ai/consumer-registry.yaml` before changing exported functions, DB functions, RPCs, queues, shared types, endpoints, or storage paths
11. `ui/` for any `ui` / `logic+ui` block — the realized design system; read the matching `ui/screens-*.jsx` and build against `ui/tokens.css` (the visual source of truth; `design/08-visual-direction-notes.md` is only the intent). See `ui/README.md`.

Do not read `reference/` unless Monir explicitly asks to mine prototypes.

## Define Boundary Before Editing

Capture:

- task
- allowed paths
- non-goals
- validation commands
- stop conditions
- public surfaces changed
- docs expected after acceptance

If the Interface Contract lists `codex_scope` or allowed paths, implementation must stay there. A need to touch a file outside scope is a stop condition.

## Mode Rules

### Lean

Cursor normally conducts. Claude may help only if Monir routes work to Claude. Use a short mini-spec, implement narrowly, self-review, run the real command, and report.

### Standard

Cursor normally conducts. Claude may assist if routed. OpenCode Kimi review is mandatory before acceptance. Do not use Codex as the default Standard implementer unless Monir explicitly upgrades or the work is a large mechanical exception.

### Rigorous

Codex conducts. Claude Opus writes contract/spec artifacts only unless Monir explicitly delegates implementation.

The Rigorous sequence:

1. Claude Opus: contract/spec pack.
2. Kimi: spec audit before implementation.
3. GLM: hidden behavioral tests when the full hidden-test path is used.
4. Kimi: hidden test audit when hidden tests are used.
5. Codex or assigned implementer: implement blind from locked contract and compasses.
6. Kimi: Contract Review.
7. Kimi: Safety Review, only after Contract Review has no critical findings.
8. Terminal/CI: validation authority.
9. Docs/registry/compass update from final accepted diff.
10. Monir: final approval.

## Delegation Rules

- Keep prompts compact and source-grounded.
- Include exact task, mode, allowed paths, non-goals, validation commands, and files to read first.
- Pass artifacts and normalized findings, not another model's private reasoning.
- Do not pass hidden tests to the implementer.
- Do not ask a reviewer to approve its own implementation.

Common commands:

```powershell
claude -p --model opus "<planning prompt>"
opencode run -m opencode-go/kimi-k2.6 "<review prompt>"
opencode run -m opencode-go/glm-5.1 "<hidden-test prompt>"
```

## Drift Prevention

Before documenting or changing a surface, grep for it in source:

- tables
- DB functions and RPCs
- queue names
- exported functions/types
- endpoints
- package READMEs
- consumer-registry entries

After accepted behavior changes:

- update `AGENTS.md`
- update `docs/ai/block-status.md`
- update touched module compass files and `last_verified`
- update `docs/ai/consumer-registry.yaml` for public surfaces
- update `packages/db/README.md` for migrations/RPCs
- update changed package READMEs when stale
- create/update `docs/release-readiness/block-XX.md` for high-risk blocks
- run `pnpm check:docs`

Do not document future planned behavior as implemented behavior.

## Stop Conditions

Stop and escalate when:

- scope or allowed paths are insufficient
- a forbidden dependency is required
- contract artifacts contradict each other
- the implementation would touch auth, RLS, payments, migrations, or grading trust boundaries unexpectedly
- hidden tests or exact hidden assertions would leak to the implementer
- a stable surface has critical consumers and the contract does not declare blast radius
- a compass rule contradicts the mini-spec
- a table named in design docs is absent from migrations
- the diff sprawls beyond the contract

## Report Format

Finish block work with:

- mode used
- CLI(s) used and why
- files changed
- validation commands and pass/fail
- docs updated or intentionally skipped
- open risks or blockers
- whether Claude planned, implemented, reviewed, or only assisted
