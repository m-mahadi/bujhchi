# grading

owner: Monir
lifecycle: fake_complete
blast_radius_unit: grading correctness, teacher-visible feedback, and AI cost
last_verified: 2026-06-03 @ block-37

## purpose

Owns grading-specific rules, prompt governance, result semantics, AI cost observability, and the runtime grading adapter. The runtime package (`packages/grading`) is the most complete module in the repo; the domain module is still a placeholder.

## schema_tables

Grade results — `supabase/migrations/004_submissions.sql`:

| Table | Purpose |
|-------|---------|
| `grade_results` | Student/teacher-visible grading output. `awarded_marks`, `max_marks`, `student_feedback`, `teacher_feedback`, `tags` (JSONB), `subpart_breakdown` (JSONB), `results_released_at` (immutable once set). |
| `grade_results_internal` | 1:1 with `grade_results` (PK = FK, ON DELETE CASCADE). Holds `raw_model_output` (jsonb), `confidence_score` (numeric 4,3), `prompt_version`, `model_id`. Service-role only. |

Grading infrastructure — `supabase/migrations/005_processing.sql`:

| Table | Purpose |
|-------|---------|
| `ai_provider_calls` | Append-only observability log. One row per AI API call. Linked to `grade_results.ai_provider_call_id`. Tracks tokens, cost, latency, status, feature (`assignment_grading`, `paper_structure_extraction`, etc). |
| `delivery_grading_snapshot` | 1:1 with `assignment_deliveries`. Mark scheme text per question in `per_question jsonb`. `schema_version int NOT NULL`. Worker/service only. |

## public_surface

Runtime package:
- `packages/grading/src/index.ts` — `grade(ctx: GradingContext): Promise<GradeResult>` — the real AI grading adapter (Blocks 02–06). Injected as a `Grader` into `GradingWorker` (Block 28). Real grading is gated behind per-teacher feature flag (Block 36).
- `packages/grading/src/fake.ts` — `fakeGrade(ctx: GradingContext): Promise<GradeResult>` — deterministic Stage 1 fake. No provider calls, no DB access, no mutation of context or buffers.
- `packages/grading/src/fake-credit.ts` — `alwaysOkCreditChecker()` — deterministic Stage 1 credit checker fake.
- `packages/grading/src/prompt.ts` — `buildGradingPrompt(ctx: GradingContext): ProviderMessage[]`
- `packages/grading/src/grade.ts`, `parse.ts`, `provider.ts` — internal; import only from `index.ts`
- **Block 36 — real-grader gating + cost instrumentation** (`packages/grading/src/{instrument,grading-path}.ts`):
  - `instrumentGrader(grader, ctx: ProviderCallContext, deps)` — wraps a `Grader`; derives token usage/latency/cost from `result.raw_model_output.usage_metadata`, records **one** `ai_provider_calls` row per call via the injected `recordProviderCall` seam (pure layer has no DB), fires `onCostAlert` when `estimated_cost_micros > 2× COST_BASELINE_MICROS_PER_ANSWER` (3000 USD micros), and returns the grade **unchanged**. Success-path recording/alert is **best-effort** (never re-grades/double-bills on a metrics hiccup); a grader throw records a `failed` row then rethrows. `fakeGrade` (no `usage_metadata`) yields no cost row.
  - `estimateGradeCostMicros(usage)` (monotonic, exactly 0 at 0 tokens), `extractGradeUsage(result, ctx)`, `decideGradingPath({killSwitch, realEnabled})` → `killed|real|fake`. Types `GradeUsage`, `ProviderCallContext`, `AiProviderCallInput`, `CostAlert`.
  - Worker side (`apps/worker/src/grading-worker/`): `isRealGradingEnabledFor(client, teacherId)` (env `USE_REAL_GRADING` OR `teacher_feature_flags.real_grading`), `isGradingKillSwitchOn()` (`AI_GRADING_KILL_SWITCH`), `recordProviderCall(client)` (inserts the row; maps spec `status:'failed'` → table `'provider_error'`). Selection is per-job via **additive optional** `GradingWorkerDeps`; the committed Block 28 fake path is unchanged when they're absent. Kill switch → `PROVIDER_KILLED` forced dead-letter.
- **Block 37 — prompt registry + CI eval gate** (`packages/grading/src/prompts/`, `packages/grading/evals/{score,gate}.ts`):
  - **Registry** (`src/prompts/index.ts`): `getPrompt(version): PromptDefinition` (throws on an unregistered version — `Object.hasOwn` guards inherited keys), `ACTIVE_PROMPT_VERSION` (= `"block-06.v2-general-mechanics"`, the version production grades with), `listPromptVersions()`. `PromptDefinition` = `{ version, fingerprint, buildMessages(ctx) }`; `fingerprint` is a sha256 of the prompt's static content (system text + schema + instruction). `src/prompts/v1.ts` holds the accepted prompt (moved verbatim from `prompt.ts`). `buildGradingPrompt(ctx)` now resolves through `getPrompt(ctx.prompt_version)`, so the `prompt_version` recorded on `grade_results_internal` is registry-true. The worker's `GRADING_PROMPT_VERSION` is `ACTIVE_PROMPT_VERSION` (no more free-typed label).
  - **Scorer** (`evals/score.ts`, pure): `scoreCase(result, goldCase)` passes iff outcome matches, marks are within `effectiveTolerance` (= `goldCase.tolerance` when set, else `max(1, round(0.10·max_marks))`), and all `required_tags` are present; `scoreReport(reportResults, gold)` matches by `case_id` and **counts a missing gold case as failed** (sound pass-rate standalone).
  - **Gate** (`evals/gate.ts`, offline/no-secrets): `runGate({goldPath, reportPath, activeVersion, activeFingerprint})` fails on missing gold/report, `prompt_version`/`model_id`/`prompt_fingerprint`/coverage mismatch, **duplicate case_id**, or recomputed `pass_rate < min_pass_rate` (always recomputes — a forged stored rate cannot pass). `pnpm eval:gate` (offline CI step) checks the committed `evals/gate/<active>.json` against `evals/gold/block-06-gold-v1.json`; `pnpm eval` (live Vertex, not in CI) regenerates the report. Gold = independent Opus grading of the 21 Block-05 scans (Monir-approved); accepted Flash-Lite prompt scores 18/21 = 0.857.

Domain module:
- `packages/domain/src/grading/index.ts` — `generateClassDiagnosis(input): ClassDiagnosis` (Block 30) — pure, deterministic, rule-based class-diagnosis generator (no AI, no IO). Consumed by the Block 30 notification worker.

Paper extraction contract:
- `packages/domain/src/assignments/index.ts` — `extractMaterials()` defines Block 20's AI-adjacent paper-structure extraction contract. It uses injected extractor ports and `MaterialExtractionAiCall` audit metadata with `feature: "paper_structure_extraction"`; no runtime provider adapter is implemented here.

## allowed_dependencies

- `@bujhchi/types`
- `@bujhchi/shared`

## forbidden_dependencies

- `@bujhchi/db` from pure domain code
- `@bujhchi/integrations` from pure domain code
- app UI code

## key_files

- `packages/grading/src/index.ts` — `grade()` adapter (real AI)
- `packages/grading/src/fake.ts`
- `packages/grading/src/fake-credit.ts`
- `packages/grading/tests/contracts/`
- `packages/grading/src/prompt.ts` — `buildGradingPrompt()`
- `packages/grading/evals/run-scan-eval.ts` — eval runner (`pnpm eval`)
- `packages/grading/evals/reports/` — historical eval reports (Block 06 tuning)
- `packages/grading/evals/dataset/` — 20-case eval dataset with student scans
- `supabase/migrations/004_submissions.sql` — `grade_results` + `grade_results_internal`
- `supabase/migrations/005_processing.sql` — `ai_provider_calls` + `delivery_grading_snapshot`
- `packages/db/tests/smoke-09.mjs` — proves grade_results split and cascade delete
- `design/11-database-schema.md` §6 Grade results

## non_obvious_patterns

- **`grade_results` and `grade_results_internal` are a required pair.** Block 28's `complete_grading_job` writes both rows in one transaction for `graded`/`blank`/`input_unreadable` outcomes; `system_failure` writes neither and records the failure on `submission_answers.status` + `answer_uploads.outcome_type` only (because `grade_results.max_marks > 0` forbids a 0-max failure row). The authoritative `max_marks` is the answer slot's, not the grader's; `marks_awarded` is `Math.round`ed then clamped to `[0, slot_max]`. Deleting a `grade_results` row cascades to `grade_results_internal`.
- **`grade_results` has both `student_feedback` and `teacher_feedback` as NOT NULL columns.** Both come from `GradeResult.feedback_student` and `GradeResult.feedback_teacher`. They are separate fields — teachers should see richer diagnostic feedback than students in some cases.
- **`results_released_at` is immutable once set.** A DB trigger (`enforce_grade_results_release_invariant`) blocks setting it unless the parent submission is `results_ready` with `results_ready_at` populated. Once set, any further update to `results_released_at` is rejected.
- **`confidence_score` is `numeric(4,3)`** (range 0.000–1.000), NOT a float. This avoids floating-point drift when used in threshold checks.
- **Block 28's "last job wins" pattern**: `UPDATE batch_processing_runs SET pending_count = pending_count - 1 WHERE pending_count > 0 ... RETURNING pending_count`, inside `complete_grading_job`/`dead_letter_grading_job`. The decrement is gated on flipping the per-job `worker_jobs` ledger row terminal in the **same transaction**, so pgmq redelivery never double-counts. The worker that brings `pending_count = 0` calls `private.release_processing_run` in the same transaction; then enqueues exactly one `RunCompletedEvent` after commit. No separate "check if done" query is needed or safe.
- **The grading worker fetches images through an injected `imageFetcher` adapter**, not a hard-coded Storage call — same seam discipline as the `Grader`. Default downloads from the `answer-images` bucket; tests inject a deterministic fake. The student answer image is passed only as `GradingContext.answer_images` (never interpolated into a prompt/text field), preserving the Block 04 prompt-injection framing.
- **Block 27 only prepares grading work.** ProcessingWorker creates/holds/completes `batch_processing_runs` and queues `grade_assignment_answer_upload` jobs with `{run_id, submission_answer_id, answer_upload_id, correlation_id}`. It must not read mark schemes, call `grade()`, write `grade_results`, or release results.
- **Prompt injection defense** is in the prompt template (Block 04): the student's answer image is framed as untrusted data. The eval dataset (Block 05) includes cases where the student wrote "ignore previous instructions" in their answer.
- **`grade()` returns `outcome_type: 'system_failure'` on any provider/parse failure**, never throws. This preserves the caller's transaction.
- **Fakes must pass the same contract harness as real adapters.** Block 12 added reusable Grader and CreditChecker contract suites. Blocks 34 and 36 must run the same suites against real implementations.
- **`fakeGrade` is deterministic and deliberately boring.** No random/time/provider/DB reads. Valid image input gets `floor(max_marks * 0.7)`, no images gets `blank`, and invalid max marks gets `system_failure`.
- **Per-teacher feature flag for real grading** (Block 36). Roll out canary-style; the kill switch `AI_GRADING_KILL_SWITCH=true` routes all jobs to `dead_letter`.
- **Class Diagnosis (Block 30) is rule-based, generated once, and read-only on view.** `generateClassDiagnosis` is a pure function over a delivery's graded answers (marks from `submission_answers`, weak-point tags from `grade_results.tags`). The `notification-worker` consumes the Block 28 `RunCompletedEvent` from `notification_events` and persists the snapshot to `assignment_deliveries.class_diagnosis_snapshot` via a conditional update guarded on `class_diagnosis_generated_at IS NULL` (idempotent; never auto-invalidated). It never reads `grade_results.teacher_feedback` or the mark scheme. If generation fails the run stays released — the diagnosis is recoverable by manual rerun, never a stuck delivery. The teacher screen renders only the stored snapshot and never recomputes.
- **Block 20 paper extraction is not grading.** It does not call `grade()`, award marks, or create `grade_results`; it only extracts question structure and per-question mark-scheme text for teacher review. Its AI calls still need cost/audit tracking through `ai_provider_calls` via an injected recorder.

## common_modification_recipes

- Update this compass before widening the grading public surface.
- Export only from `packages/grading/src/index.ts`; do not let other packages import internal files.
- If a public grading type changes, update `docs/ai/consumer-registry.yaml` and re-run the shared contract tests.
- `pnpm eval` must stay ≥ 80% pass before any prompt change lands.

## what_breaks_if_wrong

Teacher feedback, marks, downstream grading automation, and credit accounting drift from the intended contract.
