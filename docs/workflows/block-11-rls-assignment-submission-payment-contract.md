# Block 11 — RLS Assignment, Submission, Processing, Payment Contract

Date: 2026-05-31

Mode: Rigorous

## Outcome

Block 11 implements the current-schema raw-table RLS contract for assignment, submission, processing, payment, notification, push token, idempotency, and audit tables.

This block does not implement future sanitized student/teacher result surfaces. Those names are reserved in docs and helper functions only. Result screens and delivery views must come through deliberate API/RPC surfaces in later blocks.

## Migrations

- `supabase/migrations/011_rls_assignments.sql`
- `supabase/migrations/012_rls_submissions_processing.sql`
- `supabase/migrations/013_rls_payments_notify_admin.sql`

## Raw Table Policy Shape

- `assignments`, `assignment_questions`, `assignment_deliveries`: admin support select only; normal teacher/student direct table access denied.
- `delivery_grading_snapshot`: no authenticated grants; service/worker only.
- `submissions`: own student select; own active-plan teacher select; admin select.
- `answer_uploads`: own student select; own active-plan teacher select; admin select. Authenticated grants are column-limited to upload identity/timestamps; diagnostic columns such as `outcome_type`, `outcome_message`, and `grading_error` stay service-only until a sanitized API deliberately exposes them.
- `submission_answers`, `answer_upload_images`, `grade_results`: admin select only in raw table form.
- `grade_results_internal`: no authenticated grants; service/worker only.
- `batch_processing_runs`: own teacher select even after plan expiry; admin select.
- `worker_jobs`, `ai_provider_calls`: admin select only.
- `teacher_plan_periods`, `credit_lots`, `credit_transactions`: own teacher select; admin select.
- `purchase_orders`, `payment_attempts`, `fulfillments`, `payment_refunds`: admin select only.
- `payment_webhook_events`, `idempotency_keys`: no authenticated grants; API/service only.
- `notifications`: active owner read and `read_at` update only; admin select.
- `push_tokens`: active owner insert/select/update/delete; admin select.
- `admin_audit_logs`: admin select only.

## Invariants Added

- Delivered assignment content and selected question content are immutable.
- Published delivery `questions_snapshot` is immutable.
- Assignment delivery owner columns must match assignment and batch ownership.
- Submission, answer, upload, upload image, and grade result denormalized owner columns must match parent rows.
- `answer_upload_images.storage_path` and `sha256` are immutable.
- Fulfillment source payment attempt must match the paid purchase order.
- Client notification updates are `read_at`-only.
- Client push token identity fields are service-only.

## Validation

Primary executable: `packages/db/tests/rls-11.mjs`

The suite uses real Supabase Auth JWT clients and checks:

- student cannot read another student's uploads/results
- student cannot read raw `grade_results` before or after backend release
- teacher cannot read another teacher's submission or run
- expired teacher can read own run/plan but not own submissions, raw grade results, raw evidence, or class diagnosis raw table
- no authenticated client can insert paid purchase orders directly
- student cannot read payment tables
- push tokens are owner-scoped
- notifications are owner-scoped and read-at-only
- service-side owner-drift and premature release invariants fail closed
- assignment/delivery immutability, image evidence immutability, and fulfillment paid-attempt invariants fail closed
- anonymous and revoked admin users see no protected raw rows
