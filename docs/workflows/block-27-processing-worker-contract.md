# Block 27 Processing Worker Contract

Status: locked by OpenCode Kimi, implemented, and locally validated; pending human acceptance/commit
Planner: Claude Opus
Mode: Rigorous
Baseline: `ebfe313 Block 27 prep: align Claude workflow`

## Purpose

Block 27 adds the ProcessingWorker slice between delivery closure and grading execution. It consumes `DeliveryClosedEvent` messages from `pgmq:delivery_events`, creates or reuses a batch processing run, holds the run when credit policy blocks processing, and enqueues one grading job per finalized uploaded answer when processing is allowed.

This block does not execute grading. It only prepares the processing run and grading job queue entries.

## Source Of Truth

The contract is grounded in:

- `AGENTS.md`
- `docs/ai/block-status.md`
- `design/99999-build-order.md`
- `design/999. Workflow.md`
- `design/902-founder-tool-workflow.md`
- `docs/workflows/block-26-submit-reopen-autosubmit-mini-spec.md`
- `docs/ai/module-compass.md`
- `docs/ai/compass/grading.md`
- `docs/ai/compass/submissions.md`
- `docs/ai/compass/assignments.md`
- `docs/ai/compass/billing.md`
- `docs/ai/consumer-registry.yaml`
- `supabase/migrations/005_processing.sql`
- `supabase/migrations/008_queue.sql`
- `supabase/migrations/022_submission_lifecycle.sql`
- `apps/worker/src/enrollment-backfill/*`
- `apps/worker/src/lib/*`
- `packages/types/src/events.ts`
- `packages/grading/src/fake-credit.ts`

## Drift And Contradictions Resolved

### C1: Delivery closure leaves submissions as `submitted`

`design/07-state-machines-submission-and-payment.md` says processing should only start from `locked_for_processing` or `missed_not_submitted`, but Block 26 intentionally leaves auto-submitted work in `submitted`.

Canonical resolution for Block 27:

- Delivery closure remains a submission lifecycle concern.
- Processing start owns the transition from `submitted` to `locked_for_processing`.
- The transition must happen inside the same atomic database operation that creates the processing run and enqueues grading jobs.
- Zero-upload deliveries still lock any remaining `submitted` submissions before the run is completed; they only skip grading-job enqueue.

### C2: Build order says `spendCredits(tx)`, but the repo uses Supabase RPCs

The build-order pseudocode assumes an interactive transaction. The repo's Supabase service client does not expose interactive transactions. The existing queue and credit path already use `public.enqueue_grading_job(...)`, which performs credit spend and queue enqueue inside a database function.

Canonical resolution for Block 27:

- ProcessingWorker computes the current finalized uploaded answer count for the credit adapter.
- ProcessingWorker calls a new server-side RPC to atomically:
  - lock the delivery,
  - create/reuse the processing run,
  - hold the run when credit policy blocks processing,
  - enqueue per-answer grading jobs through `public.enqueue_grading_job(...)`,
  - update delivery status.

### C3: Per-run versus per-answer credit spend

The schema and `enqueue_grading_job(...)` are per-answer: `credit_transactions` has a unique `(batch_processing_run_id, answer_upload_id)` pair. The canonical Block 27 model is therefore per-answer.

For Stage 1 fake credit, the spend amount is `0` and `p_credit_lot_id` is `null`. This exercises the adapter and queue seam without real billing.

## Block Boundary

### In Scope

- `ProcessingWorker` that reads `DeliveryClosedEvent` messages from `pgmq:delivery_events`.
- `CreditChecker` adapter injection, using the existing fake checker as the default local adapter.
- New RPC/migration for atomic processing-run start.
- Idempotent creation/reuse of `batch_processing_runs`.
- Holding runs and deliveries for inactive-plan and insufficient-credit outcomes.
- Enqueueing one `worker_jobs` ledger row and one `pgmq:grading_jobs` message for each current uploaded answer.
- Local worker entrypoint that processes available delivery events once.
- Focused visible tests for the worker and RPC behavior.
- Docs, registry, and package README updates needed to make the new consumer discoverable.

### Out Of Scope

- Grading execution and grading job consumption.
- Any grader/model call.
- `grade_results`, evidence extraction, result release, or student-facing result views.
- Real Block 34 credit lot selection or paid credit spending.
- Mark scheme, assignment content, image path, file URL, or hidden test payload expansion.
- Web, mobile, or API route changes.
- Notification fanout.

## Allowed Paths

The implementation owner may edit only these paths unless the contract is reopened:

- `docs/workflows/block-27-processing-worker-contract.md`
- `supabase/migrations/023_processing_worker.sql`
- `apps/worker/src/processing-worker/handler.ts`
- `apps/worker/src/processing-worker/run-once.ts`
- `apps/worker/src/processing-worker/types.ts`
- `apps/worker/src/lib/rpc.ts`
- `apps/worker/tests/processing-worker.test.ts`
- `apps/worker/package.json`
- `apps/worker/README.md`
- `packages/db/src/types.ts`
- `packages/db/README.md`
- `AGENTS.md`
- `docs/ai/block-status.md`
- `docs/ai/compass/grading.md`
- `docs/ai/compass/submissions.md`
- `docs/ai/compass/assignments.md`
- `docs/ai/compass/billing.md`
- `docs/ai/consumer-registry.yaml`
- `docs/release-readiness/block-27.md`

If schema/RPC changes require generated type changes, `packages/db/src/types.ts` is expected to change after `pnpm db:types`.

## Event Contract

ProcessingWorker consumes `DeliveryClosedEvent` from `pgmq:delivery_events`.

Block 26 currently enqueues:

```json
{
  "event_type": "delivery_closed",
  "delivery_id": "uuid",
  "teacher_id": "uuid",
  "closed_at": "ISO-8601 string"
}
```

ProcessingWorker must accept that shape. Future producers may include richer optional metadata:

```json
{
  "event_type": "delivery.closed",
  "delivery_id": "uuid",
  "assignment_id": "uuid",
  "batch_id": "uuid",
  "teacher_id": "uuid",
  "closed_at": "ISO-8601 string",
  "closed_by": "teacher | system",
  "closure_reason": "teacher_close | auto_close_deadline"
}
```

Required for Block 27:

- `delivery_id`
- `teacher_id`
- `closed_at`

Other fields may be present for downstream correlation and diagnostics, but the database remains authoritative for delivery, assignment, batch, submissions, and answer uploads.

Malformed events are non-retryable and should be acked/dropped with a structured error result.

## Credit Adapter Contract

Use the existing package seam:

- `packages/types/src/events.ts`: `CreditChecker`, `CreditCheckResult`
- `packages/grading/src/fake-credit.ts`: `alwaysOkCreditChecker`, `makeStaticCreditChecker`

ProcessingWorker calls:

```ts
await creditChecker(teacherId, uploadedAnswerCount)
```

`uploadedAnswerCount` is the current count of finalized uploaded answers for the closed delivery at the time the worker handles the event.
`correlationId` is a worker/RPC diagnostic value only; it is not part of the current `CreditChecker` function signature.

Credit outcomes map as follows:

| Credit result | Run status | Delivery status | Queue work |
| --- | --- | --- | --- |
| `"ok"`, count > 0 | `processing` | `processing` | enqueue one grading job per uploaded answer |
| `"ok"`, count = 0 | `completed` | `completed` | none |
| `"inactive_plan"` | `held_inactive_plan` | `held` | none |
| `"insufficient"` | `held_insufficient_credits` | `held` | none |

Stage 1 spend parameters:

- `p_credit_spend_per_answer = 0`
- `p_credit_lot_id = null`

The RPC must preserve these as parameters so Block 34 can supply real spend semantics without changing the worker's external shape. Block 34 must either extend the credit adapter to return lot metadata or move canonical credit-lot selection inside the RPC before calling `enqueue_grading_job(...)`; Block 27 does not choose real credit lots.

## Answer Count Contract

The processing count is the number of current uploaded answers for submissions on the closed delivery:

- `submission_answers.status = 'uploaded'`
- `submissions.status = 'submitted'`
- joined `answer_uploads.is_current = true`
- joined `answer_uploads.uploaded_at is not null`
- answer belongs to a submission whose `assignment_delivery_id` matches the event delivery

Not counted:

- `not_started`
- stale/non-current answers
- deleted/replaced answers
- submissions without uploaded answer rows
- mark scheme items
- missed non-submissions

The authoritative query joins `submissions -> submission_answers -> answer_uploads`. The new RPC must re-read and lock the authoritative answer set before enqueueing. The worker's count is advisory for the credit adapter; the database is authoritative for queue creation.

## Deadline Grace Guard

Block 26 permits finalization inside the 60-second grace window after auto-close when an upload was initiated before close and the submission was auto-submitted. Processing must not start until that grace window has elapsed, otherwise the worker would move the delivery out of `closed` and make valid late finalizations fail.

Rules:

- If `closed_at + interval '60 seconds' > now()`, processing start is retryable and must make no state changes.
- The worker should not ack the message while the grace window is active.
- The worker should not dead-letter a message solely because the grace window is active.
- The RPC should enforce the same guard before locking submissions or creating a run, so direct service calls cannot bypass the Block 26 invariant.
- Tests that expect immediate processing must use a delivery `closed_at` at least 60 seconds in the past.

## RPC Contract

Add `public.start_batch_processing_run(...)`.

Suggested signature:

```sql
public.start_batch_processing_run(
  p_assignment_delivery_id uuid,
  p_credit_outcome text,
  p_correlation_id text default null,
  p_credit_spend_per_answer integer default 0,
  p_credit_lot_id uuid default null
)
returns table (
  run_id uuid,
  assignment_delivery_id uuid,
  run_status text,
  delivery_status text,
  submitted_answer_count integer,
  required_credit_count integer,
  jobs_enqueued integer,
  created boolean
)
```

The function must:

1. Validate that the delivery exists.
2. Lock the delivery row and/or use `private.lock_assignment_delivery(...)`.
3. Reject deliveries that are not closed unless an existing run already exists.
4. Reject with retryable `DELIVERY_GRACE_WINDOW_ACTIVE` if the delivery is still inside the Block 26 late-finalize grace window.
5. Return the existing run if one already exists for the delivery.
6. Re-count current uploaded answers authoritatively.
7. For credit outcome `inactive_plan`, create run `held_inactive_plan`, update delivery `held`, enqueue nothing.
8. For credit outcome `insufficient`, create run `held_insufficient_credits`, update delivery `held`, enqueue nothing.
9. For credit outcome `ok` and count `0`:
   - transition all `submitted` submissions on the delivery to `locked_for_processing`,
   - set `locked_at = now()` for those submissions,
   - create run `completed`,
   - set `pending_count = 0`, `submitted_answer_count = 0`, `required_credit_count = 0`, `credits_consumed = 0`,
   - set `started_at = now()` and `completed_at = now()`,
   - update delivery `completed`,
   - enqueue nothing.
10. For credit outcome `ok` and count `> 0`:
   - transition all `submitted` submissions on the delivery to `locked_for_processing`,
   - set `locked_at = now()` for those submissions,
   - create run `processing`,
   - set `pending_count = uploaded answer count`,
   - set `submitted_answer_count = uploaded answer count`,
   - set `required_credit_count = uploaded answer count`,
   - set `credits_consumed = 0` for Stage 1,
   - set `started_at = now()`,
   - update delivery `processing`,
   - call `public.enqueue_grading_job(...)` once per current uploaded answer.
11. Fail atomically: no partial run/job/delivery state if enqueue fails.

For held runs, set `pending_count = 0`, `submitted_answer_count = uploaded answer count`, `required_credit_count = uploaded answer count`, and `credits_consumed = 0`. Held paths do not lock submissions because processing has not been allowed to start.

`assignment_deliveries.status` already permits `held`, `processing`, and `completed` in `supabase/migrations/003_assignments.sql`; the Block 27 migration does not need to alter that constraint.

Expected grants:

- Executable by `service_role`.
- Not executable by `anon` or `authenticated`.

## Run Idempotency

`batch_processing_runs.assignment_delivery_id` is unique. Processing start is idempotent:

- If no run exists, create one and return `created = true`.
- If a run exists, return it and perform no additional queue work.
- Existing runs are ack-success for the event consumer.

The function should be robust to duplicate delivery events and worker retries.

## Job Idempotency

Use one idempotency key per processing run and answer upload:

```text
grade:{run_id}:{answer_upload_id}
```

`public.enqueue_grading_job(...)` inserts a `worker_jobs` ledger row and sends a message to the `pgmq:grading_jobs` queue atomically. It supports idempotency via `worker_jobs.idempotency_key`.

Canonical `grading_jobs.payload` after `enqueue_grading_job(...)` merge:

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

Do not include:

- mark schemes,
- prompt text,
- image/file paths,
- signed URLs,
- teacher/student names,
- classroom names,
- hidden test details.

## Worker API

Create:

- `apps/worker/src/processing-worker/types.ts`
- `apps/worker/src/processing-worker/handler.ts`
- `apps/worker/src/processing-worker/run-once.ts`

Suggested public API:

```ts
export async function handleDeliveryClosedEvent(
  deps: ProcessingWorkerDeps,
  event: unknown
): Promise<ProcessingWorkerResult>
```

```ts
export async function runProcessingWorkerOnce(
  deps?: Partial<ProcessingWorkerDeps>
): Promise<ProcessingWorkerRunOnceResult>
```

`ProcessingWorkerDeps` should include:

- `supabase` service client
- `creditChecker`
- optional logger
- queue names/constants only where needed

`runProcessingWorkerOnce` should:

1. loop over a bounded number of single-message reads from `pgmq:delivery_events`,
2. parse each message body as `DeliveryClosedEvent`,
3. call `handleDeliveryClosedEvent`,
4. archive/ack success and non-retryable messages,
5. leave retryable failures visible for retry unless max read count is reached,
6. dead-letter messages after max read count.

Boundaries:

- `VISIBILITY_TIMEOUT_SECONDS = 60`
- `MAX_READ_CT = 5`
- `MAX_MESSAGES_PER_RUN = 1000` unless implementation chooses a smaller default for tests.

The loop should match the enrollment backfill pattern: call `read_queue_once(...)` repeatedly until no message is visible or the run limit is reached.

## Ack, Retry, And Dead Letter Contract

Ack/archive the delivery event when:

- processing run created successfully,
- processing run already existed,
- delivery had zero uploaded answers and run completed,
- event is malformed,
- delivery is missing and the database returns the non-retryable delivery-not-found code.

Do not ack on retryable failures:

- transient database/network failure,
- credit checker unavailable,
- RPC errors not classified as non-retryable.

Dead-letter after `MAX_READ_CT` for retryable failures:

- send a compact diagnostic payload to a processing-worker dead-letter queue if a dead-letter queue exists,
- then archive the original message.

Create a dedicated `processing_worker_dead_letters` pgmq queue in `supabase/migrations/023_processing_worker.sql`, add a local queue-name constant, and register it in `docs/ai/consumer-registry.yaml`.

## Error Taxonomy

Non-retryable:

- `MALFORMED_EVENT`
- `DELIVERY_NOT_FOUND`
- `DELIVERY_NOT_CLOSED`

`DELIVERY_NOT_CLOSED` is a defensive safety net for manual or future producers. Block 26's auto-close path updates the delivery and sends the event in one transaction, so a legitimate Block 26 event should already observe a closed delivery.

Retryable:

- `TRANSIENT_DB_ERROR`
- `CREDIT_CHECK_UNAVAILABLE`
- `START_PROCESSING_RUN_FAILED`
- `DELIVERY_GRACE_WINDOW_ACTIVE`

Implementation may carry finer-grained internal error details, but public result objects and logs should use these stable categories.

`start_batch_processing_run()` uses Block 27 SQLSTATEs for stable worker classification:

- `P2701` — `DELIVERY_NOT_FOUND`
- `P2702` — `DELIVERY_NOT_CLOSED`
- `P2703` — `DELIVERY_GRACE_WINDOW_ACTIVE`
- `P2704` — `INVALID_CREDIT_OUTCOME`

## Required Tests

Visible local tests should cover:

1. A valid closed delivery with one uploaded answer:
   - creates one `batch_processing_runs` row in `processing`,
   - sets delivery `processing`,
   - locks submitted submission(s),
   - creates one `worker_jobs` row,
   - emits one `pgmq:grading_jobs` queue message,
   - emits one `pgmq:grading_jobs` message,
   - uses the canonical payload shape.
2. Duplicate event/idempotency:
   - returns existing run,
   - does not enqueue duplicate jobs.
3. Zero uploaded answers:
   - creates run `completed`,
   - sets delivery `completed`,
   - enqueues no jobs.
4. Inactive plan:
   - creates run `held_inactive_plan`,
   - sets delivery `held`,
   - enqueues no jobs.
5. Insufficient credits:
   - creates run `held_insufficient_credits`,
   - sets delivery `held`,
   - enqueues no jobs.
6. Malformed event:
   - classified non-retryable,
   - does not create runs/jobs.
7. `runProcessingWorkerOnce`:
   - archives success/non-retryable messages,
   - leaves retryable messages retryable or dead-letters after the configured max read count.

Hidden tests, when available to an independent reviewer, should focus on:

- concurrent duplicate starts,
- multiple uploaded answers across multiple submissions,
- stale/current answer filtering,
- missing delivery behavior,
- invalid delivery status,
- queue payload redaction,
- no Block 28 grading execution.

## Validation Commands

Run these before acceptance:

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

`pnpm exec supabase db reset --workdir .` and `pnpm db:types` are mandatory if the RPC/migration is added.

## Documentation Updates

After implementation and review, update:

- `AGENTS.md`: Block 27 completion and next-block pointer.
- `docs/ai/block-status.md`: Block 27 row and current position.
- `docs/ai/compass/grading.md`: ProcessingWorker owns run creation and grading job enqueue only.
- `docs/ai/compass/submissions.md`: delivery close -> processing transition clarification.
- `docs/ai/compass/assignments.md`: delivery status progression `closed -> processing|held|completed`.
- `docs/ai/compass/billing.md`: fake credit checker now exercised by processing worker; real paid spend remains Block 34.
- `docs/ai/consumer-registry.yaml`: new consumer, RPC, queue, dead-letter queue if added.
- `apps/worker/README.md`: processing worker commands and adapter seam.
- `packages/db/README.md`: new RPC summary.
- `docs/release-readiness/block-27.md`: validation and residual risks.

## Implementation Stop Conditions

Stop and reopen contract review if:

- processing cannot be made atomic without changing paths outside the allowed list,
- credit adapter semantics need real credit lot selection,
- `enqueue_grading_job(...)` cannot be used safely from the new RPC,
- zero-upload delivery behavior conflicts with updated product direction,
- existing submission constraints prevent `submitted -> locked_for_processing`,
- a reviewer finds that queue payload shape exposes hidden grading or student data,
- implementation requires Block 28 grading execution,
- local Supabase reset/typegen fails for reasons unrelated to local environment.

## Reviewer Checklist

Independent review should verify:

- The new RPC is necessary and sufficient for transactionality.
- Run and job idempotency are stable under duplicate events.
- No Block 28 execution code is added.
- Zero uploaded answer handling does not strand a delivery.
- Held runs cannot enqueue grading jobs.
- Worker ack/retry behavior does not drop retryable failures.
- Queue payload is minimal and does not leak hidden data.
- Docs and consumer registry reflect the actual new worker.
- Generated DB types match the migration.
