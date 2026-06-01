# Block 22 - Publish Delivery + Create Submission Slots - Mini-Spec

owner: Monir
mode: 🔴 Rigorous
depends_on: Block 21 (teacher confirms questions), Block 18 (late-join backfill lock/idempotency patterns), Block 11 (assignment/submission RLS and invariants)
last_planned: 2026-06-02
status: committed (`e0ea504`)

> Block 22 publishes an already-confirmed assignment to one batch and creates empty submission slots for active accepted enrollments in that batch. It writes the student-safe delivery snapshot and the teacher/worker-only grading snapshot atomically. It does not grade answers, spend credits, upload answer images, create student dashboard UI, re-run extraction, or expose mark schemes to students.

---

## 0. Boundary Decisions

### Decision A - assignment readiness uses `ready`

The assignment must have `assignments.status = 'ready'` and `assignments.extraction_status = 'confirmed'`. The build-order shorthand `ready_to_deliver` is not a database value and must not be introduced.

### Decision B - delivery openness uses `published`

The delivery row created by this block uses `assignment_deliveries.status = 'published'`. The schema has no `open` status. Block 18 already interprets "open for late join" as `status = 'published' AND deadline > now()`.

### Decision C - zero active enrollments is allowed

Publishing to an active batch with no active enrollments creates the delivery and both snapshots, returns `submissions_created = 0`, and creates no submission rows. This is not an error because Block 18 backfills future accepted students for published, future-deadline deliveries.

### Decision D - one path creates all rows

The only mutating path is a SECURITY DEFINER RPC, `public.teacher_deliver_assignment(...)`, called by `POST /api/v1/assignments/:id/deliver`. Normal clients keep raw table RLS hard-deny for direct writes to `assignment_deliveries`, `delivery_grading_snapshot`, `submissions`, and `submission_answers`.

### Decision E - idempotency and duplicate delivery are distinct

`Idempotency-Key` is required. Same-key replay returns the cached response. A new key for an assignment already delivered to the same batch returns a clean `409 DELIVERY_ALREADY_EXISTS`. Delivery to a different active batch is allowed and creates a separate delivery because the existing schema allows one delivery per `(assignment_id, batch_id)`.

### Decision F - publish lock posture

Block 18's `private.lock_assignment_delivery(uuid)` requires an existing delivery id, so it cannot be the first publish lock. Block 22 uses an assignment-batch transaction-scoped advisory lock before insert with a distinct namespace: `pg_advisory_xact_lock(170742114, hashtext(p_assignment_id::text || ':' || p_batch_id::text))`. This must not reuse Block 18's namespace `170742113`. The `UNIQUE (assignment_id, batch_id)` constraint and `ON CONFLICT DO NOTHING` remain structural idempotency backstops. Once the delivery id exists, Block 18 backfill can use `private.lock_assignment_delivery(uuid)` for late-join slot creation.

### Decision G - snapshot shape backstop is RPC + tests, not a DB CHECK

`assignment_deliveries.questions_snapshot` intentionally remains flexible JSONB because existing Block 12/18 fixtures and compatibility paths still support legacy top-level arrays. Block 22 must write only object-form `{schema_version: 1, questions, total_max_marks}` through the RPC, and tests must assert that shape. Adding a strict DB CHECK would break the legacy compatibility surface and requires Monir approval outside this block.

### Decision H - close the assignment-question insert/delete immutability gap

Migration 020 must add a trigger to block `INSERT` and `DELETE` on `assignment_questions` after an assignment has any delivery. Block 11/19 currently block updates after delivery, but Block 21 confirm replaces questions with `DELETE` + `INSERT`; Block 22 activates a race where that replacement must fail after delivery exists, especially for zero-enrollment deliveries with no `submission_answers` FK backstop. This trigger fires for all deletes, including cascaded parent-assignment deletes after delivery; delivered assignment content is immutable in V1. This trigger is in scope because it preserves Block 22 publish safety without adding tables or columns.

---

## 1. Problem Statement

Teachers need a safe publish operation that turns confirmed assignment content into a concrete batch delivery. The operation must freeze student-safe question content, preserve mark schemes for worker/teacher grading only, and pre-create empty slots so each active student in the target batch has one `submissions` row and one `submission_answers` row per selected question.

This is a high-risk backend/API block because it crosses assignment ownership, batch ownership, RLS-hard-denied tables, worker-only mark-scheme storage, and multi-row fan-out under retries.

---

## 2. Allowed Paths

Implementation may create or edit only:

```text
docs/workflows/block-22-publish-delivery-create-submission-slots-mini-spec.md
docs/release-readiness/block-22.md
supabase/migrations/020_assignment_deliver.sql
packages/contracts/src/assignments.ts
packages/db/src/types.ts
packages/db/README.md
apps/web/src/app/api/v1/assignments/[id]/deliver/route.ts
apps/web/src/lib/assignments/deliver.ts
apps/web/src/lib/assignments/deliver-rpc.ts
apps/web/tests/assignments.test.ts
docs/ai/block-status.md
docs/ai/compass/assignments.md
docs/ai/compass/submissions.md
docs/ai/compass/classrooms.md
docs/ai/consumer-registry.yaml
AGENTS.md
```

Allowed dependencies:

- `@bujhchi/contracts` for request/response schemas and snapshot types.
- `@bujhchi/db` for generated DB types in app/test code.
- Existing web API helpers under `apps/web/src/lib/api/`.
- Existing assignment ownership/auth helpers where they already match the app pattern.
- Existing DB helpers `private.current_teacher_id()`, `private.teacher_has_active_plan(uuid)`, and owner/invariant triggers as DB backstops.

Forbidden dependencies:

- `@bujhchi/integrations`, grading runtime internals, storage SDKs, processing worker code, notification worker code, and credit/payment code.
- Any client-side direct table write path.
- Any import from `reference/`.

Stop and ask Monir if implementation needs a file outside this list, if a new table/column is required, if a strict `questions_snapshot` CHECK is needed despite legacy-array compatibility, or if `questions_snapshot` cannot be kept student-safe without widening the schema.

---

## 3. Explicit Non-Goals

- Do not grade answers, enqueue grading, create processing runs, or spend teacher credits.
- Do not upload answer images or create answer upload/finalize APIs.
- Do not build student dashboard, student question view, or any delivery read UI/API.
- Do not expose `rubric_notes`, `mark_scheme_text`, mark-scheme PDFs, or mark-scheme storage paths to students.
- Do not re-run extraction or modify Block 20/21 extraction/confirmation behavior.
- Do not create Block 23+ behavior, notifications, deadline close/auto-submit, or delivery_events queue behavior.
- Do not add `ready_to_deliver`, `open`, or any new status value.
- Do not mutate assignment questions after a delivery exists.

---

## 4. Public Surfaces

### `POST /api/v1/assignments/:id/deliver`

Teacher Bearer auth. Active plan required. `Idempotency-Key` required. JSON fields are snake_case.

Request:

```ts
interface DeliverAssignmentRequest {
  assignment_id: string; // UUID, must match path
  batch_id: string;      // UUID
  deadline: string;      // ISO 8601 UTC, strictly future
}
```

Response `200`:

```ts
interface DeliverAssignmentResponse {
  delivery_id: string;
  deadline: string;
  questions_snapshot: QuestionsSnapshot;
  submissions_created: number;
}
```

Standard headers:

- `X-Request-Id`
- `X-RateLimit-Limit`
- `X-RateLimit-Remaining`
- `X-RateLimit-Reset`
- `Retry-After` on 429 and in-flight idempotency responses

### Shared contracts

Add to `packages/contracts/src/assignments.ts`:

```ts
interface DeliveredQuestionSnapshot {
  display_order: number;
  question_number: string;
  question_text: string;
  max_marks: number;
}

interface QuestionsSnapshot {
  schema_version: 1;
  questions: DeliveredQuestionSnapshot[];
  total_max_marks: number;
}

interface DeliveryGradingQuestionSnapshot {
  question_number: string;
  mark_scheme_text: string;
}

interface DeliveryGradingSnapshot {
  schema_version: 1;
  per_question: DeliveryGradingQuestionSnapshot[];
}
```

`DeliveryGradingSnapshot` is a TypeScript contract only. The DB stores `schema_version` and `per_question` in `delivery_grading_snapshot`; it must not be returned from the publish API.

### RPC

Add `public.teacher_deliver_assignment(p_assignment_id uuid, p_batch_id uuid, p_deadline timestamptz)`.

Returns:

```sql
table (
  delivery_id uuid,
  deadline timestamptz,
  questions_snapshot jsonb,
  submissions_created integer
)
```

RPC requirements:

- `SECURITY DEFINER`
- `SET search_path = ''`
- fully schema-qualified object names
- `REVOKE ALL FROM public, anon`
- `GRANT EXECUTE TO authenticated`

---

## 5. DB / RLS / Queue / Storage Implications

Migration `020_assignment_deliver.sql` must add the publish RPC plus a narrow assignment-question insert/delete immutability trigger. It must not add new tables or columns unless Monir approves widening scope.

DB writes in the RPC:

- Insert one row in `assignment_deliveries`.
- Insert one row in `delivery_grading_snapshot`.
- Insert zero or more `submissions` rows for `enrollments.status = 'active'` in the batch.
- Insert zero or more `submission_answers` rows, one per submission per selected question.

DB fields:

- `assignment_deliveries.status = 'published'`
- `assignment_deliveries.published_at = now()`
- `assignment_deliveries.published_by_teacher_id = current teacher id`
- `assignment_deliveries.teacher_id` copied from the assignment/batch owner
- `assignment_deliveries.questions_snapshot` uses the object-form `QuestionsSnapshot`
- `assignment_deliveries.estimated_credit_usage` is left `NULL`
- `assignment_deliveries.actual_credits_consumed` uses the table default `0`
- All `class_diagnosis_*` columns are left `NULL` / default by Block 22
- `delivery_grading_snapshot.schema_version = 1`
- `delivery_grading_snapshot.per_question` contains mark scheme text
- `submissions.status = 'not_started'`
- `submission_answers.status = 'not_started'`

RLS:

- Raw table grants remain hard-denied for normal client writes.
- `delivery_grading_snapshot` remains service/admin-only through raw table access; no authenticated grant or student policy is added.
- Existing owner-column triggers from `011` and `012` are DB backstops for assignment/batch/submission integrity.
- Migration 020 closes the pre-existing post-delivery question replacement gap by blocking `assignment_questions` inserts and all deletes, including cascaded deletes, when the parent assignment already has any delivery.

Queue:

- No queue event is published by Block 22.
- `delivery_events`, processing runs, grading jobs, and notifications remain future blocks.
- `question_snapshot_hash`, `mark_scheme_hash`, and grading result fields are not populated by Block 22; those belong to later grading blocks.

Storage:

- No storage reads/writes or signed URLs are created.
- Mark-scheme storage paths must not appear in the request, response, logs, snapshots, or errors.

---

## 6. Security Concerns

- Mark-scheme confidentiality is the highest-risk invariant. `questions_snapshot` must not contain `rubric_notes`, `mark_scheme_text`, mark-scheme text, mark-scheme storage paths, or any object key from the mark-scheme bucket.
- The RPC must build `questions_snapshot` by explicit allowlist: `display_order`, `question_number`, `question_text`, and `max_marks` only.
- The RPC must build `delivery_grading_snapshot.per_question` from selected `assignment_questions.rubric_notes` only; this value must never be returned by the route.
- Cross-teacher publishing must fail closed: a teacher cannot deliver another teacher's assignment, cannot deliver to another teacher's batch, and cannot mix own assignment with another teacher's batch.
- No-plan teachers and inactive batches must be rejected before any rows are written.
- Errors must not leak SQL, trigger names, constraint names, RLS helper names, table names, storage paths, or mark-scheme content.
- The route must catch unexpected errors and return the standard `INTERNAL_ERROR` envelope.
- Idempotency replays must not re-run the RPC or create duplicate fan-out rows.
- The SECURITY DEFINER function must not use caller-controlled SQL identifiers or dynamic SQL.
- The RPC should set a local lock timeout, e.g. `SET LOCAL lock_timeout = '5s'`, before row/advisory locks. Lock timeout failures map to the generic safe `INTERNAL_ERROR` envelope unless a cleaner retryable code is added to the taxonomy before implementation.

---

## 7. Snapshot Contracts

### Student-safe `questions_snapshot`

Shape:

```json
{
  "schema_version": 1,
  "questions": [
    {
      "display_order": 1,
      "question_number": "1",
      "question_text": "Describe the force diagram.",
      "max_marks": 5
    }
  ],
  "total_max_marks": 5
}
```

Rules:

- Contains selected questions only: `assignment_questions.is_selected = true`.
- Ordered by `display_order ASC`.
- `total_max_marks` is the sum of selected `max_marks`, recomputed inside the RPC.
- Does not include `assignment_question_id`; Block 18 maps by `question_number`.
- `question_number` is the stable cross-block key for Block 18/23/27; `assignment_question_id` is deliberately absent from the student-safe snapshot.
- Does not include mark scheme text, rubric notes, mark-scheme paths, storage paths, internal row ids, draft extraction, or context document paths in this block.
- Must be frozen at publish and immutable afterward through existing Block 11 trigger.

### Teacher/worker-only `delivery_grading_snapshot`

DB rows:

```json
{
  "schema_version": 1,
  "per_question": [
    {
      "question_number": "1",
      "mark_scheme_text": "Award up to 5 marks..."
    }
  ]
}
```

Rules:

- `delivery_grading_snapshot.schema_version = 1`.
- `delivery_grading_snapshot.per_question` is an array ordered by `assignment_questions.display_order ASC`.
- Contains selected questions only.
- `mark_scheme_text` is copied from `assignment_questions.rubric_notes`.
- Never returned by `POST /deliver`.
- Normal authenticated clients retain no raw-table access.

---

## 8. Delivery Publish Contract

Preconditions:

- Caller is an authenticated active teacher.
- Caller has an active teacher plan.
- Assignment exists and belongs to caller.
- Assignment has `status = 'ready'`.
- Assignment has `extraction_status = 'confirmed'`.
- Selected questions exist.
- Every selected question has non-empty `question_text`, positive `max_marks`, and non-empty `rubric_notes`.
- Batch exists, belongs to caller, and has `status = 'active'`.
- Deadline is strictly in the future according to the database clock.
- No delivery exists for the same `(assignment_id, batch_id)`.

Postconditions:

- One published `assignment_deliveries` row exists for `(assignment_id, batch_id)`.
- One `delivery_grading_snapshot` row exists for the delivery.
- For every enrollment with `status = 'active'` in the locked active set read by the RPC, one `submissions` row exists for the delivery.
- For every created/existing submission for that locked active enrollment set, one `submission_answers` row exists for each selected question.
- Enrollments that become active after the RPC reads the active set are handled by Block 18 late-join backfill.
- Duplicate/retry/concurrent publish cannot create duplicate delivery, submissions, or answers.
- All mutations are committed together or none are committed.

---

## 9. Submission Slot Creation Contract

Enrollment source:

- `public.enrollments`
- same `batch_id`
- `status = 'active'`

Created submission:

- `student_id` from enrollment
- `assignment_delivery_id` from newly inserted delivery
- `teacher_id` and `batch_id` from delivery
- `status = 'not_started'`

Created answer slot:

- `submission_id` from the student's submission
- `assignment_question_id` from selected `assignment_questions.id`
- `teacher_id`, `batch_id`, and `student_id` copied from submission/enrollment
- `status = 'not_started'`
- `max_marks` from `assignment_questions.max_marks`

Idempotency backstops:

- `submissions_student_delivery_unique`
- `submission_answers_submission_question_unique`
- `ON CONFLICT DO NOTHING` for fan-out writes inside the RPC

---

## 10. Transactionality / Concurrency / Advisory Lock Posture

One RPC call equals one database transaction.

Implementation order:

1. Resolve `private.current_teacher_id()`.
2. Require `private.teacher_has_active_plan(v_teacher_id)`.
3. Lock the assignment row with `FOR UPDATE`.
4. Verify assignment ownership and confirmed-ready state.
5. Lock the target batch row with `FOR UPDATE`, then verify ownership and active state.
6. Acquire a transaction-scoped advisory lock for `(assignment_id, batch_id)` before checking existing delivery.
7. Re-check that no delivery exists for `(assignment_id, batch_id)`.
8. Load selected assignment questions ordered by `display_order`.
9. Build student-safe and grading snapshots by explicit allowlists.
10. Insert `assignment_deliveries`.
11. Insert `delivery_grading_snapshot`.
12. Read active enrollment rows for the batch with `FOR UPDATE`; this freezes the publish-time active set until the transaction commits.
13. Insert submissions for that locked active enrollment set.
14. Insert submission answers for selected questions.
15. Verify answer-slot counts match selected questions for every submission created by this publish. If any count differs, raise an exception so the whole transaction rolls back.
16. Return sanitized response fields.

Advisory lock:

- `private.lock_assignment_delivery(uuid)` is not usable before the delivery row exists.
- Block 22 must use `pg_advisory_xact_lock(170742114, hashtext(p_assignment_id::text || ':' || p_batch_id::text))` inside `teacher_deliver_assignment`.
- The `UNIQUE (assignment_id, batch_id)` constraint is still the hard backstop.
- Block 18 backfill remains safe after commit because it uses `private.lock_assignment_delivery(uuid)` and `ON CONFLICT DO NOTHING`.

Concurrent scenarios:

- Same idempotency key: app idempotency row returns in-flight or cached replay.
- Different keys, same assignment/batch: advisory lock serializes; loser returns `DELIVERY_ALREADY_EXISTS`.
- Batch archive racing publish: the batch row lock serializes the state transition; publish must see and preserve `status = 'active'` before insert.
- Enrollment removal racing publish: enrollment row locks freeze the active set read by the RPC. Newly active enrollments after the read are handled by Block 18 backfill; removals after publish are outside this block and future read surfaces must apply enrollment/access rules.
- Publish racing late-join backfill: backfill sees no delivery before commit or a complete published delivery after commit; structural idempotency prevents duplicates.

---

## 11. Idempotency / Retry Posture

HTTP idempotency:

- Scope: `POST:/api/v1/assignments/{assignment_id}/deliver`.
- Request hash is the canonical JSON body as implemented by existing `hashRequestBody()`: sorted object keys, arrays preserved in order, `JSON.stringify()` output with no insignificant whitespace, hashed as UTF-8 bytes.
- Missing/invalid `Idempotency-Key` returns `400 IDEMPOTENCY_KEY_REQUIRED`.
- Same key and same body replays cached terminal response.
- Same key and different body returns `422 IDEMPOTENCY_KEY_REUSED`.
- Same key in flight returns `409 IDEMPOTENCY_IN_PROGRESS`.

DB idempotency:

- Unique delivery per `(assignment_id, batch_id)`.
- Unique submission per `(student_id, assignment_delivery_id)`.
- Unique answer per `(submission_id, assignment_question_id)`.
- All fan-out writes are inside one transaction.

Retry behavior:

- Safe retry with the same key returns the original response.
- Safe retry with a new key after success returns `DELIVERY_ALREADY_EXISTS`.
- Retry after transient `INTERNAL_ERROR` with no commit can succeed with a fresh key.
- No partial rows should exist after a thrown RPC error.

---

## 12. Failure Taxonomy

| Error code | HTTP | caller_fault | retryable | Behavioral meaning | Do not leak |
|---|---:|---:|---:|---|---|
| `VALIDATION_FAILED` | 400 | yes | no | Body is malformed, has invalid UUIDs, invalid deadline string, or `assignment_id` does not match the path. | Zod internals, SQL columns |
| `DEADLINE_IN_PAST` | 422 | yes | no | Deadline is not strictly in the future. | Server clock internals |
| `UNAUTHORIZED` | 401 | yes | no | Missing or invalid Bearer token. | Token internals |
| `FORBIDDEN` | 403 | yes | no | Caller is not an allowed teacher or the teacher has no active plan. | RLS helper names, teacher ids |
| `ASSIGNMENT_NOT_FOUND` | 404 | yes | no | Assignment is missing or not owned by caller. | Whether another teacher owns it |
| `BATCH_NOT_FOUND` | 404 | yes | no | Batch is missing, not owned by caller, or inactive. | Whether another teacher owns it |
| `ASSIGNMENT_NOT_CONFIRMED` | 422 | yes | no | Assignment is not `ready` + `confirmed`, has no selected questions, or a selected question lacks student text / mark scheme text. | `rubric_notes`, draft JSON, mark scheme text |
| `DELIVERY_ALREADY_EXISTS` | 409 | yes | no | This assignment already has a delivery for this batch. | Constraint names, internal delivery lookup |
| `IDEMPOTENCY_KEY_REQUIRED` | 400 | yes | no | Missing or invalid idempotency key. | Stored hash |
| `IDEMPOTENCY_KEY_REUSED` | 422 | yes | no | Idempotency key was reused with a different body. | Stored hash |
| `IDEMPOTENCY_IN_PROGRESS` | 409 | yes | yes | Same request is currently in flight. | Lock internals |
| `RATE_LIMIT_EXCEEDED` | 429 | yes | yes | Too many publish requests. | Limiter internals |
| `INTERNAL_ERROR` | 500 | no | yes | Unexpected failure; no partial publish should persist. | SQLSTATE, stack trace, table names, trigger names, storage paths, mark scheme text |

Route error mapping must translate known RPC messages into these codes without returning raw SQL messages.

---

## 13. Behavioral Test Plan

Visible tests belong in `apps/web/tests/assignments.test.ts` unless implementation makes a dedicated assignment delivery test file necessary and the allowed paths are amended.

Required behavioral chains:

1. Successful publish creates one delivery, a student-safe snapshot, grading snapshot, submissions, and submission answers.
   - Given a confirmed-ready assignment with two selected questions and one unselected question, an active teacher plan, an active batch, and active enrollments.
   - When `POST /api/v1/assignments/:id/deliver` succeeds.
   - Then the response has one delivery id, object-form `questions_snapshot`, `questions_snapshot.schema_version = 1`, selected-question count only, and `submissions_created` equal to active enrollment count.
   - Then service-role reads show one delivery, one grading snapshot, one submission per active enrollment, and answers for selected questions only.
   - Then the delivery has `published_at` set, `published_by_teacher_id` equal to the caller teacher id, `estimated_credit_usage = null`, `actual_credits_consumed = 0`, and no `batch_processing_runs` row.
   - Then `delivery_grading_snapshot.schema_version = 1` and every `submission_answers.max_marks` equals its selected `assignment_questions.max_marks`.

2. Mark scheme is split correctly.
   - Given selected questions with `rubric_notes`.
   - When publish succeeds.
   - Then `delivery_grading_snapshot.per_question` contains mark scheme text for selected questions.
   - Then `assignment_deliveries.questions_snapshot` and the HTTP response contain no `rubric_notes`, no `mark_scheme_text`, no mark-scheme text, no mark-scheme storage path, no `context_document`, no `question_context`, and no storage path key.

3. Unselected questions are excluded.
   - Given one selected and one unselected confirmed question.
   - When publish succeeds.
   - Then `questions_snapshot.total_max_marks` equals selected marks only.
   - Then there are no answer slots for the unselected question.

4. Idempotency replay creates no duplicates.
   - Given a valid publish request.
   - When the same request is sent twice with the same `Idempotency-Key`.
   - Then both responses have the same `delivery_id`.
   - Then service-role counts show one delivery, one grading snapshot, no duplicate submissions, and no duplicate answers.

5. Idempotency key reuse with a different body is rejected.
   - Given a valid publish request with key `K`.
   - When key `K` is reused with a different body, such as a different `batch_id` or deadline.
   - Then the API returns `422 IDEMPOTENCY_KEY_REUSED`.
   - Then service-role counts show no delivery was created for the second body.

6. Same-key concurrent publish is in-flight safe.
   - Given two concurrent requests with the same valid body and same `Idempotency-Key`.
   - When they race.
   - Then one request succeeds or completes first, and the other returns either the cached success or `409 IDEMPOTENCY_IN_PROGRESS`.
   - Then service-role counts show one delivery and no duplicate slots.

7. Duplicate publish with a different key is cleanly rejected.
   - Given a successful publish.
   - When the same assignment/batch is published with a different `Idempotency-Key`.
   - Then the API returns `409 DELIVERY_ALREADY_EXISTS`.
   - Then counts remain unchanged.

8. Concurrent duplicate publish creates no duplicates.
   - Given one confirmed assignment and active batch.
   - When two different-key publish requests race for the same assignment/batch.
   - Then at most one succeeds and the other returns `409 DELIVERY_ALREADY_EXISTS`.
   - Then service-role counts show exactly one delivery and no duplicate slots.

9. No accepted enrollments behavior.
   - Given an active batch with zero active enrollments.
   - When publish succeeds.
   - Then `submissions_created = 0`, delivery and snapshots exist, and no submission rows exist.
   - Then a second publish with a different key returns `409 DELIVERY_ALREADY_EXISTS`.

10. Auth and ownership matrix.
   - Unauthenticated caller returns `401`.
   - Student caller returns `403`.
   - No-plan teacher returns `403`.
   - Wrong assignment teacher returns `404 ASSIGNMENT_NOT_FOUND`.
   - Wrong batch teacher or inactive batch returns `404 BATCH_NOT_FOUND`.
   - Each rejection is followed by service-role counts showing no delivery was created.

11. Assignment state gates.
   - Draft / extracted-only / unconfirmed assignment returns `422 ASSIGNMENT_NOT_CONFIRMED`.
   - Assignment with selected question missing `question_text` or `rubric_notes` returns `422 ASSIGNMENT_NOT_CONFIRMED`.
   - After confirming properly, the same teacher can publish successfully.

12. Different batch behavior.
    - Given one assignment and two active batches owned by the teacher.
    - When publishing to batch A succeeds and publishing to batch B succeeds with a different key.
    - Then there are two deliveries with distinct ids and independent submission slots.
    - Then re-publishing to either same batch returns `409`.

13. Deadline validation.
    - Past or invalid deadline returns `422 DEADLINE_IN_PAST` or `400 VALIDATION_FAILED`.
    - A subsequent valid future deadline request succeeds.

14. Path/body assignment mismatch.
    - Given a valid teacher and confirmed assignment.
    - When the path assignment id and body `assignment_id` differ.
    - Then the API returns `400 VALIDATION_FAILED`.
    - Then service-role counts show no delivery or slots were created.

15. Rate limiting uses the standard envelope.
    - Given repeated publish requests beyond the per-IP limit.
    - When the limit is exceeded.
    - Then the API returns `429 RATE_LIMIT_EXCEEDED` with rate-limit headers and no raw internals.
    - Shared rate-limit infrastructure coverage can satisfy this chain if a direct Block 22 stress test would be flaky; document the chosen coverage.

16. Raw table RLS remains hard-denied.
    - Authenticated teacher/student clients cannot directly insert deliveries, delivery grading snapshots, submissions, or answers.
    - Teacher and student clients cannot select rows from `delivery_grading_snapshot`.
    - Anonymous clients cannot invoke the `teacher_deliver_assignment` RPC directly; the response must not be a raw SQL permission leak.

17. Post-delivery assignment-question replacement is blocked.
    - Given a published delivery.
    - When a service/teacher path attempts to delete or insert `assignment_questions` for the delivered assignment.
    - Then the DB rejects the mutation.
    - Then the existing delivery snapshots and answer slots remain unchanged.

18. Error hygiene.
    - Known failure responses use the standard envelope.
    - Failure messages do not contain SQL, constraint names, storage paths, `rubric_notes`, or mark scheme text.

Hidden-test planning:

- Ask GLM through OpenCode, if available, for a read-only hidden-test proposal based on this public spec and test plan only.
- Do not show Codex hidden test code or exact hidden assertions.
- If GLM is unavailable, document the tool failure and rely on the visible behavioral tests above plus Kimi review.

---

## 14. Validation Commands

PowerShell from `D:\bujhchi`:

```powershell
pnpm exec supabase db reset --workdir .
pnpm db:types
pnpm --filter @bujhchi/db typecheck
pnpm rls:11

$status = pnpm exec supabase status -o json | ConvertFrom-Json
$env:SUPABASE_SERVICE_ROLE_KEY = $status.SERVICE_ROLE_KEY
$env:SUPABASE_ANON_KEY = $status.ANON_KEY
$env:NEXT_PUBLIC_SUPABASE_URL = $status.API_URL
$env:NEXT_PUBLIC_SUPABASE_ANON_KEY = $status.ANON_KEY

pnpm --filter apps-web test
pnpm --filter apps-worker test
pnpm typecheck
pnpm test
pnpm check:docs
git diff --check
```

If Docker or local Supabase is unavailable, record exactly which Supabase-backed commands could not run and why. Do not claim the block is validated without those gaps.

---

## 15. Acceptance Criteria

- Mini-spec exists and passes Kimi adversarial spec audit with no unresolved critical findings.
- `POST /api/v1/assignments/:id/deliver` validates request body, auth, active plan, ownership, assignment state, batch state, deadline, idempotency, and rate limit.
- RPC publishes delivery and creates grading snapshot, submissions, and answer slots atomically.
- Student-safe `questions_snapshot` contains only selected question display data and total marks.
- Student-safe `questions_snapshot.schema_version` and `delivery_grading_snapshot.schema_version` are both `1`.
- `delivery_grading_snapshot` contains mark scheme text and remains inaccessible to normal clients.
- Duplicate, replayed, and concurrent publishes cannot create duplicate deliveries, submissions, or answers.
- No accepted enrollments case is explicitly tested and succeeds with zero slots.
- Delivery to a different active owned batch is explicitly tested and allowed.
- Raw table RLS hard-deny behavior is preserved.
- Post-delivery `assignment_questions` insert/delete mutations are blocked by migration 020.
- Errors use the standard envelope and do not leak SQL, internal constraints, storage paths, or mark schemes.
- Kimi liveness review passes before safety review.
- Kimi safety review has no unresolved critical findings.
- Validation commands pass or any skipped commands are explicitly justified.
- Docs and consumer registry are updated after implementation is accepted.
- No git commit is made until Monir explicitly approves.

---

## 16. Docs / Registry Updates Required

After implementation and review acceptance:

- `AGENTS.md` - current state: Block 22 validated/complete; Block 23 next.
- `docs/ai/block-status.md` - Block 22 key output and status; add migration `020_assignment_deliver.sql` to functions/triggers navigation, not the table reference because it should not create tables.
- `docs/ai/compass/assignments.md` - deliver endpoint, RPC, snapshot contracts, publish status, and mark-scheme split.
- `docs/ai/compass/submissions.md` - publish-time creation of `not_started` submissions and answers, idempotency, selected-question-only slots.
- `docs/ai/compass/classrooms.md` - publish consumes active enrollments in active owned batches.
- `docs/ai/consumer-registry.yaml` - new API, RPC, parser/types, and Block 22 producers/consumers.
- `packages/db/README.md` - migration 020 entry.
- `docs/release-readiness/block-22.md` - high-risk checklist for RLS/mark-scheme/multi-table state.

The requested `docs/ai/compass/processing.md` does not exist at planning time. Do not create it just to satisfy a stale instruction unless implementation adds a real processing-module surface and Monir approves that docs-scope expansion.
