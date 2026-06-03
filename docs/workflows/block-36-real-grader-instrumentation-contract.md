# Block 36 — Wire Real Grader + AI Cost Instrumentation Contract

Status: SPEC — implementation pending (blinded). Built under a declared Rigorous **process exception**
(Codex unavailable; Monir routed implementation to a blinded Claude implementer, which works from THIS
contract only and never sees the behavioral tests — it gets pass/fail + scrubbed failure summaries).
Independent Kimi review is owed before acceptance; Monir is final approver.
Planner / test author: Claude Opus (conductor)
Mode: 🔴 Rigorous
Baseline: `32ab9f3 commit 34` + Block 35 in the tree (validated-uncommitted)
Owner: Monir
Depends on: Block 06 (`grade()`), Block 12 (`fakeGrade` + grader contract suite), Block 28 (grading worker)

## Purpose

Move grading from the hermetic fake toward the real provider — **safely**, per teacher, with cost
visibility:

1. **`teacher_feature_flags`** table + `isRealGradingEnabledFor(teacher_id)` — a per-teacher gate
   (canary rollout), plus a global kill switch for an AI-provider outage.
2. **Per-job grader selection** in the grading worker: real (`grade`) vs `fakeGrade`, by teacher flag;
   kill switch → the job is dead-lettered with reason `provider_killed`.
3. **AI cost instrumentation** — every **real** `grade()` call writes one `ai_provider_calls` row
   (tokens, image count, latency, status, estimated cost), and a **cost alert** fires when a per-answer
   cost exceeds **2× the Block 02 baseline**.
4. **Hermetic parity** — the Block 12 grader contract suite passes against the instrumented adapter.

## Scope decision (load-bearing)

- The **real `grade()` provider call needs Vertex/Gemini credentials** and cannot run in CI (same as
  the SSLCOMMERZ live adapter). So the real path is **env-gated and unexercised in tests**; the testable
  core is: the **feature-flag gate**, the **kill switch**, the **instrumentation wrapper** (tokens →
  `ai_provider_calls` + cost alert), the **cost model**, the **grader-path decision**, and **contract
  parity**. These are exercised with a fake grader that attaches `usage_metadata` (as the real
  `grade()` does inside `raw_model_output`).
- **Backward compatibility is mandatory.** The grading worker's new behavior is added via **optional**
  deps; when they are absent (as in the committed Block 28 tests), the worker behaves exactly as before
  (single injected `grader`, default `fakeGrade`). **No committed Block 27/28 test may change.**
- The actual canary rollout, the Block 38 "grading paused" notification, and the staging
  `USE_REAL_GRADING=true` end-to-end with real answers are **operational/deferred** (need credentials).

## Drift And Contradictions Resolved

### C1: `estimated_cost_paisa` (build order) vs `estimated_cost_micros` (schema)

The build-order `AiProviderCallRow` lists `estimated_cost_paisa`, but `ai_provider_calls`
(migration 005) has `estimated_cost_micros bigint` + `cost_currency text`. **Resolution:** write
`estimated_cost_micros` in **USD micros** (1 USD = 1_000_000 micros) with `cost_currency='USD'` (AI
providers bill USD; the Block 02 baseline is a USD per-answer estimate). The cost model + baseline live
in `packages/grading`.

### C2: `job.teacher_id` is not in the grading job payload

The build order writes `isRealGradingEnabledFor(job.teacher_id)`, but `GradingJobPayload` has no
`teacher_id`. **Resolution:** the worker resolves the teacher from `batch_processing_runs.teacher_id`
by `run_id` — and only when the new flag/kill deps are present, so the committed fake path adds no
query and is byte-for-byte unchanged.

### C3: Only **real** `grade()` calls are instrumented

"every real grade() call writes one `ai_provider_calls` row." `fakeGrade` does **not** write a row
(it makes no provider call). Instrumentation wraps the real adapter only; the fake path stays
zero-cost and row-free.

### C4: Usage source

`grade()` already attaches `{ provider, model, usage_metadata, latency_ms, ... }` to
`result.raw_model_output`. The instrumentation reads usage from there (defensive normalizer:
`usage_metadata.input_token_count`/`prompt_token_count`/`promptTokenCount`, output equivalents). No
change to `grade()`'s return shape is required.

## Public Surface

### `packages/grading` (new files, exported from `src/index.ts`)

```ts
// instrument.ts — pure (no DB); the worker supplies the recorder + alert seams.
export const COST_BASELINE_MICROS_PER_ANSWER: number;   // USD micros, from Block 02
export const COST_ALERT_MULTIPLIER: number;             // 2
export interface GradeUsage { input_token_count: number; output_token_count: number; image_count: number; provider: string; model_id: string }
export function extractGradeUsage(result: GradeResult, ctx: GradingContext): GradeUsage | null;
export function estimateGradeCostMicros(usage: GradeUsage): number;
export interface ProviderCallContext {
  feature: 'assignment_grading' | 'question_extraction' | 'self_practice_grading';
  request_id?: string | null; worker_job_id?: string | null;
  teacher_id?: string | null; student_id?: string | null; batch_id?: string | null;
  assignment_delivery_id?: string | null; batch_processing_run_id?: string | null; answer_upload_id?: string | null;
  prompt_version: string; model_id: string;
}
export interface AiProviderCallInput {           // exact column set written to ai_provider_calls
  feature: string; status: 'succeeded' | 'failed'; provider: string; model_id: string;
  prompt_version: string | null; input_token_count: number | null; output_token_count: number | null;
  image_count: number; estimated_cost_micros: number | null; cost_currency: string | null; latency_ms: number | null;
  request_id: string | null; worker_job_id: string | null; teacher_id: string | null; student_id: string | null;
  batch_id: string | null; assignment_delivery_id: string | null; batch_processing_run_id: string | null; answer_upload_id: string | null;
  error_message: string | null;
}
export interface CostAlert { estimated_cost_micros: number; baseline_micros: number; threshold_micros: number; context: ProviderCallContext }
export interface InstrumentGraderDeps {
  recordProviderCall: (row: AiProviderCallInput) => Promise<void>;
  onCostAlert?: (alert: CostAlert) => void | Promise<void>;
  now?: () => number;                            // ms, for latency in tests
}
// Wraps a Grader: calls it, derives usage/latency/cost, records ONE ai_provider_calls row
// (status 'failed' when outcome_type==='system_failure', else 'succeeded'), fires onCostAlert when
// estimated_cost_micros > COST_ALERT_MULTIPLIER * baseline, and returns the GradeResult UNCHANGED.
// A grader throw is recorded as a 'failed' row and rethrown.
export function instrumentGrader(grader: Grader, ctx: ProviderCallContext, deps: InstrumentGraderDeps): Grader;

// grading-path.ts — pure decision used by the worker handler.
export type GradingPath = 'killed' | 'real' | 'fake';
export function decideGradingPath(input: { killSwitch: boolean; realEnabled: boolean }): GradingPath;
```

`instrumentGrader` records the row via the injected `recordProviderCall` seam, so `packages/grading`
stays free of `@bujhchi/db`. The recorder lives in the worker.

### `apps/worker` (grading worker)

- `src/grading-worker/feature-flags.ts`:
  - `REAL_GRADING_FLAG_KEY = 'real_grading'`.
  - `isRealGradingEnabledFor(client, teacherId): Promise<boolean>` — `true` when
    `process.env.USE_REAL_GRADING === 'true'` **or** a `teacher_feature_flags` row
    `(teacher_id, 'real_grading')` has `enabled = true`. Read-only.
  - `isGradingKillSwitchOn(): boolean` — `process.env.AI_GRADING_KILL_SWITCH === 'true'`.
- `src/grading-worker/provider-call-recorder.ts`: `recordProviderCall(client)` → inserts one
  `ai_provider_calls` row from an `AiProviderCallInput`.
- `types.ts` — extend `GradingWorkerDeps` with **optional** fields (committed default path unchanged):
  `realGrader?: Grader` (default `grade`, env-gated), `isRealGradingEnabledFor?: (teacherId) =>
  Promise<boolean>`, `killSwitch?: () => boolean`, `recordProviderCall?: (row) => Promise<void>`,
  `onCostAlert?: (alert) => void`. Add failure code `PROVIDER_KILLED`.
- `handler.ts` — when any of `{killSwitch, isRealGradingEnabledFor}` is present: resolve `teacherId`
  from `batch_processing_runs`; if `killSwitch?.()` → return a `PROVIDER_KILLED` **forced-dead-letter**
  failure (so the run advances via `dead_letter_grading_job`); else compute `realEnabled` and
  `decideGradingPath`; `real` → call `instrumentGrader(deps.realGrader ?? grade, callContext, {recordProviderCall, onCostAlert})`,
  `fake`/absent → `deps.grader`. Add `PROVIDER_KILLED` to the forced-dead-letter set (it maps to a
  counted job and must advance). The dead-letter reason is `provider_killed`.
- `run-once.ts` — wire the real-path deps from env: `isRealGradingEnabledFor`, `killSwitch`,
  `recordProviderCall`, `realGrader: grade`. The fake `grader` default stays `fakeGrade`.

### Migration `028_teacher_feature_flags.sql`

```sql
create table public.teacher_feature_flags (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teachers (id) on delete restrict,
  flag_key text not null,
  enabled boolean not null default false,
  updated_by_admin_user_id uuid references public.admin_users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint teacher_feature_flags_unique unique (teacher_id, flag_key)
);
-- set_updated_at trigger; enable RLS with NO authenticated/anon policies (service-only).
```

This is the **one new table** → it must be added to `block-status.md`'s "Key schema reference" table
(it IS enforced by the drift checker). Service/worker read it; an admin write path can come later
(Block 39) — Block 36 needs only the table + the read.

## Failure Taxonomy

| code / result | surface | retryable | behavioral_description | do_not_leak |
|---|---|---|---|---|
| `PROVIDER_KILLED` | grading worker | no (forced dead-letter) | Kill switch on → job dead-lettered (reason `provider_killed`); the answer is recorded `system_failure` and the run advances/releases. | provider internals |
| `GRADER_UNAVAILABLE` | grading worker | yes | The (real or fake) grader threw; the instrumented wrapper still recorded a `failed` `ai_provider_calls` row. | provider/stack text |
| cost alert (not an error) | `instrumentGrader` | — | `estimated_cost_micros > 2× baseline` → `onCostAlert` fires; grading still succeeds. | teacher PII |

## Validation

```powershell
pnpm exec supabase db reset --workdir .
pnpm db:types
pnpm --filter @bujhchi/db typecheck
pnpm --filter @bujhchi/grading test     # instrument + cost + decision + grader-contract parity (hidden)
pnpm --filter apps-worker test          # flag reader + recorder (hidden) + committed grading-worker suite UNCHANGED
pnpm typecheck
pnpm rls:11
pnpm check:docs
git diff --check
```

**Skipped (state exactly in the report):** the real Vertex/Gemini `grade()` call (needs credentials);
the staging `USE_REAL_GRADING=true` end-to-end with real answers; the Block 38 "grading paused"
notification.

## Test plan → "Done when" mapping

Build-order done-when (testable subset):

1. **Instrumentation: every real grade → one `ai_provider_calls`** *(chain)* —
   `instrumentGrader(fakeRealGrader, ctx, {recordProviderCall})` called → exactly one row captured with
   `feature='assignment_grading'`, provider, `model_id`, input/output token counts, `image_count`,
   `latency_ms≥0`, `status='succeeded'`, `estimated_cost_micros>0`, and the bound ids. A
   `system_failure` result → one row with `status='failed'`. ✅ ("every grade has a matching row")
2. **Cost alert > 2× baseline** *(chain)* — a usage with large token counts → `estimated_cost_micros >
   2×` baseline → `onCostAlert` fires with `{estimated_cost_micros, baseline, threshold}`; a normal
   usage → no alert. ✅
3. **Contract-suite parity** — `runGraderContract('instrumented', instrumentGrader(fakeGrade, ctx,
   {recordProviderCall: noop}))` passes (the wrapper preserves the `Grader` contract). ✅
4. **Per-teacher flag** *(chain)* — `isRealGradingEnabledFor`: teacher with `real_grading` flag
   `enabled=true` → true; absent/false → false; `USE_REAL_GRADING=true` env → true regardless. ✅
5. **Kill switch decision** — `isGradingKillSwitchOn()` reflects `AI_GRADING_KILL_SWITCH`;
   `decideGradingPath({killSwitch:true,...}) === 'killed'`; `{false, realEnabled:true} === 'real'`;
   `{false,false} === 'fake'`. ✅
6. **Recorder writes the row** — `recordProviderCall(client)` inserts a real `ai_provider_calls` row
   for a seeded teacher (the columns round-trip). ✅
7. **No regression** — the committed grading-worker suite passes unchanged (fake default path
   untouched by the optional deps). ✅

## Stop Conditions

- Any committed Block 27/28 test would need to change (the new deps must be optional/no-op by default).
- A real network call to the AI provider in tests/CI.
- `grade_results`/mark-scheme/`teacher_feedback` exposure, or secrets/provider text in
  `ai_provider_calls` beyond `error_message` (which carries only a sanitized class).
- Diff sprawls beyond the allowed paths.

## Allowed paths

- `supabase/migrations/028_teacher_feature_flags.sql` (new)
- `packages/db/src/types.ts` (regenerated)
- `packages/grading/src/{instrument,grading-path}.ts` (new) + `src/index.ts` (export)
- `packages/grading/package.json` (no new runtime dep needed — instrument is pure)
- `apps/worker/src/grading-worker/{feature-flags,provider-call-recorder}.ts` (new) +
  `{types,handler,run-once}.ts` (additive, optional deps)
- `packages/grading/tests/**` and `apps/worker/tests/**` — **authored by the conductor, hidden from the
  implementer**
- docs/registry updates after acceptance

## Role separation (Rigorous + blinded tests)

- This is the **contract/spec pack** (Opus). The **behavioral tests are authored by the conductor and
  never shown to the implementer** (builds from this contract; learns only pass/fail + scrubbed failure
  descriptions; honors `do_not_leak`). The implementer must not read `*.test.*` for this block.
- Independent Kimi spec+diff review is owed (substitute: `adversarial-reviewer`). Monir approves. No
  commit without Monir's explicit ask.
