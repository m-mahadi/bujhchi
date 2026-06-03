# Block 37 — Prompt Registry + CI Eval Gate Contract

- **Block:** 37
- **Mode:** 🔴 Rigorous
- **Type:** logic
- **Depends on:** 06 (eval runner + `grade()`), 36 (real grader wiring + `prompt_version` recording)
- **Author (this pack):** Claude Opus 4.8 (contract/spec only — no implementation)
- **Conductor/implementer:** blinded subagent (must not see the hidden behavioral tests)
- **Approver:** Monir

## Purpose

Make production grading prompts **versioned, registry-resolved, and quality-gated**:

1. Prompts live as versioned files behind a registry. `getPrompt(version)` is the single source of truth mapping a `prompt_version` string → the exact prompt that produces it.
2. `grade()` resolves its prompt **from the registry** by version, so the `prompt_version` recorded on every `grade_results` row is the *actual* prompt used — not a hand-typed label that can drift.
3. `pnpm eval` re-grades the frozen 21-case eval set with a chosen prompt version and **scores** each case against a committed gold reference.
4. `pnpm eval:gate` is an **offline, deterministic** CI check (no live model, no secrets): it reads the committed eval report for the prompt version production references and **fails the build** if pass-rate `< 0.80`, the report is missing, or its `prompt_version` ≠ the active production prompt.

**Done when (build order):** a PR that downgrades the active prompt below an 80% pass rate is blocked by CI, and every `grade_results` row records the exact `prompt_version` used.

## Scope decision (load-bearing)

- **CI does NOT call live Vertex.** Grading needs a paid, non-deterministic multimodal call; CI must stay free and deterministic. Therefore the *gate* (`eval:gate`) is a pure check over a **committed** report, and the *measurement* (`eval`) is run by a human / secrets-enabled environment that regenerates and commits that report. This split is the contract, not a shortcut.
- **Gold standard = independent Claude (Opus) grading**, approved by Monir ("sonnet is right") as authoritative across all 21 cases, cross-checked against the accepted Gemini 3.1 Flash-Lite run (15/21 exact, 18/21 within tolerance). The gold is a frozen committed artifact; it never changes during an eval run. Rationale: the accepted run alone is the model agreeing with itself (overfit risk flagged by the Block 06 Kimi review); an independent stronger model de-circularizes it. The per-case `tolerance` override field is retained in the scorer (e.g. a future human-pinned exact case → `tolerance: 0`), even though no current case uses it.
- **No new migration.** `prompt_version` already exists on `grade_results_internal` (migration 004) and is written by `complete_grading_job` (migration 024). This block only ensures the recorded value is registry-true.
- **The real Vertex `grade()` call stays env-gated/unexercised in automated tests** (same as Block 36). Hidden behavioral tests use a deterministic fake provider/grader; the scorer and gate are tested over fixture reports/gold, never a live call.

## Drift and contradictions resolved

### C1: Build-order folder layout vs actual dataset shape
The build order (`design/99999-build-order.md:397–409`) imagined per-case folders (`case-001/expected.json`). The **actual** Block 05/06 dataset is centralized: flat scans in `dataset/student-answer-scans-2026-05-25/` + one `reports/block06-scan-contexts-2026-05-25.json` keyed by `case_id`. **Resolution:** match the real shape — a single committed gold file keyed by `case_id`. Do **not** reshuffle the dataset into per-case folders.

### C2: `expected.json` was never created
`block-05-case-selection-notes.md` and `build-frankenstein.py` both state the gold "still needs … `expected.json` files per case." They were never written; `block-status.md`'s "(scans + expected JSON)" claim is **stale**. **Resolution:** this block creates the gold (see Public Surface), and the stale block-status line is corrected in the docs sweep.

### C3: `prompt_version` label is decoupled from the actual prompt
Production records `GRADING_PROMPT_VERSION = "block-28-stage-1"` (`apps/worker/src/grading-worker/types.ts:13`), but the hardcoded `SYSTEM_PROMPT` in `prompt.ts` is the `block-06.v2-general-mechanics` content. The label lies. **Resolution:** the registry's active version id becomes the single source; the worker imports `ACTIVE_PROMPT_VERSION` from `@bujhchi/grading` instead of a free-typed literal. No committed test pins `"block-28-stage-1"`, so this realignment is in-scope and breaks nothing.

### C4: Gold is tied to a (prompt_version, model_id) pair
Marks depend on both the prompt and the model. **Resolution:** the gold file records `prompt_version` **and** `model_id` (`gemini-3.1-flash-lite`). The gate report must match both; comparing a report produced by a different model against this gold is a gate failure (version/model mismatch), not a silent pass.

## Public surface

### `packages/grading/src/prompts/` (new)

- `prompts/v1.ts` — exports the **current accepted prompt** as a `PromptDefinition`:
  ```ts
  export interface PromptDefinition {
    version: string;                 // e.g. "block-06.v2-general-mechanics"
    buildMessages(ctx: GradingContext): ProviderMessage[];
  }
  ```
  Move the existing `SYSTEM_PROMPT` + `OUTPUT_SCHEMA` + message assembly out of `prompt.ts` into this module. `version` = `"block-06.v2-general-mechanics"` (the gold-backed accepted prompt). Behavior of `buildMessages` must be byte-identical to today's `buildGradingPrompt` output for the same ctx (this is a move, not a rewrite).
- `prompts/index.ts` — the **registry**:
  - `getPrompt(version: string): PromptDefinition` — returns the definition; **throws** `Error("unknown prompt version: <v>")` on an unregistered version.
  - `ACTIVE_PROMPT_VERSION: string` — the version production grades with (= `v1.version`).
  - `listPromptVersions(): string[]` — all registered versions.
  - `PROMPT_REGISTRY: Record<string, PromptDefinition>` (or equivalent) — internal map.

### `packages/grading/src/prompt.ts` (modify)

- `buildGradingPrompt(ctx)` becomes a thin registry resolver: `return getPrompt(ctx.prompt_version).buildMessages(ctx)`.
- **Unknown version is a hard error** (propagates the registry throw). Rationale: production must never silently grade with an unregistered prompt — that is the integrity guarantee behind "records the exact prompt_version used."
- The two committed unit tests that pass ad-hoc labels (`tests/grade.test.ts` uses `"block-06-test"`; `tests/prompt.test.ts` uses `"grading-prompt-v1"` / `"block-04-test-version"`) must be updated to either register a test prompt or use `ACTIVE_PROMPT_VERSION`. **This is the only allowed edit to committed tests**, and it is explicitly in-scope.

### `packages/grading/src/index.ts` (modify)

Re-export `getPrompt`, `ACTIVE_PROMPT_VERSION`, `listPromptVersions`, and the `PromptDefinition` type.

### `packages/grading/evals/gold/block-06-gold-v1.json` (new — committed gold)

```jsonc
{
  "prompt_version": "block-06.v2-general-mechanics",
  "model_id": "gemini-3.1-flash-lite",
  "min_pass_rate": 0.80,
  "source": "independent Opus grading cross-checked vs accepted Flash-Lite run; scan-014 human-anchored; adjudicated by Monir",
  "cases": [
    {
      "case_id": "scan-001-bangla-q4a",
      "max_marks": 10,
      "expected_marks": <int>,
      "expected_outcome": "graded",
      "tolerance": <int|null>,        // null => use default formula; explicit int overrides (scan-014 => 0)
      "human_validated": false,
      "required_tags": []
    }
    // ...21 cases...
  ]
}
```
The exact `expected_marks` are filled from the adjudicated independent-grader result (separate step, gated on Monir).

### `packages/grading/evals/score.ts` (new — pure scorer)

- `scoreCase(result: GradeResult, gold: GoldCase): CaseScore` where a case **passes** iff:
  - `result.outcome_type === gold.expected_outcome`, **and**
  - `Math.abs(result.marks_awarded - gold.expected_marks) <= effectiveTolerance(gold)`.
- `effectiveTolerance(gold)` = `gold.tolerance` when a non-null integer is set; otherwise the default `Math.max(1, Math.round(0.10 * gold.max_marks))`.
- `scoreReport(results, gold): { total, passed, pass_rate, per_case: CaseScore[] }`. `pass_rate = passed / total` (define `0/0 = 0`).
- `required_tags` (when non-empty for a case): every listed tag must be present in `result.tags`, else the case fails. Empty array ⇒ tags not gated.
- Pure, synchronous, no I/O, no provider calls.

### `packages/grading/evals/gate.ts` (new — offline gate)

- `runGate({ goldPath, reportPath, activeVersion }): GateOutcome` — **no network, no model.**
  - Load gold + the committed eval report (both JSON on disk).
  - **FAIL** if the report file is missing/unparseable.
  - **FAIL** if `report.prompt_version !== activeVersion` (the active production prompt has no passing report) — message names both.
  - **FAIL** if `report.model_id !== gold.model_id` (model mismatch).
  - **FAIL** if any gold `case_id` is absent from the report, or the report covers cases absent from the gold (coverage mismatch).
  - Recompute pass-rate from the report's per-case results via the scorer (do **not** trust a pre-computed rate in the report — recompute, to prevent a tampered/forged rate from passing).
  - **FAIL** if recomputed `pass_rate < gold.min_pass_rate`.
  - **PASS** otherwise. Return `{ ok: boolean, pass_rate, failures: string[] }`.
- A thin CLI wrapper exits non-zero on `!ok` and prints failures, so CI surfaces it.

### `packages/grading/evals/run-scan-eval.ts` (modify — `pnpm eval`)

- Continue to grade the selected cases via the live Vertex provider, but now:
  - Resolve the prompt **from the registry** (the version under test; default `ACTIVE_PROMPT_VERSION`) — the runner must not hand-build a prompt outside the registry.
  - After grading, **score** every case against the gold via `score.ts` and write a **gate report** at `evals/gate/<prompt_version>.json` containing `{ prompt_version, model_id, generated_at, min_pass_rate, total, passed, pass_rate, results: [{ case_id, marks_awarded, max_marks, outcome_type, tags }] }`.
  - The runner still requires live creds; it is **not** run in CI.

### `packages/grading/package.json` (modify — scripts)

- `"eval": "tsx evals/run-scan-eval.ts --all"` (or the repo's existing TS runner invocation) — live, regenerates the gate report.
- `"eval:gate": "tsx evals/gate.ts"` — offline gate; the script resolves `ACTIVE_PROMPT_VERSION`, the gold path, and `evals/gate/<active>.json`.

### Root `package.json` + CI (modify)

- Add root passthroughs `"eval"` and `"eval:gate"` (filter to `@bujhchi/grading`).
- Wire `pnpm eval:gate` into the CI workflow (and it should be safe to run inside `pnpm check:docs`-style local validation). `eval:gate` must run with **no env/secrets**.

### `apps/worker/src/grading-worker/types.ts` (modify)

- Replace `export const GRADING_PROMPT_VERSION = "block-28-stage-1"` with `export const GRADING_PROMPT_VERSION = ACTIVE_PROMPT_VERSION` imported from `@bujhchi/grading`. `GRADING_MODEL_ID` is unchanged (still `"fake-grade"` by default; the real model id is supplied when real grading is enabled — out of scope here).

## Failure taxonomy (gate CLI)

| Condition | Exit | Message contains |
|---|---|---|
| Report file missing/unparseable | non-zero | `no eval report for <version>` |
| `report.prompt_version != active` | non-zero | `active prompt <active> has no matching report (<report.version>)` |
| `report.model_id != gold.model_id` | non-zero | `model mismatch` |
| Case coverage mismatch | non-zero | `case coverage mismatch` |
| `pass_rate < min_pass_rate` | non-zero | `pass rate <r> below threshold <t>` |
| All checks pass | 0 | `eval gate OK: <passed>/<total>` |

## Validation

```powershell
pnpm --filter @bujhchi/grading test        # registry + scorer + gate unit/behavioral tests
pnpm --filter @bujhchi/grading typecheck
pnpm --filter apps-worker typecheck         # worker still compiles after ACTIVE_PROMPT_VERSION import
pnpm eval:gate                              # offline gate passes on the committed gold + report
pnpm typecheck
pnpm check:docs
git diff --check
```

Skipped (state why at acceptance): `pnpm eval` (live Vertex — needs creds/cost; the committed gate report stands in). No DB migration, so no `db reset`/RLS run is required.

## Test plan → "Done when" mapping

| Done-when clause | Hidden behavioral test |
|---|---|
| Prompts versioned + registry-resolved | `getPrompt(known)` returns def; `getPrompt(unknown)` throws; `listPromptVersions` includes active. |
| `grade()` reads from registry | `buildGradingPrompt(ctx)` with `ctx.prompt_version = ACTIVE` equals the pre-refactor message shape (golden snapshot of system text + schema + image parts); unknown version throws. |
| Records exact prompt_version | worker `GRADING_PROMPT_VERSION === ACTIVE_PROMPT_VERSION`; a graded result carries that version. |
| Scorer correctness | within-tolerance pass; off-by-(tol+1) fail; outcome mismatch fail; required_tags missing fail; default-tolerance formula; explicit `tolerance: 0` override requires exact match. |
| Gate blocks a downgrade | report with pass_rate `< 0.80` ⇒ gate FAIL non-zero; ≥0.80 ⇒ PASS. |
| Gate blocks version/model/coverage drift | mismatched `prompt_version`, mismatched `model_id`, missing case ⇒ FAIL. |
| Gate recomputes (anti-forgery) | a report whose stored `pass_rate` is forged high but whose per-case results are actually failing ⇒ FAIL. |

## Stop conditions

- Any need to touch a migration, RLS, payments, grading RPCs, or the real provider/Vertex call.
- Any change to the **content** of the accepted prompt (this block *moves* it into `v1.ts`, it does not tune it — tuning a prompt is a future, gated change).
- Editing committed tests beyond `grade.test.ts` / `prompt.test.ts` version-label updates.
- Gold `expected_marks` values not yet adjudicated by Monir.
- Diff sprawl beyond allowed paths.

## Allowed paths

- `packages/grading/src/prompts/**` (new)
- `packages/grading/src/prompt.ts`, `packages/grading/src/index.ts` (modify)
- `packages/grading/evals/score.ts`, `packages/grading/evals/gate.ts` (new)
- `packages/grading/evals/gold/**` (new — gold filled from adjudicated grading)
- `packages/grading/evals/run-scan-eval.ts` (modify)
- `packages/grading/evals/gate/**` (new — generated gate report; the committed one for the active version)
- `packages/grading/tests/**` (new tests; only `grade.test.ts`/`prompt.test.ts` may be edited among existing)
- `packages/grading/package.json`, root `package.json`, CI workflow file (scripts/gate wiring)
- `apps/worker/src/grading-worker/types.ts` (the `ACTIVE_PROMPT_VERSION` import)

## Role separation (Rigorous + blinded tests)

- Opus authored this contract only; it must not implement, review, and approve the same block.
- Hidden behavioral tests are authored by the conductor and held **outside** the repo tree; the implementer is given only this contract + allowed paths and never sees the tests. Pass/fail is relayed scrubbed.
- An independent adversarial review (adversarial-reviewer skill; Kimi owed but non-viable in-env) runs before acceptance. Terminal/CI is the pass/fail authority. Monir approves, including the gold `expected_marks`.
