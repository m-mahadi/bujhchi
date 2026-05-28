# Block 09 - Migrations Part 2 (Submission + Grading + Payment + Notify)

**Type:** schema · **Mode:** Serious/Rigorous · **Depends on:** 07

## Source precedence

When the design docs disagree for Block 09, resolve conflicts in this order:

1. `design/13-system-architecture.md` for transactional invariants
2. `design/07-state-machines-submission-and-payment.md` for statuses and precedence rules
3. `design/99999-build-order.md` Block 09 and its later corrective notes for Block 09 scope and newer schema deltas
4. `design/11-database-schema.md` for column/constraint/index detail on tables it fully specifies
5. Explicit `[INFERRED]` decisions in this doc for tables the design set names but does not fully specify

Rule of thumb:

- build order wins on which Block 09 tables exist and what later blocks expect from them
- database schema wins on column-level detail for tables it fully defines
- inferred fields are allowed only where the design set names a table but leaves its shape incomplete

## Goal

Create the Block 09 migrations, queue bootstrap, and DB smoke test so the repo can represent:

- submissions and answer uploads
- the split between public `grade_results` and internal `grade_results_internal`
- processing-run and worker-job state
- delivery grading snapshots
- plans, credits, purchase orders, payment events, fulfillments, and refunds
- notifications, admin audit, push-token registration state, and request idempotency cache
- PGMQ queues and the minimum SQL helpers needed to preserve same-transaction enqueue invariants

After this block, a fresh local DB reset must apply all migrations cleanly, type generation must compile, and the smoke test must prove the critical invariants below.

## Allowed paths

- `supabase/migrations/004_submissions.sql`
- `supabase/migrations/005_processing.sql`
- `supabase/migrations/006_payments.sql`
- `supabase/migrations/007_admin_and_notify.sql`
- `supabase/migrations/008_queue.sql`
- `packages/db/tests/smoke-09.mjs`
- `packages/db/src/types.ts` (regenerated only)
- `docs/workflows/block-09-migrations-part-2-mini-spec.md`

## Non-goals

- No RLS/grants/policies
- No `apps/` code
- No runtime worker, API route, or SDK implementation outside schema-layer SQL helpers required for atomic enqueue
- No Block 10+ work
- No edits under `reference/`
- No widening back into `001_identity.sql`, `002_classroom.sql`, or `003_assignments.sql` unless migration application is impossible without it

## Migration split

### `supabase/migrations/004_submissions.sql`

Create:

- `submissions`
- `submission_answers`
- `answer_uploads`
- `answer_upload_images`
- `grade_results`
- `grade_results_internal`

Important decisions:

- `submissions` status set must be exactly:
  - `not_started`
  - `in_progress`
  - `submitted`
  - `locked_for_processing`
  - `results_ready`
  - `missed_not_submitted`
- `grade_results` keeps user-facing and analytics-facing grading facts.
- `grade_results_internal` stores only the four fields the build order explicitly split out:
  - `raw_model_output`
  - `confidence_score`
  - `prompt_version`
  - `model_id`

### `supabase/migrations/005_processing.sql`

Create:

- `batch_processing_runs`
- `worker_jobs`
- `ai_provider_calls`
- `delivery_grading_snapshot`

### `supabase/migrations/006_payments.sql`

Create:

- `teacher_plan_periods`
- `credit_lots`
- `credit_transactions`
- `purchase_orders`
- `payment_attempts`
- `payment_webhook_events`
- `fulfillments`
- `payment_refunds`

### `supabase/migrations/007_admin_and_notify.sql`

Create:

- `notifications`
- `admin_audit_logs`
- `push_tokens`
- `idempotency_keys`

### `supabase/migrations/008_queue.sql`

Create/enable:

- `pgmq` extension
- queues:
  - `enrollment_events`
  - `delivery_events`
  - `grading_jobs`
  - `notification_events`
- `pg_cron` extension

Also create the minimum SQL helper surface needed for the Pattern B invariant:

- `public.enqueue_grading_job(...)`

This helper must, in one transaction:

1. attempt to insert the `worker_jobs` ledger row using a unique `idempotency_key`
2. if that insert conflicts, return the existing logical job and perform no credit mutation
3. update `credit_lots.remaining_amount`
4. insert matching `credit_transactions`
5. call `pgmq.send(...)`
6. store the returned message id on the ledger row

## Table decisions

### `grade_results`

Use the database-schema section as the base shape, but remove these columns because the build-order corrective note supersedes the older shape:

- `raw_model_output`
- `confidence_score`
- `prompt_version`
- `model_id`

Keep the rest of the documented `grade_results` shape, including:

- the one-to-one `answer_upload_id`
- public grading content
- analytics fields
- provider trace fields that the schema already keeps on `grade_results`
- `results_released_at`
- reproducibility hashes

### `grade_results_internal` `[INFERRED]`

Create:

- `grade_result_id uuid primary key references public.grade_results(id) on delete cascade`
- `raw_model_output jsonb not null`
- `confidence_score numeric(4,3)`
- `prompt_version text not null`
- `model_id text not null`
- `created_at timestamptz not null default now()`

Why this is the minimum:

- the build order explicitly names these four moved fields
- PK = FK enforces the required 1:1 split

### `batch_processing_runs`

Use the database-schema section as the base shape, but add the build-order requirement:

- `pending_count integer not null check (pending_count >= 0)`

Canonical FK name:

- `assignment_delivery_id`

Canonical active-run uniqueness:

- full unique constraint on `assignment_delivery_id`

Also keep these database-schema counters/fields:

- `submitted_answer_count`
- `required_credit_count`
- `credits_consumed`
- `retry_count`
- `initiated_by`
- `started_at`
- `completed_at`
- `failed_at`
- `failure_reason`

Held-state precedence:

- if both conditions are true, store `held_inactive_plan`, never `held_insufficient_credits`

### `worker_jobs`

Use the database-schema table shape as the canonical base because it is fully specified. Create these columns explicitly:

- `id`
- `job_type`
- `idempotency_key`
- `status`
- `priority`
- `run_after`
- `target_table`
- `target_id`
- `teacher_id`
- `student_id`
- `batch_id`
- `assignment_delivery_id`
- `batch_processing_run_id`
- `answer_upload_id`
- `attempt_count`
- `max_attempts`
- `claimed_by`
- `claimed_at`
- `last_error_code`
- `last_error_message`
- `dead_lettered_at`
- `created_at`
- `updated_at`

Add these columns to satisfy the Block 09 queue sketch and same-transaction correlation needs:

- `queue_name text not null`
- `payload jsonb not null default '{}'::jsonb`
- `correlation_id text`
- `pgmq_msg_id bigint`

Status set:

- `pending`
- `queued`
- `running`
- `retry_wait`
- `succeeded`
- `dead_letter`
- `cancelled`

`run_after` is the canonical equivalent of the build-order's `next_run_at`.

### `delivery_grading_snapshot` `[INFERRED]`

Create:

- `assignment_delivery_id uuid primary key references public.assignment_deliveries(id) on delete restrict`
- `schema_version integer not null`
- `per_question jsonb not null`
- `captured_at timestamptz not null default now()`

`per_question` must store objects shaped like:

```json
[
  { "question_number": "1", "mark_scheme_text": "..." }
]
```

Why this is the minimum:

- later build-order blocks explicitly depend on `schema_version`
- later build-order blocks explicitly depend on `per_question[{ question_number, mark_scheme_text }]`
- PK on delivery enforces the documented 1:1 snapshot

### `push_tokens` `[INFERRED]`

Create:

- `id uuid primary key default gen_random_uuid()`
- `user_id uuid not null references auth.users(id) on delete cascade`
- `expo_push_token text not null`
- `platform text not null`
- `app_version text not null`
- `last_seen_at timestamptz`
- `created_at timestamptz not null default now()`
- `updated_at timestamptz not null default now()`

Constraints:

- `platform in ('android', 'ios')`
- unique `(user_id, expo_push_token)`

Why this is the minimum:

- Block 38's request shape explicitly names `expo_push_token`, `platform`, and `app_version`
- no earlier Block 09 behavior depends on any richer token-management model

### `idempotency_keys` `[INFERRED]`

Create:

- `scope text not null`
- `idempotency_key text not null`
- `request_hash text not null`
- `response_status integer`
- `response_body jsonb`
- `resource_type text`
- `resource_id uuid`
- `status text not null`
- `created_at timestamptz not null default now()`
- `expires_at timestamptz not null`

Constraints:

- primary key `(scope, idempotency_key)`
- `status in ('in_flight', 'succeeded', 'failed')`
- index on `expires_at`

Why this is the minimum:

- API conventions explicitly require storing `(endpoint, idempotency_key)` for 24h and replaying the cached response
- `request_hash` prevents accidental reuse with a mismatched request body

## Critical invariants

### Submissions

- unique `(student_id, assignment_delivery_id)` on `submissions`
- unique `(submission_id, assignment_question_id)` on `submission_answers`
- partial unique one current upload per `submission_answer_id`
- unique `(answer_upload_id, page_order)` on `answer_upload_images`
- `locked_at is not null` only when submission status is `locked_for_processing` or `results_ready`
- `missed_not_submitted` must not receive `locked_at`

### Grading

- unique `answer_upload_id` on `grade_results`
- `results_released_at` only after parent submission is `results_ready`
- `input_unreadable` consumes credit
- `system_failure` does not consume credit
- deleting a `grade_results` row must delete the paired internal row

### Processing

- one run row per `assignment_delivery_id`
- `pending_count >= 0`
- held precedence must prefer `held_inactive_plan`
- queue message send, ledger insert, idempotency check, and credit spend must be one transaction
- repeated calls with the same `worker_jobs.idempotency_key` must not double-spend credits or enqueue a second message

### Billing and payments

- credit spend order: included lots first, then earliest-expiring topups, then `created_at asc`, then `id asc`
- no spend while teacher plan inactive
- unique spend per `(batch_processing_run_id, answer_upload_id)` where transaction type is `spend`
- validate payment webhook signature before deriving idempotency key or inserting `payment_webhook_events`
- exactly one `fulfillments` row per `purchase_order_id`
- `payment_refunds` and `admin_audit_logs` are append-only

### Notifications and admin

- notification metadata may contain only:
  - `type`
  - `target_table`
  - `target_id`
  - `secondary_target_id`
- no names, marks, feedback, payment details, file paths, or provider/debug payloads in notification JSON

## Smoke test

`packages/db/tests/smoke-09.mjs` must prove all of the following:

1. Transactional enqueue success:
   - the helper inserts a unique `worker_jobs` row before any credit mutation
   - one successful enqueue path creates exactly one `credit_transactions` row
   - exactly one `worker_jobs` row
   - exactly one PGMQ message
   - the ledger row stores the returned `pgmq_msg_id`
2. Transactional enqueue rollback:
   - forcing the enqueue helper to fail leaves `credit_lots`, `credit_transactions`, and `worker_jobs` unchanged
3. Transactional enqueue idempotency:
   - calling the helper twice with the same `worker_jobs.idempotency_key` creates no second credit transaction
   - the second call does not decrement `credit_lots.remaining_amount`
   - the second call does not enqueue a second PGMQ message
4. `grade_results` split:
   - the four moved fields do not exist on `grade_results`
   - inserting a `grade_results` row plus paired internal row succeeds
   - deleting the public row cascades to `grade_results_internal`
5. `batch_processing_runs` constraints:
   - `pending_count = -1` is rejected
   - any duplicate row for one `assignment_delivery_id` is rejected
6. `delivery_grading_snapshot` contract:
   - `schema_version = 1` plus one `per_question` object round-trips
   - missing `schema_version` is rejected
7. `idempotency_keys`:
   - duplicate `(scope, idempotency_key)` is rejected
   - one row can move from `in_flight` to `succeeded`
8. Submission status enum:
   - each of the six valid statuses inserts successfully
   - one invalid status is rejected
9. Queue bootstrap:
   - `pgmq` exists
   - all four queues exist
10. Generated DB types still compile

## Validation commands

```powershell
pnpm db:start
pnpm exec supabase db reset --workdir .
pnpm migrate
pnpm db:types
pnpm --filter @bujhchi/db typecheck
node packages/db/tests/smoke-09.mjs
```

## Stop conditions

- any migration outside the allowed path set needs editing
- any inferred table needs extra product behavior not grounded in the current design set
- the queue + ledger + credit spend path cannot be kept transactional inside SQL
- fresh `supabase db reset` fails
- generated types fail to compile
- the smoke test cannot prove every must-prove condition above
- implementation pressure pushes runtime/API/RLS work into Block 09
