# Block 28 Grading Dispatch Worker + Release-When-Done Contract

Status: spec-audited, implemented, split-reviewed (Pass 1 clean; Pass 2 CRITICAL fixed), locally validated, and accepted for commit
Planner: Claude Opus
Mode: 🔴 Rigorous
Baseline: `3905faa block 27`
Owner: Monir (final authority)

## Purpose

Block 28 adds the `GradingWorker` slice between the processing run (Block 27) and student/teacher result surfaces (Blocks 29–31). A pool of N concurrent workers pulls one grading job at a time from `pgmq:grading_jobs` (SKIP LOCKED via pgmq visibility lock), grades the answer through an injected `Grader`, persists the student/teacher-visible grade and the service-only internals, and — when the last job in a run finishes — atomically releases all results for the delivery and emits a `RunCompletedEvent`.

This block is the consumer half of the seam Block 27 created. Block 27 enqueues grading jobs; Block 28 drains them, writes `grade_results` + `grade_results_internal`, and flips the run/submissions to a released state.

## Source Of Truth

The contract is grounded in:

- `AGENTS.md`
- `docs/ai/block-status.md`
- `design/99999-build-order.md` (Block 28 spec, lines ~1037–1072; DB conventions; API/queue conventions)
- `design/999. Workflow.md`
- `design/902-founder-tool-workflow.md`
- `docs/workflows/block-27-processing-worker-contract.md`
- `docs/ai/compass/grading.md`, `submissions.md`, `assignments.md`, `notifications.md`, `storage.md`
- `docs/ai/consumer-registry.yaml`
- `supabase/migrations/004_submissions.sql` (`grade_results`, `grade_results_internal`, release invariant)
- `supabase/migrations/005_processing.sql` (`batch_processing_runs`, `worker_jobs`, `ai_provider_calls`)
- `supabase/migrations/008_queue.sql` (`read_queue_once`, `pop_queue_once`, `enqueue_grading_job`, `delete_queue_message`)
- `supabase/migrations/012_rls_submissions_processing.sql` (grade-result RLS, owner-column triggers, release invariant)
- `supabase/migrations/020_assignment_deliver.sql` (`questions_snapshot`, `delivery_grading_snapshot.per_question`)
- `supabase/migrations/021_answer_upload.sql` (`answer-images` bucket, `answer_upload_images`)
- `supabase/migrations/023_processing_worker.sql` (`start_batch_processing_run`, dead-letter pattern)
- `apps/worker/src/processing-worker/*`, `apps/worker/src/lib/*`
- `packages/types/src/grading.ts`, `packages/types/src/events.ts`
- `packages/grading/src/fake.ts` (`fakeGrade`)

## Drift And Contradictions Resolved

### C1: "All inside one Postgres transaction" vs. network I/O in the middle

The build order (Block 28, step list) says steps 1–6 happen "all inside one Postgres transaction," but steps 2 (fetch images from Storage) and 3 (call grader) are network I/O that cannot be held inside an open Postgres transaction driven by the Supabase service client (no interactive transactions; same constraint Block 27 resolved as C2).

**Canonical resolution for Block 28:** The *write path* is the atomic unit, not the whole pipeline.

- The worker performs impure work first and outside any DB transaction: load grading context (snapshots + image paths), download images, call `grader(ctx)`.
- The worker then calls **one** server-side RPC, `public.complete_grading_job(...)`, that performs the write half (persist grade rows, decrement `pending_count`, and — if it won the last-job race — release the run) atomically in a single database function invocation.
- "The same transaction as step 5" (the last-job check and release) is honored: the decrement and the release happen inside one `complete_grading_job` call. The `RunCompletedEvent` enqueue happens *after* that call returns success (build order: "outside the transaction").

### C2: `grade_results.max_marks > 0` vs. `GradeResult.max_marks = 0` on system failure

`grade_results` enforces `max_marks > 0` and `awarded_marks <= max_marks`. `fakeGrade` (and a real grader on hard failure) returns `outcome_type:'system_failure'` with `max_marks: 0`, which cannot be written to `grade_results`.

**Canonical resolution:**

- The authoritative `max_marks` for a `grade_results` row is the **answer slot's `submission_answers.max_marks`** (always `> 0`), not the grader's returned `max_marks`. The grader's `marks_awarded` is clamped to `[0, slot_max_marks]`.
- A `grade_results` row is written only for outcomes that produce a meaningful student-visible mark: `graded`, `blank`, `input_unreadable`. For these, `awarded_marks` is the clamped value (`blank`/`input_unreadable` → `0`), and `max_marks` is the slot max.
- For `outcome_type:'system_failure'`, **no `grade_results` row is written.** The answer is recorded as a failure on `submission_answers.status='system_failure'` and `answer_uploads.outcome_type='system_failure'`, and the run's `pending_count` is still decremented so the run can complete.

This keeps the Block 28 happy-path done-when ("15 `grade_results` rows for 3×5 with `fakeGrade`") exact, because `fakeGrade` returns `graded` whenever ≥1 image is supplied.

### C3: Image fetch as an injected adapter (Rule 1 — adapters at the seam)

The build order says "fetch answer images from Storage into buffers," but the whole-stage architecture rule is that cross-boundary calls are injected function references (the worker already takes `grader` and Block 27 takes `creditChecker`). Seeded fixtures (`seedSubmission`) create `answer_upload_images` rows whose `storage_path` points at objects with **no bytes in Storage**, so a hard-coded Storage download would make Stage-1 tests impossible without uploading real bytes.

**Canonical resolution:** `GradingWorker` takes an injected `imageFetcher` port alongside `grader`. The default production `imageFetcher` downloads from the `answer-images` bucket; Stage-1 tests inject a deterministic fake that returns N buffers per upload. This is the same hermetic-fake discipline as `fakeGrade`/`fakeCreditChecker`.

### C4: Dead-letter decrement ("decremented anyway via an admin runbook action")

The build order says a job that fails 3 times goes to `dead_letter` and "`pending_count` is decremented anyway via an admin runbook action — otherwise a single permanently-broken job keeps a run from ever completing." The Block 28 done-when only requires "run continues, dead-letter alert fires."

**Canonical resolution for Block 28 (V1):** terminal dead-lettering is automatic and self-healing, not manual.

- A grading job that fails with a **retryable** error stays on the queue and is redelivered after the visibility timeout (the pgmq "stuck-job recovery" mechanism). A **grader returning** `system_failure` is *not* a failure — it is a normal terminal completion (C2 path).
- After `read_ct >= MAX_READ_CT` for a retryable infrastructure failure, the worker calls `public.dead_letter_grading_job(...)`, which records the answer as `system_failure`, **decrements `pending_count`**, releases the run if it was the last job, enqueues a compact diagnostic to `pgmq:grading_jobs_dead_letters` (the alert), and acks the original message. This guarantees a single broken job cannot strand a run, satisfying "decremented anyway" without a manual step.

### C5: Release ordering vs. the `grade_results` release invariant

`enforce_grade_results_release_invariant` (migration 004) rejects setting `grade_results.results_released_at` unless the parent submission is already `results_ready` with `results_ready_at` set, and makes `results_released_at` immutable once set.

**Canonical resolution:** Inside `complete_grading_job`'s release branch, the order is fixed: (1) set every locked submission on the delivery to `status='results_ready', results_ready_at=now()`; (2) then set `results_released_at=now()` on every `grade_results` row for the delivery. Reversing this order trips the invariant trigger.

## Block Boundary

### In Scope

- `GradingWorker` that reads one `GradingJobPayload` at a time from `pgmq:grading_jobs`.
- Injected `Grader` adapter (default `fakeGrade` for Stage 1) and injected `imageFetcher` adapter (default `answer-images` Storage download).
- New migration `024_grading_worker.sql` with the grading context loader, atomic completion RPC, atomic dead-letter RPC, run-completed event enqueue, and a `grading_jobs_dead_letters` pgmq queue.
- Writing one `grade_results` row + one `grade_results_internal` row per gradable answer (`graded`/`blank`/`input_unreadable`); recording `system_failure` answers without a `grade_results` row.
- Atomic last-job decrement and release-when-done (submissions → `results_ready`, `grade_results.results_released_at`, run → `completed`).
- Emitting one `RunCompletedEvent` to `pgmq:notification_events` after a run is released.
- `RunCompletedEvent` shared type added to `packages/types/src/events.ts`.
- Visibility-timeout stuck-job recovery and dead-letter-after-max-reads handling.
- Local `grading:once` worker entrypoint.
- Focused visible tests for the worker, RPCs, release race, and RLS visibility of released results.
- Docs, registry, compass, and README updates.

### Out Of Scope (Non-Goals)

- Any real AI provider call. Stage 1 uses `fakeGrade` only; the real `grade()` adapter is wired in Block 36.
- Class diagnosis generation (Block 30) and the notification fanout/push delivery (Block 38) — Block 28 only *emits* `RunCompletedEvent`; it does not consume it.
- The Full Results screen (Block 29), Student Progress / evidence viewer (Block 31).
- Real credit spend / credit-lot selection (Block 34). Block 28 writes no `credit_transactions` and consumes no credits.
- Changing the *credit/queue* behavior of `start_batch_processing_run`. (Its zero-upload **release** path IS forward-fixed here — see Spec Audit Resolutions R5 — but its credit-outcome, locking, and job-enqueue logic is unchanged.)
- Web, mobile, or `/api/v1` route changes.
- `ai_provider_calls` cost-instrumentation rows (Block 36 owns the real provider ledger). Stage 1 fake grading writes none.
- Prompt-template changes (Block 04/37). The prompt-injection framing already lives in the prompt; Block 28 must not regress it but does not edit it.
- Altering RLS policies. Block 28 relies on existing Block 11 grade-result policies; it adds **no** new authenticated read surface.

## Allowed Paths (codex_scope)

The implementer may create or modify only these paths unless the contract is reopened:

- `docs/workflows/block-28-grading-dispatch-worker-contract.md`
- `supabase/migrations/024_grading_worker.sql`
- `apps/worker/src/grading-worker/handler.ts`
- `apps/worker/src/grading-worker/run-once.ts`
- `apps/worker/src/grading-worker/types.ts`
- `apps/worker/src/grading-worker/image-fetcher.ts`
- `apps/worker/src/lib/rpc.ts` (extend the `WorkerRpcClient` overloads only)
- `apps/worker/tests/grading-worker.test.ts`
- `supabase/migrations/024_grading_worker.sql` also `CREATE OR REPLACE`s `start_batch_processing_run` (zero-upload release forward-fix, R5) — additive forward migration, the committed `023` file is not edited.
- `apps/worker/tests/processing-worker.test.ts` (update only the zero-upload assertion: submission becomes `results_ready`, not `locked_for_processing`)
- `apps/worker/package.json` (add `grading:once` script)
- `apps/worker/README.md`
- `packages/types/src/events.ts` (add `RunCompletedEvent` only)
- `packages/types/src/index.ts` (export `RunCompletedEvent` if barrel exports events)
- `packages/db/src/types.ts` (regenerated by `pnpm db:types`)
- `packages/db/README.md`
- `AGENTS.md`
- `docs/ai/block-status.md`
- `docs/ai/compass/grading.md`, `submissions.md`, `assignments.md`, `notifications.md`
- `docs/ai/consumer-registry.yaml`
- `docs/release-readiness/block-28.md`

Touching any other file (especially other migrations, RLS files, `packages/grading`, web/mobile, or `start_batch_processing_run`) is a scope violation and a stop condition.

## allowed_dependencies / forbidden_dependencies

**Allowed:** `@bujhchi/types`, `@bujhchi/db` (types only), `@bujhchi/grading` (`fakeGrade` for the default + tests), `@supabase/supabase-js` (service client + Storage), the existing `apps/worker/src/lib/*` helpers, and the new migration's own RPCs.

**Forbidden:** importing internals of `packages/grading` beyond its public `src/index.ts`/`src/fake.ts`; reading `delivery_grading_snapshot` or mark-scheme text into any log, queue payload, or worker return value; importing `packages/credits` (does not exist until Block 34); any web/mobile/api module; constructing or mutating credit/payment rows; editing RLS or Block 27's RPC.

## Input Contract — `GradingJobPayload`

The worker reads from `pgmq:grading_jobs`. Block 27's `enqueue_grading_job` merges `worker_job_id` and `job_type` into the payload, so the on-queue message is:

```json
{
  "worker_job_id": "uuid",
  "job_type": "grade_assignment_answer_upload",
  "run_id": "uuid",
  "submission_answer_id": "uuid",
  "answer_upload_id": "uuid",
  "correlation_id": "string or null"
}
```

Required fields for Block 28: `run_id`, `submission_answer_id`, `answer_upload_id`. `correlation_id` flows into logs and the `RunCompletedEvent`. `worker_job_id` is used to mark the `worker_jobs` ledger row terminal.

A message missing any required UUID, or whose `job_type` is not `grade_assignment_answer_upload`, is **non-retryable** (`MALFORMED_JOB`): ack/drop with a structured error result; create no rows.

## Grading Context Contract

Per job, the worker assembles a `GradingContext` (from `@bujhchi/types`) for the one answer:

- `question_text`, `question_max_marks` — from `assignment_deliveries.questions_snapshot.questions[]`, matched by the answer's `question_number`.
- `mark_scheme_text` — from `delivery_grading_snapshot.per_question[]`, matched by `question_number`.
- `answer_images: Buffer[]` — downloaded in `page_order` from `answer_upload_images.storage_path` for the job's `answer_upload_id`, via the injected `imageFetcher`.
- `prompt_version`, `model_id` — Stage-1 constants (`GRADING_PROMPT_VERSION`, `GRADING_MODEL_ID`); these are placeholders until Block 36/37 supply real values, but must be non-empty because `grade_results_internal.prompt_version`/`model_id` are `NOT NULL`.

The context **read** is done by a SECURITY DEFINER RPC `public.load_grading_job_context(...)` so mark-scheme text and storage paths never pass through a queue payload or log, and so snapshot JSON traversal (including `schema_version` adaptation) stays server-side. The RPC returns: `question_number`, `question_text`, `question_max_marks`, `mark_scheme_text`, `image_paths jsonb` (ordered `[{page_order, storage_path}]`), plus `teacher_id`, `student_id`, `batch_id`, and `slot_max_marks`. The worker passes `image_paths` to `imageFetcher`; `mark_scheme_text` goes only into the in-memory `GradingContext`.

If `load_grading_job_context` reports the run is not `processing`, or the answer is no longer current/uploaded, the job is **non-retryable stale** (`JOB_NO_LONGER_ACTIONABLE`): ack and drop (a duplicate/late delivery after the run already moved on).

## Grade Persistence Contract — `complete_grading_job`

Add `public.complete_grading_job(...)`. Suggested signature:

```sql
public.complete_grading_job(
  p_run_id uuid,
  p_answer_upload_id uuid,
  p_submission_answer_id uuid,
  p_outcome_type text,            -- 'graded' | 'blank' | 'input_unreadable' | 'system_failure'
  p_marks_awarded integer,
  p_student_feedback text,
  p_teacher_feedback text,
  p_tags jsonb,
  p_subpart_breakdown jsonb,
  p_raw_model_output jsonb,
  p_confidence_score numeric,
  p_prompt_version text,
  p_model_id text,
  p_correlation_id text default null
)
returns table (
  outcome text,                   -- 'graded_written' | 'failure_recorded' | 'already_completed'
  run_status text,
  pending_count integer,
  run_completed boolean,
  assignment_delivery_id uuid,
  teacher_id uuid,
  grade_results_written integer
)
```

The function must, in one transaction:

1. Lock the run row (`SELECT ... FOR UPDATE`). If the run does not exist → raise `GRADING_RUN_NOT_FOUND` (`P2801`, non-retryable). If `run.status <> 'processing'` (already `completed`/held) → treat as idempotent no-op and return `outcome='already_completed'`, `run_completed=false` (a redelivered job after completion).
2. **Idempotency:** if a `grade_results` row already exists for `p_answer_upload_id` (UNIQUE), or the answer is already terminal (`submission_answers.status in ('graded','blank','input_unreadable','system_failure')`), return `outcome='already_completed'` with **no** second decrement. This makes job redelivery safe.
3. Resolve owner columns (`teacher_id`, `batch_id`, `student_id`) and `slot_max_marks` from `answer_uploads`→`submission_answers`. Validate `p_outcome_type` is one of the four allowed values (else `INVALID_GRADE_OUTCOME`, `P2802`).
4. Clamp `v_awarded := greatest(0, least(coalesce(p_marks_awarded,0), slot_max_marks))`.
5. For `graded`/`blank`/`input_unreadable`: insert `grade_results` (`awarded_marks=v_awarded`, `max_marks=slot_max_marks`, feedback, tags, subpart, owner columns; `results_released_at` left NULL) and `grade_results_internal` (`raw_model_output`, `confidence_score`, `prompt_version`, `model_id`). Set `submission_answers.status` to the outcome, `awarded_marks=v_awarded`, `resolved_at=now()`. Set `answer_uploads.outcome_type` to the outcome **only when** it is one of (`graded`,`input_unreadable`,`system_failure`); for `blank`, leave `answer_uploads.outcome_type` NULL (the column CHECK forbids `blank`). `outcome='graded_written'`, `grade_results_written=1`.
6. For `system_failure`: write **no** `grade_results`. Set `submission_answers.status='system_failure'`, `answer_uploads.outcome_type='system_failure'`, `outcome_message=p_teacher_feedback` (or a generic). `outcome='failure_recorded'`, `grade_results_written=0`.
7. Mark the `worker_jobs` ledger row for this `(run, answer_upload)` terminal: `status='succeeded'` (success/failure both succeed the *job*; the answer-level failure is recorded on the answer).
8. **Atomic last-job check (same transaction):** `UPDATE batch_processing_runs SET pending_count = pending_count - 1 WHERE id = p_run_id AND pending_count > 0 RETURNING pending_count`. If the row already had `pending_count = 0` (no decrement happened) treat as idempotent no-op (already released).
9. **Release-when-done (only when the decrement lands `pending_count = 0`):** set every submission on `run.assignment_delivery_id` with `status='locked_for_processing'` to `status='results_ready', results_ready_at=now()`; then set `results_released_at=now()` on every `grade_results` row whose answer chain belongs to that delivery; set the run `status='completed', completed_at=now()`; set delivery `status='completed'`. Return `run_completed=true`, `pending_count=0`.

`grant execute` to `service_role` only; `revoke` from `anon`/`authenticated`.

## Dead-Letter Contract — `dead_letter_grading_job`

Add `public.dead_letter_grading_job(p_run_id uuid, p_answer_upload_id uuid, p_submission_answer_id uuid, p_reason text, p_correlation_id text default null)` returning the same `run_completed`/`assignment_delivery_id`/`teacher_id` shape. It records the answer as `system_failure` (no `grade_results`), marks the `worker_jobs` row `dead_letter` with `dead_lettered_at=now()` and `last_error_*`, decrements `pending_count`, and releases the run if it was the last job — reusing the exact step 8–9 logic as `complete_grading_job`'s failure path so a poisoned job never strands a run. Idempotent on already-terminal answers. `service_role` only.

Also add a compact diagnostic queue `pgmq:grading_jobs_dead_letters` and `public.enqueue_grading_job_dead_letter(p_message jsonb)` (mirrors `enqueue_processing_worker_dead_letter`). The worker enqueues a redacted diagnostic (`msg_id`, `read_ct`, `code`, `run_id`, `answer_upload_id`, `correlation_id`) here as the dead-letter alert — **never** mark-scheme text, feedback bodies, image paths, or names.

## Run-Completed Event Contract — `RunCompletedEvent`

Add to `packages/types/src/events.ts`:

```ts
export interface RunCompletedEvent {
  run_id: string;
  delivery_id: string;
  teacher_id: string;
  completed_at: string; // ISO 8601 UTC
}
```

After `complete_grading_job`/`dead_letter_grading_job` returns `run_completed=true`, the worker enqueues exactly one `RunCompletedEvent` to `pgmq:notification_events` via `public.enqueue_run_completed_event(p_message jsonb)` (a thin `service_role`-only `pgmq.send('notification_events', ...)` wrapper). This happens **after** the completion RPC commits (build order: outside the transaction). If the enqueue fails, the worker logs and the message is recoverable downstream (runs in `status='completed'` with no notification record); Block 28 does not implement the recovery sweep (Block 30/38 own consumption). Block 30 (class diagnosis) and Block 38 (notifications) are the declared consumers.

The event payload carries **no** student names, marks, mark schemes, or feedback — only the IDs needed to fan out.

## Worker API

Create `apps/worker/src/grading-worker/{types.ts,handler.ts,run-once.ts,image-fetcher.ts}`.

```ts
export interface GradingWorkerDeps {
  supabase: ServiceClient;
  grader: Grader;                 // default fakeGrade
  imageFetcher: AnswerImageFetcher; // default downloads from the answer-images bucket
  now?: () => Date;
}

export type AnswerImageFetcher = (
  images: { page_order: number; storage_path: string }[],
) => Promise<Buffer[]>;

export async function handleGradingJob(
  deps: GradingWorkerDeps,
  job: unknown,
  correlationId?: string,
): Promise<GradingWorkerResult>;

export async function runGradingWorkerOnce(
  deps?: Partial<GradingWorkerDeps>,
): Promise<GradingWorkerRunOnceSummary>;
```

`handleGradingJob` returns a discriminated `success | failure` result (mirroring the processing worker), carrying `outcome`, `run_completed`, `delivery_id`, and `code`/`retryable` on failure. `runGradingWorkerOnce` loops bounded single-message reads from `pgmq:grading_jobs` with `VT = 300` (5-minute stuck-job recovery), acks success and non-retryable results, leaves retryable failures visible for redelivery, and dead-letters at `MAX_READ_CT`. After a result with `run_completed=true`, it enqueues the `RunCompletedEvent`.

Constants: `GRADING_JOBS_QUEUE='grading_jobs'`, `NOTIFICATION_EVENTS_QUEUE='notification_events'`, `GRADING_JOBS_DEAD_LETTERS_QUEUE='grading_jobs_dead_letters'`, `VT=300`, `MAX_READ_CT=3` (build order: "after 3 attempts → dead_letter"), `MAX_MESSAGES_PER_RUN=1000`, `ANSWER_IMAGES_BUCKET='answer-images'`, `GRADING_PROMPT_VERSION`, `GRADING_MODEL_ID`.

`package.json` gains `"grading:once": "node --enable-source-maps dist/grading-worker/run-once.js"` (match the processing worker's script style).

## Invariants

- One `grade_results` row per `answer_upload_id` (existing UNIQUE) — never duplicated under job redelivery or concurrent workers.
- A grade is student-visible only after release: `results_released_at` is set **only** when the parent submission is `results_ready`; before release an `asStudent` read of `grade_results` returns zero rows (Block 11 policy).
- `raw_model_output`, `confidence_score`, `prompt_version`, `model_id` live only in `grade_results_internal`, which has no authenticated RLS policy — `asStudent`/`asTeacher` can never read them.
- Exactly one worker wins the last-job race and runs release; the decrement `WHERE pending_count > 0` guarantees idempotent single release.
- A run reaches `completed` even if some jobs terminally fail (dead-lettered) — `pending_count` always reaches 0.
- No mark-scheme text, feedback body, storage path, signed URL, or personal name appears in any queue payload, dead-letter diagnostic, log line, or worker return value.
- Block 28 adds no credit/payment writes and no new authenticated-readable surface.

## Behavioral Test Spec (chains — public/observable surface only)

1. **grade-then-release.** Given a closed delivery with 3 students × 5 questions processed into a `processing` run (15 jobs) and `fakeGrade` injected: after draining `grading_jobs`, (a) `grade_results` count for the delivery = 15 (service-role read); (b) every row has `results_released_at` set and 5 belong to each student; (c) the run reaches `completed` and every submission reaches `results_ready`. ≥2 causally linked observables.
2. **release-gating (service-role observable).** Mid-drain (some jobs done, run still `processing`): the run's already-written `grade_results` rows have `results_released_at IS NULL` and their submissions are still `locked_for_processing`; after the final job, the same rows have `results_released_at` set and submissions are `results_ready`. (pre/post observable pair — read as service role, since per committed Block 11 RLS there is no student/teacher direct read policy on `grade_results`; the released student/teacher surface is Block 29/31.)
3. **internal-never-leaks.** After release: `asStudent` and `asTeacher` reads of `grade_results` return 0 rows (no authenticated read policy exists — Block 11 design), and reads of `grade_results_internal` return 0 rows for both roles, while a `service_role` read confirms the `raw_model_output`/`confidence_score` rows do exist. This proves the internal/sanitized split holds and Block 28 added no leaking surface. (two roles, two observables)
4. **idempotent-redelivery.** Replaying the same grading job after it completed yields `outcome='already_completed'`, creates no second `grade_results` row, and does not change `pending_count` or re-release. (action → invariant observable)
5. **last-job-race.** Two workers handling the final two jobs concurrently: exactly one observes `run_completed=true`; the run ends `completed` exactly once; `grade_results` rows are not duplicated.
6. **poison-job-completes-run.** A run where one job's image fetch fails on every attempt: after `MAX_READ_CT` reads the job is dead-lettered (a diagnostic appears on `grading_jobs_dead_letters`), the answer is recorded `system_failure` with no `grade_results` row, and the run still reaches `completed` with the other answers released. (failure → run-progress observable)
7. **malformed-job.** A job missing `answer_upload_id` (or wrong `job_type`) is classified non-retryable, creates no rows, and is acked. (action → no-state observable + ack)
8. **run-completed-event.** After a run releases, exactly one `RunCompletedEvent` with `{run_id, delivery_id, teacher_id, completed_at}` is observable on `notification_events`; replaying the already-completed run emits none.

Tests assert only on public/observable surfaces: RPC return values, role-scoped reads (RLS), queue messages drained via `pop_queue_once`, and worker summaries — not on private worker internals.

## Failure Taxonomy

| error_code | caller_fault | retryable | behavioral_description | do_not_leak |
|---|---|---|---|---|
| `MALFORMED_JOB` | true | false | The grading job message is missing a required identifier or has an unexpected job type; it cannot be processed and is dropped. | payload internals, hidden test names |
| `JOB_NO_LONGER_ACTIONABLE` | false | false | The targeted run is no longer processing or the answer is no longer current/uploaded (late/duplicate delivery); the job is acked without changes. | run internals, snapshot contents |
| `GRADING_RUN_NOT_FOUND` (`P2801`) | false | false | No processing run exists for the referenced id; the job is dropped. | table names, SQLSTATE |
| `INVALID_GRADE_OUTCOME` (`P2802`) | true | false | The grade outcome value is not one of the four allowed outcome types. Non-retryable but tied to a real job → force-dead-lettered (records `system_failure`, advances the run). | enum constraint name |
| `IMAGE_FETCH_FAILED` | false | true | The answer images could not be retrieved from storage; the job will be retried and dead-lettered after the read threshold. | storage paths, bucket name, signed URLs |
| `GRADER_UNAVAILABLE` | false | true | The grader adapter raised before returning a result; retryable. (Note: a grader *returning* system_failure is NOT this — it is a normal terminal completion.) | provider names, prompt text |
| `TRANSIENT_DB_ERROR` | false | true | A database/RPC call failed transiently; retryable. | SQLSTATE, table names, stack traces |
| `COMPLETE_GRADING_JOB_FAILED` | false | true | The completion RPC failed for an unclassified reason; retryable, dead-lettered after the read threshold. | SQLSTATE, internal query text |

The failure summarizer must scrub every `do_not_leak` term before emitting feedback. Mark-scheme text, `feedback_student`/`feedback_teacher` bodies, student/teacher names, and storage paths are never permitted in any failure summary or dead-letter diagnostic.

## Risk Notes (blast radius + STRIDE-AI)

- **Blast radius (Consumer Registry):** Block 28 *produces* `pgmq:notification_events` `RunCompletedEvent` (new consumers: Block 30 class diagnosis, Block 38 notifications — both unbuilt, so no live consumer breaks). It *consumes* `pgmq:grading_jobs` (produced by Block 27 `start_batch_processing_run`). It writes `grade_results`/`grade_results_internal` (read surfaces: Block 29/31, unbuilt). It adds `RunCompletedEvent` to `@bujhchi/types` (additive; no existing consumer). No existing public surface changes shape.
- **R1 — release ordering (C5):** reversing submission/grade-result update order trips the release invariant. Mitigated by fixing order in the RPC and test chain 2.
- **R2 — double release:** two workers finishing simultaneously. Mitigated by `WHERE pending_count > 0` decrement and run-row lock (test chain 5).
- **R3 — stranded run:** a permanently failing job. Mitigated by automatic dead-letter decrement (C4, test chain 6).
- **R4 — data leak:** mark scheme / feedback / paths into a queue or log. Mitigated by server-side context RPC, redacted diagnostics, and the do_not_leak taxonomy (Pass-2 review focus).
- **R5 — Block 27 zero-upload runs:** Block 27 sets a zero-upload run to `completed` and delivery to `completed` but leaves its submissions at `locked_for_processing` (never `results_ready`) and emits no `RunCompletedEvent`. This is a **pre-existing Block 27 boundary**, not introduced here; Block 28 never sees a job for such runs. Flagged for Monir; out of scope to fix in this block.
- **STRIDE-AI:** the student answer image is untrusted; the prompt framing that treats in-image instructions as content (Block 04) must not be regressed — Block 28 does not edit the prompt and passes images only as `answer_images`. The grader stays a pure function with no tool use/network beyond its own provider call; `fakeGrade` makes no call. Mark-scheme text cannot reach student-facing fields because only `feedback_student` (grader-authored) is student-visible and mark scheme is never placed in it by the worker.

## Spec Audit Resolutions (Kimi K2.6, 2026-06-02)

The independent Kimi spec audit raised 3 CRITICAL, 3 MAJOR, and 10 MINOR findings. Resolutions (the contract sections above already reflect these):

- **R-C1 (CRITICAL — stranded run on redelivery).** The `pending_count` decrement is gated on the **`worker_jobs` ledger row flipping to a terminal status inside the same `complete_grading_job`/`dead_letter_grading_job` transaction**, not on `grade_results` existence. Concretely: lock the run; look up the `worker_jobs` row by `(batch_processing_run_id, answer_upload_id)`; if it is **already** terminal (`succeeded`/`dead_letter`) → idempotent no-op, **no decrement**; otherwise write the grade with `insert ... on conflict (answer_upload_id) do nothing` (tolerates a half-written grade), flip the `worker_jobs` row terminal, decrement, and release if zero — all atomic. Since the grade write, ledger flip, and decrement are one DB transaction, a crash either commits all or none; redelivery is safe and always advances the run exactly once.
- **R-C2 (CRITICAL — no student/teacher `grade_results` read policy).** Confirmed: migration 012 has only `"admins select grade results"`. We do **not** add a student/teacher policy — `grade_results` co-locates `teacher_feedback` and provider/hash columns, so a raw student policy would leak teacher-only data. The committed Block 11 design (students/teachers read released results via a sanitized Block 29/31 surface) is canonical; the build-order Block 28 done-when wording ("`asStudent` returns the student's 5 rows") is superseded by it. Block 28 verifies release via **service-role** reads and the internal-table lockdown (chains 1–3 updated accordingly).
- **R-C3 / R5 (CRITICAL — zero-upload runs strand submissions).** **Decision (Monir, 2026-06-02): forward-fix.** Migration 024 `CREATE OR REPLACE`s `start_batch_processing_run` so the zero-upload `completed` branch routes through the shared `private.release_processing_run(...)` helper (submissions → `results_ready`/`results_ready_at`, run → `completed`, delivery → `completed`) and enqueues one `RunCompletedEvent` via `public.enqueue_run_completed_event(...)`. All other Block 27 logic stays byte-identical. The one Block 27 test asserting `locked_for_processing` for zero-upload is updated to expect `results_ready`.
- **R-M4 (graded_at).** `grade_results.graded_at = now()` is set on insert.
- **R-M5 (dead-letter decrement).** `dead_letter_grading_job` uses the same ledger-gated decrement as R-C1, so a poisoned job also always advances the run.
- **R-M6 (event recovery).** For an already-`completed` run, `complete_grading_job` returns `run_completed=false` (no duplicate event) — documented residual: a crash between run commit and event enqueue can drop the event; passive recovery (runs `completed` with no notification record) is Block 38's concern. Acceptable now because Block 38's consumer is unbuilt.
- **R-m7 (worker_jobs lookup).** Lookup is `(batch_processing_run_id, answer_upload_id)`; if absent, raise `WORKER_JOB_NOT_FOUND` (`P2803`, retryable) rather than silently completing — the job came from `enqueue_grading_job`, so the ledger row must exist.
- **R-m8 (correlation_id).** Not stored by the RPC; the worker passes it through to logs and the `RunCompletedEvent`. The `worker_jobs` row already carries it from Block 27.
- **R-m9 (missing snapshot question).** `load_grading_job_context` raises `SNAPSHOT_QUESTION_NOT_FOUND` (`P2804`, non-retryable) if the answer's `question_number` is absent from either snapshot.
- **R-m10 (queue create).** Migration 024 explicitly calls `pgmq.create('grading_jobs_dead_letters')`.
- **R-m11 (scrubbing).** The worker never interpolates grader output, mark scheme, paths, or names into error/log strings; failure results carry only the stable `code`, `run_id`, `answer_upload_id`, and `correlation_id`. Provider/DB exception messages are mapped to a stable `code` and not forwarded verbatim into the dead-letter diagnostic.
- **R-m12 (completed_at source).** The worker uses the `completed_at`/`assignment_delivery_id`/`teacher_id` returned by the completion RPC for the event, not a worker-local clock, avoiding skew.
- **R-m13 (grade_results_written on idempotent path).** Returns `0` (this invocation wrote nothing).
- **R-m14 (ack mechanism).** Ack/archive via the existing `public.delete_queue_message(queue, msg_id)` wrapper, matching the processing worker.
- **R-m15 (rounding).** `GradeResult.marks_awarded` is rounded with `Math.round` to an integer in the worker before the RPC call, then server-clamped to `[0, slot_max_marks]`.
- **R-m16 (release UPDATE guard).** The release `UPDATE grade_results SET results_released_at = now()` includes `WHERE results_released_at IS NULL` for defensive idempotency against the immutability trigger.

New SQLSTATE allocations for Block 28: `P2801 GRADING_RUN_NOT_FOUND`, `P2802 INVALID_GRADE_OUTCOME`, `P2803 WORKER_JOB_NOT_FOUND`, `P2804 SNAPSHOT_QUESTION_NOT_FOUND`.

## Safety Review Resolutions (Kimi K2.6, Pass 2, 2026-06-02)

The Pass 2 safety review returned 1 CRITICAL, 5 MINOR, 3 OBSERVATION. Resolutions:

- **R-S1 (CRITICAL — non-retryable pre-completion failure strands the run).** `INVALID_GRADE_OUTCOME` and `SNAPSHOT_QUESTION_NOT_FOUND` are non-retryable but map to a real, counted `worker_jobs` row; acking and dropping them never decremented `pending_count`, so a grader bug or post-delivery `question_number` drift could strand a whole delivery's run. **Fixed:** `run-once.ts` now force-dead-letters via `requiresForcedDeadLetter()` — any non-retryable failure carrying `run_id` + `answer_upload_id` + `submission_answer_id` immediately calls `dead_letter_grading_job` (records `system_failure`, decrements, releases if last), regardless of read count. New test "force-dead-letters a non-retryable job-level failure so the run still completes" proves the run reaches `completed` and the answer becomes `system_failure`. This restores the invariant "`pending_count` always reaches 0."
- **R-S2 (MINOR — `NaN` confidence dead-letters a gradable answer).** `handler.ts` now guards `Number.isFinite(grade.confidence_score)` (not `typeof === 'number'`, which admits `NaN`), so a `NaN` confidence becomes `null` rather than a constraint violation.
- **R-S3 (MINOR — raw error text on fatal crash).** The top-level `main()` catch now logs only `error.name` as JSON, never the raw message (which could carry SQLSTATE/table names).
- **R-S5 (MINOR — unbounded feedback).** `complete_grading_job` caps `student_feedback`/`teacher_feedback` at `left(..., 8000)` to prevent storage bloat from a buggy/adversarial grader.
- **R-S4, R-S6, O-S7/8/9 (accepted, not blocking):** the in-process `failure.message` field is never logged or emitted (run-once sends only code+ids); `storage_path` originates from a fixed-prefix RPC and Supabase normalizes within the bucket (traversal needs adversarial DB write = full compromise); the `RunCompletedEvent` loss window is documented (R-M6, Block 38 recovery); the ignored `p_submission_answer_id` is producer-trusted; the zero-upload forward-fix is confirmed strictly additive. These are tracked in `docs/release-readiness/block-28.md` OPEN RISKS.

## Validation Commands

```powershell
pnpm exec supabase db reset --workdir .
pnpm db:types
pnpm --filter @bujhchi/db typecheck
pnpm --filter apps-worker test
pnpm --filter apps-worker typecheck
pnpm typecheck
pnpm test
pnpm test:grading
pnpm rls:11
pnpm check:docs
git diff --check
```

`supabase db reset` + `db:types` are mandatory because a migration is added.

## Documentation Updates (after acceptance)

- `AGENTS.md` — Block 28 completion + next-block pointer (Block 29); also correct Block 27 to committed.
- `docs/ai/block-status.md` — Block 28 row to ✅/🏁; current position; migration table row for `024_grading_worker.sql`; Functions/queues notes.
- `docs/ai/compass/grading.md` — GradingWorker owns grade persistence + release; grader/imageFetcher seam.
- `docs/ai/compass/submissions.md` — `locked_for_processing → results_ready` transition owner.
- `docs/ai/compass/assignments.md` — delivery `processing → completed` on release.
- `docs/ai/compass/notifications.md` — `RunCompletedEvent` producer + `notification_events` queue.
- `docs/ai/consumer-registry.yaml` — new RPCs, queue, event surface, and consumers.
- `apps/worker/README.md`, `packages/db/README.md`.
- `docs/release-readiness/block-28.md`.

## Implementation Stop Conditions

Stop and reopen the contract if: release cannot be made atomic without touching files outside `codex_scope`; the `grade_results` release invariant blocks the planned ordering; `enqueue_grading_job`'s ledger row cannot be marked terminal from the new RPC; image fetch cannot be made injectable without a `packages/grading` change; a reviewer finds mark-scheme/feedback/path leakage in any payload or log; the work requires editing `start_batch_processing_run` or any RLS file; or `supabase db reset`/`db:types` fails for reasons unrelated to the local environment.

## Reviewer Checklist

- One `grade_results` + one `grade_results_internal` per gradable answer; none for `system_failure`; no duplicates under redelivery/concurrency.
- Released results are student-readable only post-release; pre-release reads return zero; internal fields never readable by `authenticated`.
- Exactly one release per run; `pending_count` reaches 0 even with dead-lettered jobs.
- Exactly one `RunCompletedEvent` per completed run; correct minimal payload.
- No mark scheme / feedback body / storage path / name in any queue payload, dead-letter diagnostic, log, or return value.
- Scope: only `codex_scope` files changed; Block 27 RPC and all RLS untouched; no credit/payment writes; no new authenticated read surface.
- Generated DB types match the migration; all validation commands green (or skips explained).
