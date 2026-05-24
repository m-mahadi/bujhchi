# Bujhchi - Supabase RLS Design

## Purpose

This note defines the detailed Row Level Security design for the first Bujhchi implementation on Supabase/PostgreSQL.

It turns the earlier schema-level RLS summary into policy intent, helper-function requirements, storage access rules, service-role boundaries, and schema/index changes needed before implementation.

The design protects the core product truths already decided:

- teachers see classroom data only for their own batches;
- students are global accounts, not owned by teachers;
- teacher-assignment work is visible to the teacher who owned the batch where the work happened;
- student self-practice is private unless the student explicitly shares it;
- shared self-practice remains separate from teacher assignment analytics;
- money, credits, grading, fulfillment, and admin actions are backend-controlled operations;
- sensitive files are not exposed through broad Storage policies.

---

## Locked decisions

These decisions were made before writing this detailed RLS design.

1. **Denormalize hot ownership columns for safer and faster RLS.**
   - Add direct `teacher_id`, `batch_id`, and/or `student_id` columns on hot child tables where deep joins would otherwise appear in policies.
   - Enforce copied ownership with triggers or service-role writes.

2. **Use signed URLs for sensitive file viewing.**
   - Database rows store storage paths.
   - Backend functions verify database authorization first, then issue short-lived signed URLs.
   - Do not rely on deep Storage RLS joins for teacher access to student answer images.

3. **Teachers keep historical read access to assignment work from their own batches.**
   - If a student leaves a batch, the teacher still sees historical submissions/results from that batch.
   - Leaving stops future assignment participation/backfill.

4. **Self-practice sharing is limited to connected teachers in V1.**
   - A student can share a self-practice result only with a teacher they have or had a batch relationship with.
   - Shared self-practice remains revocable and separate from batch analytics.

5. **Use one broad admin role in V1.**
   - `is_admin()` is broad for support/admin read access.
   - Admin mutations still go through audited backend functions.

6. **Use a hybrid write model.**
   - Remaining low-risk, owner-scoped user actions may be direct client writes protected by RLS and triggers.
   - Money, credits, grading, fulfillment, processing, deadline locks, and admin mutations are service-role-only.

7. **Expired teacher plans get minimal locked-state access, not analysis access.**
   - Expired teachers should see enough preserved-workspace context to renew.
   - They should not access Class Diagnosis, Batch Progress, Student Progress, Full Results, grade details, answer evidence, or analytics until the plan is active again.

8. **Student assignment viewing uses parsed question content first, with controlled QP PDF context when needed.**
   - Students primarily see the frozen `questions_snapshot` / rendered assignment view.
   - A side-by-side question-paper PDF viewer is allowed for delivered assignments, especially for diagrams and parsing issues.
   - Raw mark scheme PDFs stay hidden from students; feedback may include derived mark-scheme-based explanations.

9. **Teacher-visible student profiles are sanitized in V1.**
   - Teachers see student name plus batch/progress data only.
   - Teachers do not see student email, phone, trial usage, paper-pack state, private practice history, or global account metadata.

10. **Students cannot leave teacher batches themselves in V1.**
    - Students can request to join.
    - Teachers control accept/reject/mark-left roster changes.

11. **Late joiners are backfilled into still-open assignments automatically.**
    - The backend creates submission slots when an enrollment becomes active.
    - Only published/open deliveries whose deadline has not passed are backfilled.

12. **Student-visible grade results use a denormalized release marker.**
    - `grade_results` should carry `results_released_at` or equivalent.
    - Student RLS should check this marker, not rely on an expensive parent join.

13. **Self-practice answer images use a real table before August 2026.**
    - `self_practice_answer_images` is mandatory for the student-practice launch.
    - Do not rely on JSONB image paths for signed URL authorization.

14. **Assignment answer upload metadata is RPC/backend-only.**
    - Students initiate upload/replace actions from the app.
    - Backend verifies ownership/deadline/lock state and writes `answer_uploads` / `answer_upload_images`.

15. **Self-practice session creation is RPC/backend-only.**
    - Trial, paid, and admin-granted sessions are created through backend functions because they affect entitlements.

16. **Connected teacher means enrollment reached active at least once.**
    - `requested` and `rejected` enrollments do not qualify for self-practice sharing.
    - Current `active` and prior `left` relationships can qualify if the student was accepted before.

17. **Sensitive file viewing uses signed URLs in V1, with batch issuance where needed.**
    - Image-heavy pages may request multiple signed URLs in one backend call.
    - A streaming proxy can be reconsidered later if signed URL performance is not enough.

18. **Batch processing retries update the same run row in V1.**
    - `failed_system_error -> processing` should increment `retry_count` on the existing `batch_processing_runs` row.
    - A child attempt-history table can be added later if needed.

19. **Payment webhook idempotency keys must be defined per provider before implementation.**
    - SSLCOMMERZ and Apple IAP need explicit, documented formulas.
    - Webhooks and fulfillment remain service-only.

20. **Signed URL functions accept row IDs only, never raw paths.**
    - Callers pass database IDs such as `assignment_delivery_id`, `answer_upload_image_id`, or `self_practice_answer_image_id`.
    - Backend functions resolve the storage path only after database authorization succeeds.
    - Signed URL functions also assert that the stored path prefix matches the authorized database owner IDs.

21. **Mixed-sensitivity base tables are not normal client API surfaces.**
    - Use sanitized views/RPCs for assignments, deliveries, result details, payment history, evidence metadata, and locked-state screens.
    - Revoke direct `authenticated` grants on raw mixed-sensitivity tables where the client has a view/RPC replacement.

22. **`grade_results.results_released_at` must be invariant-protected.**
    - Keep the denormalized marker for fast student RLS.
    - A trigger/function must prevent it from being set unless the parent submission is `results_ready` and `submissions.results_ready_at` is set.
    - Release all grade rows for a submission atomically.

23. **Late-join backfill is part of enrollment activation, not a best-effort follow-up.**
    - Accept/reactivate enrollment through RPC or trigger-backed workflow.
    - Create eligible submission slots in the same transaction.
    - Never grant delivery visibility just because a student is now active in the batch.

24. **High-risk admin reads are audited.**
    - Admin evidence signed URLs are always logged.
    - Raw payment payload, webhook payload, raw model output, and sensitive file access must produce audit records.
    - Ordinary broad admin read remains acceptable in V1, but high-risk reads cannot be silent.

25. **Teacher/student accounts need a suspension kill switch.**
    - Bad-actor or safety incidents should not wait for plan/payment state.
    - Suspended users should lose normal app access and file URL issuance immediately.

26. **Sanitized surfaces use one of two explicit access patterns.**
    - `security_invoker = true` views are allowed only when the caller has real base-table `SELECT` grants and non-deny RLS on every table used by the view.
    - Hard-denied or mixed-sensitivity base tables use security-definer RPCs/views with explicit internal caller checks.
    - Do not put `using (false)` on a base table and then expect a `security_invoker` view over that table to work.

---

## RLS principles

### Deny by default

Every user-facing table should have RLS enabled.

Policies should be explicit per command:

- `SELECT`
- `INSERT`
- `UPDATE`
- `DELETE`

Do not use broad `FOR ALL` policies on important tables. They make it too easy to accidentally reuse a read condition as a write condition.

### No anonymous table access

V1 should not expose direct anonymous table policies.

Anonymous flows such as:

- batch join-code preview;
- external payer checkout page;
- public payment callback/webhook;

should be handled by Edge Functions or backend endpoints that perform narrow validation and return only the data needed for that screen.

### Separate base ownership from product-value views

Base-table RLS should protect ownership and prevent cross-user leakage.

Product-value surfaces should be exposed through views/RPCs that can enforce plan and column rules more precisely.

For teachers:

- active-plan teachers can access classroom intelligence views such as Class Diagnosis, Full Results, Student Progress, Batch Progress, grade details, and answer evidence;
- expired-plan teachers get only minimal locked-state views/RPCs, such as preserved batch names/counts, assignment counts, held-batch/payment state, renewal prompts, and billing history;
- expired-plan teachers should not receive raw result rows, diagnosis snapshots, grade details, answer image metadata, or analytics through normal client views.

This avoids two bad outcomes:

- broad base-table `SELECT` returning too much value after expiry;
- plan-gated base-table `SELECT` returning zero rows and making renewal/locked-state screens impossible.

### Use RLS for ownership, not state-machine correctness

RLS should answer:

> Is this authenticated user allowed to see or attempt this operation on this row?

It should not carry the whole workflow state machine.

State transitions such as:

- assignment publish;
- submission deadline lock;
- auto-submit at deadline;
- results release;
- credit spend;
- payment fulfillment;
- refund/revoke;
- trial conversion;
- paper-pack consumption;

should be enforced by service-role functions, security-definer RPCs, and triggers.

### Use triggers for immutability and copied ownership

Denormalized IDs are only safe if they cannot drift.

Use triggers or service-role-only insert paths to enforce:

- `submissions.teacher_id` and `submissions.batch_id` match the parent `assignment_delivery`;
- `submission_answers.teacher_id`, `batch_id`, and `student_id` match the parent `submission`;
- `answer_uploads.teacher_id`, `batch_id`, and `student_id` match the parent `submission_answer`;
- `answer_upload_images.teacher_id`, `batch_id`, and `student_id` match the parent `answer_upload`;
- `grade_results.teacher_id`, `batch_id`, and `student_id` match the parent `answer_upload`;
- denormalized owner columns are immutable after insert.

### Use service-role functions for critical writes

The client should never directly mutate:

- payment provider state;
- fulfillment state;
- credit balances or credit ledger;
- grading outcomes;
- batch processing state;
- class diagnosis snapshots;
- admin audit records;
- deadline lock/result-release transitions.
- assignment answer upload metadata;
- self-practice session creation;

The app may trigger these through backend/RPC actions, but the database write itself should be service-role or controlled security-definer code.

### Avoid RLS recursion

Do not call `current_teacher_id()` from a policy on `teachers`.

Do not call `current_student_id()` from a policy on `students`.

Do not call `is_admin()` from a policy on `admin_users` if it queries `admin_users` and would recurse.

Identity-table self-policies should use direct `auth.uid()` predicates.

---

## Schema prerequisites before policy implementation

The target schema in `11-database-schema.md` already reflects these RLS prerequisites. Treat this section as an implementation checklist for migrations/policies, not as a request to add new concepts beyond the schema doc.

### Confirm ownership columns on hot assignment tables

#### `submissions`

Target columns:

```sql
teacher_id uuid not null references teachers(id),
batch_id uuid not null references batches(id)
```

Copied from `assignment_deliveries` at insert time.

Indexes:

```sql
submissions(teacher_id, batch_id, status);
submissions(student_id, batch_id, status, created_at desc);
```

#### `submission_answers`

Target columns:

```sql
teacher_id uuid not null references teachers(id),
batch_id uuid not null references batches(id),
student_id uuid not null references students(id)
```

Copied from parent `submissions`.

Indexes:

```sql
submission_answers(teacher_id, batch_id, status);
submission_answers(student_id, status, created_at desc);
submission_answers(submission_id, status);
```

#### `answer_uploads`

Existing `student_id` is good. Target columns:

```sql
teacher_id uuid not null references teachers(id),
batch_id uuid not null references batches(id)
```

Copied from parent `submission_answers`.

Indexes:

```sql
answer_uploads(teacher_id, batch_id, created_at desc);
answer_uploads(student_id, created_at desc);
answer_uploads(submission_answer_id, is_current);
```

#### `answer_upload_images`

Existing `student_id` is good. Target columns:

```sql
teacher_id uuid not null references teachers(id),
batch_id uuid not null references batches(id)
```

Copied from parent `answer_uploads`.

Indexes:

```sql
answer_upload_images(teacher_id, batch_id, created_at desc);
answer_upload_images(student_id, created_at desc);
answer_upload_images(answer_upload_id, page_order);
```

#### `grade_results`

Target columns:

```sql
teacher_id uuid not null references teachers(id),
batch_id uuid not null references batches(id),
student_id uuid not null references students(id),
results_released_at timestamptz
```

Copied from parent `answer_uploads`.

`results_released_at` is set by the service role when the parent submission becomes `results_ready`. It is not a grading timestamp. It is the student-visibility release marker.

Invariant:

- `results_released_at` may be non-null only if the parent `submissions.status = 'results_ready'`;
- `results_released_at` may be non-null only if parent `submissions.results_ready_at is not null`;
- when set, it should usually equal the parent `submissions.results_ready_at`;
- service release code should set every grade row for the same submission in one transaction.
- once set, `results_released_at` is immutable in V1 except through an audited admin repair RPC.

Use a `BEFORE INSERT OR UPDATE` trigger or release RPC to enforce this invariant. Do not rely on application discipline alone; a grading job must not be able to insert a pre-released grade row accidentally.

Release RPC ordering:

1. lock the parent submission;
2. set `submissions.status = 'results_ready'` and `submissions.results_ready_at`;
3. then set `grade_results.results_released_at` for every grade row in that submission;
4. commit atomically.

Do not set `grade_results.results_released_at` before the parent submission row is in the released state, or the invariant trigger should reject the write.

Indexes:

```sql
grade_results(teacher_id, batch_id, created_at desc);
grade_results(student_id, results_released_at, created_at desc);
grade_results(answer_upload_id);
```

Student-visible grade-result views/RPCs must check:

```sql
student_id = private.current_student_id()
and results_released_at is not null
```

A simple `student_id = current_student_id()` policy would leak grading results before the full submission is ready.

#### `batch_processing_runs`

Target columns:

```sql
teacher_id uuid not null references teachers(id),
batch_id uuid not null references batches(id)
```

Copied from parent `assignment_deliveries`.

Indexes:

```sql
batch_processing_runs(teacher_id, status, created_at desc);
batch_processing_runs(assignment_delivery_id, created_at desc);
```

Retry rule:

- V1 retries update the same row from `failed_system_error` back to `processing`;
- increment `retry_count`;
- do not insert a second run row for ordinary retry.

### Confirm ownership columns on self-practice answer rows

#### `self_practice_answers`

Target column:

```sql
student_id uuid not null references students(id)
```

Copied from `self_practice_sessions`.

Index:

```sql
self_practice_answers(student_id, session_id, display_order);
```

### Confirm separate self-practice answer image table

The target schema uses `self_practice_answer_images` as a real table. The older JSONB-path idea is not part of the current target schema.

For signed URL authorization and consistent file metadata, this table must exist before the August 2026 student-practice launch:

```sql
self_practice_answer_images(
  id uuid primary key,
  self_practice_answer_id uuid not null references self_practice_answers(id),
  self_practice_session_id uuid not null references self_practice_sessions(id),
  student_id uuid not null references students(id),
  storage_path text not null,
  page_order integer not null,
  created_at timestamptz not null default now()
)
```

Indexes:

```sql
self_practice_answer_images(student_id, created_at desc);
self_practice_answer_images(self_practice_session_id, page_order);
unique(self_practice_answer_id, page_order);
```

Do not rely on JSONB image paths for V1 signed URL authorization.

If any prototype data was ever stored using JSONB image paths, treat that as a one-off historical migration. For the current schema, do not create or expose `self_practice_answers.image_storage_paths`.

Until `self_practice_answer_images` exists, self-practice image file access should not be considered implementation-ready.

Storage paths should still use strict path prefixes such as:

```text
students/{student_id}/self-practice/{session_id}/answers/{answer_id}/{page_order}.jpg
```

### Confirm result-share lookup indexes

For teacher access to shared self-practice:

```sql
result_shares(teacher_id, is_active, self_practice_session_id);
result_shares(self_practice_session_id, teacher_id, is_active);
result_shares(student_id, teacher_id, is_active);
```

Uniqueness:

```sql
unique(result_shares(student_id, self_practice_session_id, teacher_id));
```

This keeps revoke/reactivate behavior on one row and prevents duplicate active shares.

### Confirm connected-teacher lookup indexes

Sharing self-practice is limited to connected teachers.

A connected teacher means an enrollment in one of that teacher's batches reached `active` at least once. `requested` and `rejected` enrollments do not qualify.

`enrollments.joined_at` already exists in the base schema and is security-critical for this rule. It must be:

- set the first time an enrollment becomes `active`;
- never cleared after it has been set;
- immutable to clients and ordinary teacher/student flows.

Useful indexes:

```sql
enrollments(student_id, batch_id, status);
batches(id, teacher_id);
batches(teacher_id, id);
```

### Create sanitized client views/RPCs

RLS is row-level, not column-level. Before real user data exists, create sanitized surfaces for mixed-sensitivity tables.

Required V1 surfaces:

```text
teacher_assignment_list
teacher_delivery_navigation
teacher_batch_students
teacher_assignment_results
student_delivered_assignment
student_assignment_results
teacher_grade_result_details
student_grade_result_details
teacher_locked_workspace_summary
payment_receipt_summary
```

These surfaces should be implemented as either:

- **Pattern A: `security_invoker = true` views.** Use only when the caller already has real base-table `SELECT` grants and non-deny RLS policies on every table touched by the view. These views are for column shaping, not for bypassing a denied base table.
- **Pattern B: security-definer RPCs or locked-down security-definer views.** Use when the base table is hard-denied to normal clients, lives outside the exposed API surface, or contains mixed-sensitive columns that should not be queryable directly. Prefer RPCs for complex dashboards and sensitive data. The function/view must perform explicit caller authorization internally and return a narrow response.

Do not combine a deny-all base-table policy such as `using (false)` with a `security_invoker` view and expect the view to return rows. A `security_invoker` view still runs through the caller's base-table grants and RLS.

Pattern B ownership rule:

- Pattern B RPCs must be `SECURITY DEFINER`, owned by `postgres` or a dedicated trusted owner that can bypass RLS, and must set `search_path = ''`.
- Pattern B views, if used instead of RPCs, must be owned by `postgres` or a dedicated `BYPASSRLS` owner, and must keep `security_invoker = false` (the default).
- Do not create Pattern B views owned by `authenticated`, `anon`, or any role that is subject to the hard-deny base-table policy.
- Pattern B view bodies must schema-qualify every referenced object, such as `public.grade_results` and `private.current_student_id()`, because views cannot set `search_path`.

Do not expose raw mixed-sensitivity base tables directly through the client API if a user-facing view/RPC exists for that screen.

Default V1 mapping:

```text
teacher_assignment_list            Pattern B
teacher_delivery_navigation        Pattern B
teacher_batch_students             Pattern B
teacher_assignment_results         Pattern B
student_delivered_assignment       Pattern B
student_assignment_results         Pattern B
teacher_grade_result_details       Pattern B
student_grade_result_details       Pattern B
teacher_locked_workspace_summary   Pattern B
payment_receipt_summary            Pattern B
```

Pattern A can still be used later for simpler row-safe surfaces where the base table itself is safe to grant.

`teacher_batch_students` should expose only:

- `student_id`;
- `full_name`;
- batch/enrollment status;
- batch-specific progress/submission summaries.

It should not expose:

- email;
- phone;
- `has_used_trial`;
- paper packs;
- self-practice history;
- payment state;
- global account metadata.

Teacher/student grade-result views should expose only product-safe fields:

- marks;
- max marks;
- student-facing/teacher-facing feedback as appropriate;
- tags/problem areas;
- subpart breakdown;
- release state;
- evidence references that still require signed URL functions.

They should not expose:

- `raw_model_output`;
- `confidence_score`;
- `provider`;
- `provider_request_id`;
- `ai_provider_call_id`;
- `model_id`;
- `prompt_version`;
- `output_schema_version`;
- `grading_adapter_version`;
- `analytics_status`;
- `quality_flags`;
- `tag_normalization_version`;
- `question_snapshot_hash`;
- `mark_scheme_hash`;
- `input_image_hashes`;
- internal grading errors;
- provider/debug payloads.

### Confirm role-uniqueness guard

V1 does not allow one Supabase auth identity to be both teacher and student.

Enforce this with the mandatory `auth_user_roles` table from `11-database-schema.md`:

```sql
auth_user_roles(
  auth_user_id uuid primary key references auth.users(id),
  role text not null check (role in ('teacher', 'student', 'admin'))
)
```

Teacher/student/admin profile creation inserts the role row in the same transaction as the profile row. This table is the race-free uniqueness guard; cross-table triggers alone are not sufficient under parallel signup.

Add or confirm triggers/RPC checks so:

- inserting a teacher row requires an existing/new matching `auth_user_roles(role = 'teacher')`;
- inserting a student row requires an existing/new matching `auth_user_roles(role = 'student')`;
- changing role is admin/service-only and audited;
- admin overlap is blocked unless intentionally designed later.
- V1 admin disablement is handled by an audited super-admin/service path that sets `admin_users.status = 'revoked'` and `admin_users.revoked_at` (the row cannot be deleted because `admin_audit_logs.admin_user_id` is `ON DELETE RESTRICT`) and removes the matching `auth_user_roles(role = 'admin')` row in the same transaction.
- `admin_users` remains the source of truth for `is_admin()` checks; `auth_user_roles` is the global role-uniqueness guard and must stay in sync with `admin_users` active state.

RLS policy intent for `auth_user_roles`:

| Command | Policy intent |
|---|---|
| SELECT | User can read own role where `auth_user_id = auth.uid()`. Admin can read all. |
| INSERT | Service/signup RPC only. No direct client insert. |
| UPDATE | Service/admin only, audited. |
| DELETE | Service/admin only, audited. Prefer revoke/suspend flows over delete for normal users. |

Consistency invariant:

- `auth_user_roles(role = 'admin')` must exist if and only if the user has an active `admin_users` row;
- admin grant/revoke functions must update both tables atomically;
- tests should prove there is no stale admin role after admin revoke.

### Confirm account suspension fields

Use the simple status field on teacher and student profiles:

```sql
teachers(account_status text not null default 'active');
students(account_status text not null default 'active');
```

Allowed values for V1:

- `active`
- `suspended`

Identity helpers should return no active role for suspended users, or every user-facing policy/view/RPC should explicitly reject suspended profile rows.

Because `teachers` and `students` self-policies cannot safely call `current_teacher_id()` / `current_student_id()` without recursion, those policies must include `account_status = 'active'` directly for normal self `SELECT` and `UPDATE`.

Admin suspension/reactivation must be audited. Suspension should block:

- normal table/view/RPC access;
- signed URL issuance;
- signed upload URL issuance;
- payment/order creation.

---

## Helper functions

Put RLS helper functions in a non-exposed schema such as `private`.

Requirements:

- `SECURITY DEFINER`
- `STABLE` where possible
- owned by `postgres` or a trusted owner that bypasses table RLS
- safest pattern: `SET search_path = ''` and fully qualify all table/function references, such as `public.teachers`
- no dynamic SQL
- no user-controlled table names
- no recursion on the same table where the helper is used

Do not include `pg_temp` in helper `search_path`. Security-definer functions should avoid unqualified object names.

These requirements also apply to every client-facing Pattern B security-definer RPC/view, not only low-level helper functions. Any exposed security-definer function must clear `search_path`, fully qualify database objects, validate the caller explicitly, and return only the intended columns.

Use the `(select private.current_teacher_id())` style inside policies where practical so PostgreSQL can evaluate the helper once per statement.

### Identity helpers

```sql
private.current_teacher_id() returns uuid
```

Returns `teachers.id` for `auth.uid()` only when `teachers.account_status = 'active'`.

Do not use this helper in policies on `teachers`; use `auth_user_id = auth.uid()` there.

```sql
private.current_student_id() returns uuid
```

Returns `students.id` for `auth.uid()` only when `students.account_status = 'active'`.

Do not use this helper in policies on `students`; use `auth_user_id = auth.uid()` there.

```sql
private.is_admin() returns boolean
```

Returns whether `auth.uid()` exists in `admin_users` where `status = 'active'`. Revoked admins (`status = 'revoked'`) must fail this check even if their JWT is still valid.

Do not use this helper in policies on `admin_users` because it queries `admin_users` and can recurse. Admin self-policy on `admin_users` should use `auth_user_id = auth.uid()` directly.

### Plan/access helper

```sql
private.teacher_has_active_plan(p_teacher_id uuid) returns boolean
```

Returns true when the teacher has a current active plan period.

Use this to gate active teacher workspace operations and product-value views:

- creating batches;
- creating/editing assignments;
- publishing assignment deliveries;
- viewing teacher classroom dashboards/results.

Do not use this helper as a blanket predicate on every base-table `SELECT`. Expired-plan teachers need minimal locked-state access for renewal, but not access to analysis/result views.

In policies/views, call it as `(select private.teacher_has_active_plan(...))` where practical. For complex dashboard RPCs, prefer checking plan access once near the top of the RPC rather than re-evaluating the helper across every joined row.

### Batch/enrollment helpers

```sql
private.teacher_owns_batch(p_batch_id uuid) returns boolean
```

True if `batches.teacher_id = current_teacher_id()`.

```sql
private.student_is_or_was_in_batch(p_student_id uuid, p_batch_id uuid) returns boolean
```

True if the student has an enrollment row for the batch with status in:

- `active`
- `left`

Use for historical reads.

```sql
private.student_is_active_in_batch(p_student_id uuid, p_batch_id uuid) returns boolean
```

True only for `status = 'active'`.

Use for future work and late-join backfill.

```sql
private.student_connected_to_teacher(p_student_id uuid, p_teacher_id uuid) returns boolean
```

True if the student has or had a real accepted enrollment in any batch owned by that teacher.

The enrollment must have reached `active` at least once, proven by immutable `joined_at is not null`. `last_activated_at` can be useful operational metadata, but it should not be the primary authorization proof. `requested` and `rejected` rows do not qualify.

Use to validate V1 self-practice sharing.

### Assignment visibility helpers

```sql
private.student_can_read_delivery(p_delivery_id uuid) returns boolean
```

True only if the current student has a backend-created `submissions` row for that delivery.

Do not include an `active enrollment + open delivery` fallback inside this helper. Late joiners gain visibility only when the enrollment-activation workflow creates their submission rows.

This keeps `submissions` as the canonical visibility anchor and prevents accidental closed-delivery leaks after manual repair or buggy backfill.

Use this helper in views/RPCs and signed URL authorization. If raw `assignment_deliveries` direct `SELECT` remains disabled, no base-table delivery policy needs to call it.

```sql
private.teacher_can_read_delivery(p_delivery_id uuid) returns boolean
```

True if the current teacher owns the delivery.

Do not call this helper from an RLS policy on `assignment_deliveries` itself because it queries `assignment_deliveries` and can recurse. Use simple column predicates, deny direct client reads, or call the helper only from views/RPCs/signed URL functions.

Active-plan requirements should be enforced by product-value views/RPCs. Expired teachers get only minimal locked-state views, not raw delivery/result access in the client.

### Submission/result helpers

```sql
private.student_can_read_grade_result(p_grade_result_id uuid) returns boolean
```

True only when:

- the grade result belongs to the current student; and
- `grade_results.results_released_at is not null`.

This prevents students from seeing partial grading during processing.

Do not call this helper from an RLS policy on `grade_results` itself because it queries `grade_results` and can recurse. Use it from sanitized RPCs or signed URL/evidence authorization code only.

```sql
private.student_can_mutate_submission_answer(p_submission_answer_id uuid) returns boolean
```

True only when:

- the answer belongs to the current student;
- the parent submission is still editable;
- the parent submission is not locked;
- the parent submission has not been closed by the deadline worker;
- the submission is not `results_ready` or `missed_not_submitted`.

Use for upload/replace/delete-before-deadline actions.

Deadline wall-clock checks may be an extra guard, but the primary RLS/RPC condition should be durable database state such as `submissions.locked_at is null`, editable submission status, and delivery/submission close status. The deadline worker is responsible for flipping that state at close time.

Do not call this helper from an RLS policy on `submission_answers` itself if the helper queries `submission_answers`. Use a non-recursive column predicate or call the helper from upload/reopen RPCs.

### Self-practice sharing helpers

```sql
private.teacher_can_read_self_practice_session(p_session_id uuid) returns boolean
```

True if there is an active `result_shares` row for the session and current teacher.

```sql
private.student_can_share_session_with_teacher(p_session_id uuid, p_teacher_id uuid) returns boolean
```

True if:

- the session belongs to current student;
- the teacher is connected to that student through a current/prior batch relationship;
- the session is eligible to share.

Eligibility should exclude incomplete setup or failed setup sessions unless product later supports sharing partial practice.

---

## Role boundaries

### Teacher

Teachers can:

- read/update their own profile;
- create batches and assignments while their plan is active;
- view their own batches, deliveries, submissions, answer metadata, grade results, and diagnosis through sanitized views/RPCs while plan access is active;
- keep historical read access to assignment work from their own batch after a student leaves;
- read payment/plan/credit history for themselves;
- create purchase orders only through backend checkout functions;
- read active self-practice result shares sent to them by connected students.

Teachers cannot:

- see another teacher's batches or assignment results;
- see a global student profile unless the student is or was connected through one of their batches;
- see student self-practice unless the student explicitly shared it;
- mutate grade results, credit balances, payment attempts, fulfillment, or processing state;
- see raw payment provider payloads;
- directly read sensitive storage files without a backend-issued signed URL.

### Student

Students can:

- read/update their own profile, except system-controlled fields such as `has_used_trial`;
- request to join a batch;
- read their own enrollments;
- read assignment deliveries/submissions they are included in through student-safe views/RPCs;
- initiate upload/replace answer files before deadline through controlled upload flows;
- submit/reopen assignment work before deadline through allowed transitions;
- read released feedback/results for their own submissions;
- buy paper packs through backend checkout;
- create/manage their own self-practice sessions through backend functions;
- share/revoke self-practice results with connected teachers, with one share row per teacher per session.

Students cannot:

- see other students;
- see raw teacher mark scheme files; they may see derived mark-scheme-based explanations inside feedback;
- see unreleased grading results during batch processing;
- self-approve enrollment;
- create active enrollment directly;
- spend teacher credits;
- mutate payment/fulfillment/credit/grading tables;
- share self-practice with unrelated teachers in V1.

### Admin

V1 uses one broad admin role.

Admins can:

- read support-relevant data across teachers/students/payments;
- inspect payment and fulfillment state;
- inspect held processing state;
- inspect uploaded evidence through audited signed URL functions;
- perform refunds, manual grants, processing retries, and fulfillment fixes only through audited backend functions.

Admins cannot:

- silently update money/credit/fulfillment/grading rows by direct table edits from the app;
- delete audit logs;
- bypass audit for admin mutations.

### Service role / backend

The service role performs:

- payment webhook ingestion;
- payment validation and attempt status updates;
- fulfillment;
- credit lot creation, spend, restore, expiry, and revoke;
- batch processing run creation/transitions;
- grading result writes;
- class diagnosis snapshot writes;
- deadline lock/auto-submit/results-ready transitions;
- paper-pack consumption;
- trial conversion;
- admin manual grants/refunds with audit logs;
- signed URL issuance after authorization checks.

### External payer / anonymous user

External payer flows should use public backend endpoints, not direct RLS policies.

The public endpoint may accept:

- a share token;
- payment provider callback payload;
- gateway redirect state.

It must not expose raw `purchase_orders`, `payment_attempts`, or beneficiary details through anonymous table access.

---

## Table-by-table policy intent

This section describes policy intent, not exact SQL migrations.

### `teachers`

| Command | Policy intent |
|---|---|
| SELECT | Active teacher can read own row by `auth_user_id = auth.uid() and account_status = 'active'`. Admin can read all. Suspended users should receive only a minimal suspension notice through backend/auth handling, not normal table access. |
| INSERT | Authenticated user may create own teacher profile if `auth_user_id = auth.uid()` and role-uniqueness trigger passes, or backend creates it. |
| UPDATE | Active teacher can update own safe profile fields only where `auth_user_id = auth.uid() and account_status = 'active'`. System fields, identity fields, and `account_status` are immutable to the teacher. Admin support updates go through audited backend functions if needed. |
| DELETE | No client delete. Use domain states later if account closure is designed. |

Use a `BEFORE UPDATE` trigger or profile-update RPC to enforce column-level immutability. RLS cannot restrict a row update to safe columns by itself.

Account deletion/anonymization is deferred from V1 RLS. If support must handle it before a formal design exists, preserve assignment integrity by anonymizing profile fields rather than cascading deletion through historical submissions/results.

### `students`

| Command | Policy intent |
|---|---|
| SELECT | Active student can read own row by `auth_user_id = auth.uid() and account_status = 'active'`. Admin can read all. Teachers should not read the base `students` table in V1; they read sanitized batch/progress views only. Suspended users should receive only a minimal suspension notice through backend/auth handling. |
| INSERT | Authenticated user may create own student profile if `auth_user_id = auth.uid()` and role-uniqueness trigger passes, or backend creates it. |
| UPDATE | Active student can update own safe profile fields where `auth_user_id = auth.uid() and account_status = 'active'`. `has_used_trial`, entitlement fields, identity fields, and `account_status` are service/admin-only. Admin support changes go through audited backend functions. |
| DELETE | No client delete. |

Use a `BEFORE UPDATE` trigger or profile-update RPC to block non-service changes to:

- `auth_user_id`;
- `account_status`;
- `has_used_trial`;
- payment/trial/entitlement fields;
- any global account fields not explicitly exposed for profile editing.

Important: because RLS is not column-level, teacher-facing student data must use sanitized views such as `teacher_batch_students`.

In V1, teachers see only:

- student name;
- batch/enrollment state;
- batch-specific progress and submission data.

Teachers do not see student email, phone, trial usage, paper-pack state, private practice history, payment state, or global account metadata.

### `admin_users`

| Command | Policy intent |
|---|---|
| SELECT | Admin can read own row with direct `auth_user_id = auth.uid()` policy. Cross-admin listing, if needed, should use a service/admin Pattern B RPC rather than an `is_admin()` policy on `admin_users`. |
| INSERT | Service/super-admin-only operational path. No normal client insert. |
| UPDATE | Service/super-admin-only. |
| DELETE | No client delete. |

### `batches`

| Command | Policy intent |
|---|---|
| SELECT | Teacher can read own batch identity/metadata needed for navigation and locked-state context. Active-plan teacher dashboards should use product-value views. Expired teachers get only minimal locked-state summaries. Student can read batches where they have/had enrollment, enough for student history. Admin can read all. |
| INSERT | Teacher can create own batch only while active plan is available. `teacher_id` must equal current teacher. |
| UPDATE | Teacher can update own active batch metadata while active plan is available. Cannot change `teacher_id`. Archive is allowed. Re-activation rules can be backend/RPC if needed. |
| DELETE | No client delete. Use `status = 'archived'`. |

Join-code preview should be an Edge Function, not anonymous `SELECT` on `batches`.

Join codes must have enough entropy to resist enumeration, and the preview/join endpoint must be rate-limited per IP and, when authenticated, per user.

### `enrollments`

| Command | Policy intent |
|---|---|
| SELECT | Teacher can read enrollment rows for own batches. Student can read own enrollments. Admin can read all. |
| INSERT | Student can insert a join request for self only when `student_id = current_student_id()`, `status = 'requested'`, and the target batch is active (`batches.status = 'active'`). This `WITH CHECK` must include the batch-active condition explicitly — either as a sub-select in the RLS policy or by routing all join requests through a `student_request_join_batch(join_code)` RPC that validates joinability before inserting. Do not accept direct inserts without a batch-status guard. Teacher/service can create system rows when appropriate. |
| UPDATE | No normal `authenticated` UPDATE policy in V1. Enrollment status transitions go through `teacher_set_enrollment_status()` or a similarly controlled security-definer RPC. Student cannot update enrollment status, self-leave, or set `status = 'active'`. |
| DELETE | No client delete. Preserve history through status. |

Use RPCs for status transition rules. RLS alone should not be trusted to prevent escalation from `requested` to `active`.

If a rejected student should be allowed to ask again, use a backend-controlled path such as `student_reapply_batch(batch_id)`. It can upsert/reset the existing enrollment row to `requested` only after validating batch joinability and any anti-spam rules. Do not rely on direct client UPDATE for reapply.

When an enrollment becomes `active`, the activation workflow must create submissions and submission answers for still-open published deliveries in that batch whose deadline has not passed. Do not backfill closed or completed deliveries.

V1 does not add a hidden grace period to RLS. If a teacher accepts a late joiner close to a deadline, the student is backfilled into still-open deliveries and the teacher UI should warn that the deadline is close. A minimum backfill window can be added later as a product setting if this causes support pain.

This should happen inside the same transaction as the status change, either through:

- a single `teacher_set_enrollment_status()` security-definer RPC; and
- supporting database triggers that enforce invariants if service/admin code touches the table.

Use the same delivery/advisory lock as deadline-close processing so a student is not accepted into a delivery while that delivery is closing.

Locking rule:

- Every workflow that mutates delivery participation or delivery close state must take a transaction-scoped advisory lock for each affected delivery.
- Use one shared helper, for example `private.lock_assignment_delivery(delivery_id uuid)`.
- All workflows must acquire delivery locks in ascending `assignment_delivery_id` order when touching more than one delivery.
- Deadline-close, late-join backfill, submit, reopen, upload replacement, and process-now paths should all use the same lock key.
- Any workflow that selected candidate deliveries before waiting on the lock must re-read and re-verify delivery status/deadline after acquiring the lock.

Example shape:

```sql
select private.lock_assignment_delivery(p_assignment_delivery_id);
```

Define the helper once. Prefer the two-`int4` advisory lock form to avoid collapsing all lock namespaces into one bigint hash:

```sql
private.lock_assignment_delivery(p_delivery_id uuid) returns void
-- internally calls:
-- select pg_advisory_xact_lock(
--   170742113, -- fixed Bujhchi assignment-delivery namespace
--   hashtext(p_delivery_id::text)
-- );
```

Use a fixed namespace integer for assignment-delivery locks and derive the second integer with `hashtext(p_delivery_id::text)`. PostgreSQL advisory locks accept signed `int4` keys, so negative values from `hashtext` are fine. All code must call this helper rather than reimplementing the formula.

Operational note: accepting a student into a batch with many open deliveries can hold several delivery locks in one transaction. This is acceptable for V1 batch sizes, but monitor lock wait time around deadline-close jobs.

### `assignments`

| Command | Policy intent |
|---|---|
| SELECT | Avoid direct client reads where possible because the row contains storage paths and extraction state. Teacher-facing clients should use sanitized assignment list/detail views: minimal locked-state views when expired, full authoring views only while active plan access is available. Admin/service can read base rows. Students do not read this table directly in V1. |
| INSERT | Teacher can create own draft assignments while active plan access is available. `teacher_id` must equal current teacher. |
| UPDATE | Teacher can edit own draft/ready assignment while active plan access is available and before any delivery exists. Cannot change `teacher_id`. Publish-related changes should go through backend workflow. |
| DELETE | No client delete. Use `status = 'archived'`. |

Publish RPC must lock the parent assignment row before reading questions and freezing `questions_snapshot`:

```sql
select *
from public.assignments
where id = p_assignment_id
for update;
```

This prevents concurrent teacher edits from racing with publish. After publish creates a delivery, assignment/question edits that would affect the delivered snapshot must be rejected.

### `assignment_questions`

| Command | Policy intent |
|---|---|
| SELECT | Teacher can read questions for own assignments. Students should not read reusable `assignment_questions` directly in V1; they read the frozen delivery `questions_snapshot` / rendered assignment view. Admin can read all. |
| INSERT | Teacher can insert questions for own draft assignment before delivery exists. |
| UPDATE | Teacher can edit questions for own undelivered assignment. After delivery exists, questions are immutable; duplicate assignment to change content. |
| DELETE | No client delete after delivery. Pre-delivery removal can be `is_selected = false` or controlled draft cleanup. |

### `assignment_deliveries`

| Command | Policy intent |
|---|---|
| SELECT | No direct `authenticated` SELECT on the raw base table in V1. Use hard-deny/no client grant for normal users, then expose narrow security-definer RPCs/views for teacher navigation, student delivered assignment, locked-state summaries, and active-plan analysis. Admin/service can read base rows through admin/service paths. |
| INSERT | Publishing should be through backend/RPC because it freezes snapshots and creates submissions/submission_answers. Teacher initiates, service writes. |
| UPDATE | Status transitions, `questions_snapshot`, credit fields, and `class_diagnosis_snapshot` are service-only. Deadline edits after publish must go through a controlled backend/RPC path with delivery lock and audit where appropriate. |
| DELETE | No client delete. |

`questions_snapshot` must be immutable after publish.

Students primarily see the parsed/frozen assignment structure from `questions_snapshot`. If diagrams, layout, or parsing issues require original context, the app may show a side-by-side question-paper PDF through a short-lived signed URL scoped to that delivered assignment. Students never receive raw mark scheme PDF access.

Recommended client exposure:

- no direct `authenticated` grant on the raw base table;
- no `security_invoker` view over `assignment_deliveries` for normal client access;
- student-facing delivery data comes from a security-definer `student_delivered_assignment` RPC/view that checks the caller has a submission row;
- teacher-facing navigation comes from a security-definer `teacher_delivery_navigation` RPC/view that checks teacher ownership and account/plan state as needed;
- product-value analysis comes from active-plan security-definer views/RPCs.

### `batch_processing_runs`

| Command | Policy intent |
|---|---|
| SELECT | Teacher can read own run status needed for held/completed/locked-state UI. Product-value result details still require active plan views. Admin can read all. Students do not read this table directly. |
| INSERT | Service-only. Created at deadline close or manual process-now action after backend authorization. |
| UPDATE | Service-only. Includes held/processing/completed/failed transitions. |
| DELETE | No delete. Preserve audit trail. |

Use `INSERT ... ON CONFLICT DO NOTHING`, row locks, or advisory locks to prevent duplicate active runs.

Retries from `failed_system_error` update the same row back to `processing` and increment `retry_count`; they do not insert a new run row in V1.

Before overwriting `failure_reason` or other diagnostic fields during retry, preserve the original failure context in application logs and/or `admin_audit_logs`. Same-row retry should not destroy the only copy of debugging evidence.

### `submissions`

| Command | Policy intent |
|---|---|
| SELECT | Student can read own submissions. Teacher product-value reads happen through active-plan result/progress views. Expired teachers may see only minimal locked-state summaries, not raw submissions. Admin can read all. |
| INSERT | Service-only at publish time and late-join backfill. |
| UPDATE | Service/RPC-only. Student submit/reopen actions call `student_submit_assignment(submission_id)` or `student_reopen_assignment(submission_id)`. Service-only for deadline lock, auto-submit, missed, and results-ready transitions. |
| DELETE | No client delete. |

Do not allow students to directly update `teacher_id`, `batch_id`, `student_id`, `assignment_delivery_id`, `locked_at`, status fields, or `results_ready_at`.

### `submission_answers`

| Command | Policy intent |
|---|---|
| SELECT | Prefer student-safe and teacher-safe views/RPCs instead of direct base-table reads because answer rows can carry resolved marks/status before the full result surface is ready. If direct student read is needed, it must not expose marks/feedback before release. Teacher product-value reads happen through active-plan result/progress views. Expired teachers may see only minimal locked-state summaries, not answer-slot details. Admin can read all. |
| INSERT | Service-only at publish/backfill time. |
| UPDATE | Service-only for status/marks/resolution. Student upload actions should create/replace `answer_uploads`, not directly set marks or final status. |
| DELETE | No client delete. |

### `answer_uploads`

| Command | Policy intent |
|---|---|
| SELECT | Student can read own upload metadata. Teacher answer-evidence reads happen through active-plan sanitized views and signed URL functions. Expired teachers cannot access answer evidence. Admin can read all. |
| INSERT | Backend/RPC-only. Student upload actions call controlled upload functions that verify ownership/deadline/lock state. |
| UPDATE | Backend/RPC-only for replacement/non-current transitions. Service-only for `outcome_type`, `outcome_message`, and `grading_error`. |
| DELETE | No physical client delete. Replacement marks old upload non-current. |

### `answer_upload_images`

| Command | Policy intent |
|---|---|
| SELECT | Student can read own image metadata. Teacher image metadata/evidence access happens through active-plan sanitized views and signed URL functions. Expired teachers cannot access answer images. Admin can read all. File bytes require signed URL. |
| INSERT | Backend/RPC-only after controlled upload/signed upload authorization. |
| UPDATE | Backend/RPC-only if page-order correction or replacement is needed. |
| DELETE | No physical client delete. Use upload replacement or backend cleanup. |

Storage path must be immutable after insert.

### `grade_results`

| Command | Policy intent |
|---|---|
| SELECT | Base table direct client access should be avoided. Teacher/student clients read sanitized grade-result views/RPCs. Student views require `student_id = current_student_id()` and `results_released_at is not null`. Teacher product-value views require active plan. Admin/service can read base rows. |
| INSERT | Service-only grading job. |
| UPDATE | Service-only. V1 has no teacher/student grade override. |
| DELETE | No delete. Preserve original AI output. |

Raw model output, confidence, analytics eligibility, and quality flags are internal. Teachers/students must use sanitized views/RPCs rather than direct base-table access.

Teacher-facing analytics views should include only rows with `analytics_status = 'eligible'` and normalized tags. If an answer/result is excluded from aggregate analytics, the teacher/student may still see the released individual result where allowed; exclusion is an analytics-quality decision, not automatically a visibility decision.

Recommended client exposure: no direct `authenticated` grant on `grade_results`; use `teacher_grade_result_details` and `student_grade_result_details`.

### `teacher_plan_periods`

| Command | Policy intent |
|---|---|
| SELECT | Teacher can read own plan periods. Admin can read all. |
| INSERT | Service-only fulfillment/admin grant. |
| UPDATE | Service-only expiry/revoke/refund path. |
| DELETE | No delete. |

### `credit_lots`

| Command | Policy intent |
|---|---|
| SELECT | Teacher can read own credit lots. Admin can read all. |
| INSERT | Service-only fulfillment/admin grant. |
| UPDATE | Service-only spend/restore/expire/revoke transaction. |
| DELETE | No delete. |

Every balance mutation must have a matching `credit_transactions` row in the same transaction.

### `credit_transactions`

| Command | Policy intent |
|---|---|
| SELECT | Teacher can read own ledger rows. Admin can read all. |
| INSERT | Service-only. |
| UPDATE | No update. Append-only. |
| DELETE | No delete. Append-only. |

### `purchase_orders`

| Command | Policy intent |
|---|---|
| SELECT | Prefer sanitized purchase/receipt views/RPCs for teacher/student clients. Admin can read all. External payers use backend pages, not direct table reads. Raw share tokens and internal order details should not be exposed through ordinary client table reads. |
| INSERT | Backend/RPC-only, even when initiated by teacher/student, so item snapshot, amount, beneficiary, expiry, and status are trusted. |
| UPDATE | Service-only payment/expiry/cancel/refund transitions. |
| DELETE | No delete. |

Client must never be allowed to insert `status = 'paid'`.

### `payment_attempts`

| Command | Policy intent |
|---|---|
| SELECT | Prefer admin/service-only direct table access because `provider_response` may contain sensitive provider data. Users should see sanitized checkout/receipt state through view/RPC. |
| INSERT | Service-only checkout attempt creation. |
| UPDATE | Service-only provider callback/validation transitions. |
| DELETE | No delete. |

### `payment_webhook_events`

| Command | Policy intent |
|---|---|
| SELECT | Admin/service only. |
| INSERT | Service-only webhook endpoint after provider signature/validation checks. |
| UPDATE | Service-only processing status updates. |
| DELETE | No delete. |

Do not create anonymous insert policies for webhooks.

### `fulfillments`

| Command | Policy intent |
|---|---|
| SELECT | Prefer admin/service-only direct table access if `admin_notes` exist. Users see fulfillment status through sanitized purchase/receipt view. |
| INSERT | Service-only. |
| UPDATE | Service-only fulfill/fail/revoke transitions. |
| DELETE | No delete. |

Fulfillment must be exactly once from the user's perspective.

### `payment_refunds`

| Command | Policy intent |
|---|---|
| SELECT | Admin/service only. Users see sanitized refund status through purchase/receipt views if needed. |
| INSERT | Service-only admin refund workflow. |
| UPDATE | Service-only provider-refund status reconciliation. |
| DELETE | No delete. Append-only refund history. |

### `paper_packs` [AUG-15]

| Command | Policy intent |
|---|---|
| SELECT | Student can read own paper packs. Admin can read all. |
| INSERT | Service-only fulfillment/admin grant. |
| UPDATE | Service-only consume/expire/revoke transitions. |
| DELETE | No delete. |

Paper-pack consumption must lock the relevant row before decrementing `papers_remaining`.

### `self_practice_sessions` [AUG-15]

| Command | Policy intent |
|---|---|
| SELECT | Student can read own sessions. Teacher can read only a sanitized shared-session surface when active `result_shares` exists. Admin can read all through support paths. |
| INSERT | Backend/RPC-only because setup may consume paper packs, mark trial usage, or create paid/trial entitlement state. |
| UPDATE | Student can archive own session only through a trigger/RPC that permits the specific archive transition. Service-only for setup status, paid/trial conversion, and setup errors. |
| DELETE | No client delete. |

Teacher reads must not imply analytics inclusion.

Teacher-facing session reads must use a sanitized security-definer RPC/view that excludes `ms_storage_path`, `ms_sha256`, and other raw setup/internal fields. Do not expose the base `self_practice_sessions` row directly to teachers even when a share is active.

### `self_practice_answers` [AUG-15]

| Command | Policy intent |
|---|---|
| SELECT | Prefer sanitized RPC/view surfaces because rows contain internal grading/provider/debug fields. Student can read own safe answer result surface. Teacher can read safe answer result surface only through active share on parent session. Admin can read all through support paths. |
| INSERT | Backend/RPC-only for graded answer attempts because immediate grading starts and image metadata must stay consistent. |
| UPDATE | Service-only for grading outcome/marks/tags/subpart breakdown/model fields. Any student-initiated replacement/edit action should go through backend/RPC. |
| DELETE | No client delete. |

Use `self_practice_answer_images` for image paths. Do not rely on JSONB image paths for V1 signed URL authorization.

Raw provider/model/debug fields on `self_practice_answers` must not be exposed to students or shared teachers. Shared teachers see derived feedback/results only.

### `self_practice_answer_images` [required AUG-15 addition]

| Command | Policy intent |
|---|---|
| SELECT | Student can read own image metadata. Teacher can read metadata only if parent session is actively shared with them. Admin can read all. File bytes require signed URL. |
| INSERT | Backend/RPC-only after controlled upload/signed upload authorization. |
| UPDATE | No normal client update. |
| DELETE | No client delete. |

### `practice_recommendations` [AUG-15]

| Command | Policy intent |
|---|---|
| SELECT | Teacher can read own recommendations. Student can read recommendations targeted to them directly or to a batch where they are active/left as appropriate for history. Admin can read all. |
| INSERT | Teacher can create recommendation for own batch or for a student connected through one of their batches. |
| UPDATE | Teacher can update/withdraw own recommendation if product supports it. Cannot change `teacher_id` or target into another teacher's student/batch. |
| DELETE | Prefer no delete; add status if withdrawal is needed. |

Recommended practice is not an assignment and does not grant teacher visibility into self-practice results.

If a recommendation was created from a shared self-practice result and the student later revokes that share, the recommendation may remain as teacher-authored history, but the teacher must lose access to the underlying self-practice context/files. V1 accepts that such recommendations can become context-light after revocation.

Do not denormalize self-practice feedback, problem-area snippets, answer text, image paths, or mark-scheme context into `practice_recommendations`. Recommendation text should be teacher-authored or sanitized independent text. Otherwise revocation would not actually remove teacher access to the shared context.

If `practice_recommendations` stores `source_self_practice_session_id` or `source_self_practice_answer_id`, teacher-facing recommendation views must re-check an active `result_shares` row before exposing any source linkage or source-derived detail. If that is too complex for V1, strip/null the source link on share revocation and keep only a generic `source_type = 'shared_self_practice'` marker.

### `result_shares` [AUG-15]

| Command | Policy intent |
|---|---|
| SELECT | Student can read own shares. Teacher can read active shares addressed to them. Admin can read all. |
| INSERT | Prefer RPC-only share creation. Student can create share only for own self-practice session and only to a connected teacher whose enrollment relationship reached `active` at least once. `requested`/`rejected` relationships do not qualify. |
| UPDATE | Prefer RPC-only share mutation. Student can revoke own share through `student_revoke_result_share()`. If reactivation is allowed, `student_reactivate_result_share()` must re-run the connected-teacher check before setting `is_active = true`. Teacher cannot update. Service/admin support can update through audited path if needed. |
| DELETE | No delete. Use `is_active = false` and `revoked_at`. |

Revocation must remove teacher visibility going forward. Existing signed URLs can remain valid until their short TTL expires; V1 accepts this residual window. Teacher notifications should link through authorization checks rather than contain cached sensitive result data.

Sharing cardinality: V1 allows one self-practice session to be shared with multiple connected teachers, with at most one row per `(student_id, self_practice_session_id, teacher_id)`. Each teacher's access is revoked independently.

### `notifications`

| Command | Policy intent |
|---|---|
| SELECT | User can read own notifications where `user_id = (select private.current_active_auth_uid())`. Suspended users (teachers, students, or admins) must NOT receive rows. Admin can read for support via `is_admin()`. |
| INSERT | Service-only. |
| UPDATE | User can update own `read_at` only, gated by `private.current_active_auth_uid()`. Service/admin can update support fields if needed. |
| DELETE | Prefer no client delete. |

The `private.current_active_auth_uid()` helper returns `auth.uid()` only when the caller is an active teacher, student, or admin (corresponding profile row has `account_status = 'active'` for teachers/students, or `status = 'active'` for admin). It returns `NULL` for suspended users so policy comparisons like `user_id = NULL` filter all rows. This helper must be defined alongside the other identity helpers in the `private` schema before the July 23, 2026 teacher launch.

Defense in depth: the account-suspension RPC enqueues a `worker_jobs` row of type `invalidate_user_sessions` in the same Postgres transaction as the status change. A worker handler then calls Supabase Auth admin session-invalidation (an HTTP API, not part of the DB transaction). The RLS helper change is the primary gate; session invalidation prevents stale JWTs from accessing any surface that may have been missed.

Any other RLS policy that currently uses `auth.uid()` directly to grant access to user-owned data (rather than to attribute creation/update) should be reviewed against this helper. Self-policies that exist only to allow a user to read their own row (e.g., `teachers`, `students`, `admin_users` self-policies) intentionally use direct `auth.uid()` to avoid helper recursion; for those tables, the in-row `account_status` check is added directly to the policy (already specified above).

Notification metadata must not contain sensitive data that would bypass revoked access.

Use IDs and coarse event types only. The client should re-fetch sensitive detail through authorized views/RPCs after opening the notification.

Frontend and push-notification code must be designed around this hydration step. Push payloads should stay generic, and human-readable names/details should come from a secondary authorized fetch.

Prefer a constrained payload shape:

```json
{
  "type": "assignment_result_ready",
  "target_table": "submissions",
  "target_id": "uuid"
}
```

Allowed payload keys in V1:

- `type`
- `target_table`
- `target_id`
- optional `secondary_target_id`

Do not store names, marks, feedback excerpts, payment details, file paths, or provider/debug payloads in notification JSON. Because V1 uses JSONB metadata, enforce the allowed payload keys with a trigger or check function. This is required, not advisory.

Use a `BEFORE UPDATE` trigger or RPC to ensure normal users can change only `read_at`; `user_id`, target IDs, payload, and created timestamps are immutable.

### `admin_audit_logs`

| Command | Policy intent |
|---|---|
| SELECT | Admin can read all. No teacher/student access. |
| INSERT | Service/admin backend functions only, in the same transaction as the admin action where practical. |
| UPDATE | No update. Append-only. |
| DELETE | No delete. Append-only. |

### `worker_jobs`

| Command | Policy intent |
|---|---|
| SELECT | Admin/support and service only. No teacher/student direct access; user-facing processing state comes from sanitized domain tables/views. |
| INSERT | Service-only enqueue path. |
| UPDATE | Service-only claim, retry, success, cancel, and dead-letter transitions. |
| DELETE | No client delete. Prefer retention/cleanup through service jobs if needed. |

`worker_jobs.last_error_message` and any job metadata must be sanitized. Do not store raw prompts, mark scheme text, signed URLs, storage paths, full provider payloads, or payment secrets in job rows.

### `ai_provider_calls`

| Command | Policy intent |
|---|---|
| SELECT | Admin/support aggregate/debug surfaces and service only. No teacher/student direct access. User-facing grade/result surfaces must never join this table into client responses. |
| INSERT | Service-only AI adapter/worker path, ideally before the provider call starts. |
| UPDATE | Service-only transition from `started` to terminal status and sanitized cost/usage reconciliation. |
| DELETE | No client delete. Prefer retention/cleanup through service jobs only after cost/audit retention requirements are met. |

`ai_provider_calls` must remain a sanitized cost/usage ledger. It may store hashes, IDs, token counts, image counts, latency, model/provider identifiers, and estimated cost. It must not store raw prompts, mark scheme text, answer image URLs, signed URLs, full provider payloads, raw model output, or payment/customer secrets.

---

## Service-role-only operations

The following operations must not be implemented as direct client table writes.

### Payment and fulfillment

- create trusted purchase order snapshots;
- create payment attempts;
- receive and validate payment webhooks;
- derive and enforce provider-specific webhook idempotency keys;
- safely replay failed webhook processing without duplicate fulfillment;
- update payment attempt status;
- update purchase order status;
- create fulfillments;
- grant teacher plan periods;
- grant teacher top-up credit lots;
- grant student paper packs;
- process refunds/revocations;
- record manual admin grants separately from paid purchase fulfillment.

### Credits

- create included monthly credit lots;
- create top-up/admin-granted credit lots;
- spend credits for batch processing;
- restore credits after system-side failure;
- expire/revoke credit lots;
- insert credit transactions.

Credit spend function should:

1. verify active teacher plan;
2. lock relevant credit lots with `SELECT FOR UPDATE`;
3. spend included credits first;
4. spend oldest-expiring top-ups next;
5. insert `credit_transactions`;
6. update `credit_lots.remaining_amount`;
7. update `batch_processing_runs.credits_consumed`;
8. commit atomically.

Use a deterministic spend order, for example:

```sql
order by
  case when origin = 'included' then 0 else 1 end,
  expires_at asc nulls last,
  created_at asc,
  id asc
```

This keeps retry/debug behavior stable when multiple lots expire at the same time.

### Assignment processing and grading

- deadline close;
- auto-submit;
- mark missed submissions;
- lock submissions for processing;
- create/update batch processing runs;
- enqueue/claim/update `worker_jobs`;
- move exhausted system-side failures to dead-letter state;
- set held states;
- retry `failed_system_error` by updating the same `batch_processing_runs` row and incrementing `retry_count`;
- insert/update sanitized `ai_provider_calls` records for every provider attempt;
- call AI grading;
- write `answer_uploads.outcome_type`;
- write `grade_results`;
- update `submission_answers.status` and resolved marks;
- set `submissions.results_ready_at`;
- generate `class_diagnosis_snapshot`.

### Assignment answer uploads

- authorize first upload and replacement before deadline;
- issue signed upload URLs or accept controlled upload requests;
- create `answer_uploads` and `answer_upload_images` metadata;
- mark old uploads non-current during replacement;
- clean up abandoned files where practical;
- preserve immutable storage paths and owner columns.

Student clients may initiate these actions, but they should not directly insert or update upload metadata rows.

### Student self-practice payment/use

- create paid self-practice session;
- consume one paper unlock;
- create trial session;
- convert trial to paid paper;
- mark `students.has_used_trial`;
- set up extracted paper structure;
- write self-practice grading outcomes.

### Admin/support

- manual plan grants;
- manual credit grants;
- refunds;
- fulfillment repair;
- processing retry;
- support-side share/revocation repair if ever needed;
- signed URL issuance for admin evidence viewing.

All admin mutations should write `admin_audit_logs`.

---

## Storage access design

### Storage stance

Supabase Storage files are sensitive. Database RLS protects metadata rows, not file bytes.

Use private buckets and backend-issued signed URLs for file viewing.

Direct Storage RLS should be used only for narrow upload permissions if needed. Even there, path prefixes should be strict.

For image-heavy pages, backend functions may batch-issue signed URLs for many authorized file IDs in one call. V1 should use signed URLs rather than a streaming file proxy; revisit proxying only if signed URL performance becomes a real bottleneck.

Batch signed URL functions must enforce a server-side maximum array length. A reasonable V1 cap is 50 image IDs per call, with pagination/retry from the client for larger evidence sets.

Also enforce per-caller rate limits on signed URL endpoints, especially batch evidence endpoints. Audit logging helps forensics, but rate limits reduce blast radius for compromised teacher/admin sessions.

### Recommended buckets

#### `assignment-question-papers`

Teacher-uploaded question papers.

- Upload: teacher/backend under teacher-owned path.
- Read: teacher owner; students only if included in a published delivery and only for question-paper context.
- Viewing: signed URL after DB authorization.
- Student use: side-by-side support for diagrams, original layout, and parsing issues. The parsed/frozen `questions_snapshot` remains the primary assignment UI.

#### `assignment-mark-schemes`

Teacher-uploaded mark schemes.

- Upload: teacher/backend under teacher-owned path.
- Read: teacher owner, service grading jobs, admin support.
- Students: no direct read in V1.
- Viewing: signed URL only after DB authorization.
- Student feedback may contain derived mark-scheme-based explanation, but never raw mark scheme file access.

#### `answer-images`

Student handwritten teacher-assignment answer images.

- Upload: student/backend under student-owned path before deadline.
- Read: owning student; teacher who owns the delivery/batch; admin support.
- Viewing: signed URL only after DB authorization.

#### `self-practice-materials`

Student-uploaded self-practice question papers, mark schemes, and answer images.

- Upload: owning student/backend.
- Read: owning student; teacher only if the specific session is actively shared, and only for student-visible/shared result materials; admin support.
- Viewing: signed URL only after DB authorization.

V1 sharing boundary:

- Student owner can access their own self-practice question paper, mark scheme, and answer images.
- Shared teacher can access shared result/answer evidence allowed by the share contract.
- Shared teacher cannot access the student's raw self-practice mark scheme file in V1.
- Shared teacher-facing feedback may include derived mark-scheme-based explanation, but never raw mark scheme file access.
- Teacher-facing self-practice session surfaces must not expose `ms_storage_path` or `ms_sha256`; signed URL functions remain the byte-access gate.

### Orphan cleanup

Signed upload URLs can create files before the database metadata write succeeds. Add a scheduled cleanup job that deletes files older than 24 hours when no matching metadata row exists.

Cleanup should cover:

- answer image uploads without `answer_upload_images`;
- self-practice answer images without `self_practice_answer_images`;
- temporary assignment material uploads that never became an assignment row.

### Path conventions

Paths should encode ownership and object identity. Example:

```text
teachers/{teacher_id}/assignments/{assignment_id}/question-paper/{file_id}.pdf
teachers/{teacher_id}/assignments/{assignment_id}/mark-scheme/{file_id}.pdf
students/{student_id}/submissions/{submission_id}/answers/{submission_answer_id}/uploads/{answer_upload_id}/{page_order}.jpg
students/{student_id}/self-practice/{session_id}/materials/question-paper.pdf
students/{student_id}/self-practice/{session_id}/materials/mark-scheme.pdf
students/{student_id}/self-practice/{session_id}/answers/{answer_id}/{page_order}.jpg
```

Path prefixes are not the source of truth. They are a guardrail that makes storage easier to audit and migrate.

Database ownership rows remain the authorization source of truth.

### Signed URL functions

Create narrow backend functions/endpoints such as:

- `get_assignment_material_url(assignment_id, file_kind)`
- `get_delivered_question_paper_url(assignment_delivery_id)`
- `get_answer_image_url(answer_upload_image_id)`
- `get_answer_image_urls(answer_upload_image_ids[])`
- `get_self_practice_material_url(session_id, file_kind)`
- `get_self_practice_answer_image_url(image_id)`
- `get_self_practice_answer_image_urls(image_ids[])`

Do not accept raw storage paths from the client.

For functions that accept `file_kind`, validate the requested kind against caller role and product context:

- students may request delivered question-paper context only through `get_delivered_question_paper_url(assignment_delivery_id)` after proving they have a submission row;
- students may not request assignment `mark-scheme` through `get_assignment_material_url`;
- teachers may request own assignment question paper and mark scheme while authorized for that assignment;
- self-practice shared teachers may read only the shared session result/material kinds intentionally exposed by the share contract;
- self-practice shared teachers may not request `file_kind = 'mark-scheme'` in V1;
- only the owning student may receive signed URLs for self-practice mark scheme files;
- service/admin access follows audited backend paths.

Each function must:

1. read the caller JWT;
2. resolve caller role;
3. reject immediately if the caller is suspended — teacher `account_status != 'active'`, student `account_status != 'active'`, admin `status != 'active'`; do not issue a signed URL for a suspended account even if their JWT is still valid;
4. load the metadata row;
5. verify database authorization using the same ownership/share rules as RLS;
6. assert the stored path prefix matches the authorized database owner IDs;
7. reject and audit if the path-prefix assertion fails;
8. write mandatory audit log for admin evidence/sensitive file access;
9. issue a short-lived signed URL.

Recommended TTL:

- ordinary low-risk app viewing: 5 to 15 minutes;
- student answer evidence, self-practice answer evidence, and mark schemes: 1 to 5 minutes;
- admin/support evidence viewing: 1 to 5 minutes, with audit;
- after account suspension, do not issue new URLs and prefer the shortest evidence TTL class for all sensitive files.

Revoking a share or permission stops future signed URL issuance immediately. Already issued signed URLs remain usable until expiry; keep TTLs short enough that this residual window is acceptable for V1.

For ordinary share revocation, the residual signed-URL window is acceptable in V1. For safety/account suspension, keep sensitive-file TTLs short enough that the residual window is at most a few minutes; revisit a streaming proxy later if immediate byte-level revocation becomes required.

For answer images, the path-prefix assertion validates the metadata row's owner/object IDs, such as `student_id`, `submission_id`, `submission_answer_id`, and `answer_upload_id`. It does not mean the caller must own the path prefix. Teacher access is authorized by the metadata row's `teacher_id`/`batch_id` and the sanitized view/RPC check, while the path assertion catches corrupted or mismatched storage paths.

### Uploads

Two acceptable upload patterns:

1. backend creates a signed upload URL after checking that the user may upload for that row;
2. direct Storage `INSERT` policy allows authenticated user to upload only under a strict path prefix matching their own profile ID.

For V1, signed upload URLs or controlled upload endpoints are safest for:

- mark schemes;
- self-practice materials;
- assignment answer image first-upload and replacement flows.

All assignment answer upload metadata is backend/RPC-owned. Direct path-prefix file upload can be acceptable only if a backend step still creates/replaces the database metadata atomically and cleans up abandoned files.

---

## Payment and credit security details

### Purchase orders

Clients should not directly insert purchase orders because they could forge:

- amount;
- item snapshot;
- beneficiary;
- status;
- expiry;
- share token.

Use backend/RPC:

```text
create_teacher_plan_order()
create_teacher_topup_order(pack_id)
create_student_paper_pack_order(pack_id)
```

These functions create trusted `purchase_orders` rows with `status = 'pending'`.

### External payer links

Student-to-parent payment links use `share_token`, but the token holder should not receive direct table access.

Use a public checkout endpoint that:

- validates token and expiry;
- returns only safe checkout display data;
- creates payment attempts server-side;
- never exposes raw beneficiary/account/payment rows.

The logged-in student may ask the backend to create or display a parent-payment link, but the client should not read raw `share_token` rows through ordinary table access.

Expose parent-payment links through a sanitized endpoint/RPC such as:

```text
get_my_purchase_order_share_link(order_id)
```

It should verify the order belongs to the current student/beneficiary, is shareable, and has not expired, then return the public checkout URL. It should not return the raw `purchase_orders` row.

### Payment attempts

`payment_attempts.provider_response` may contain sensitive data.

Do not expose raw rows directly to teacher/student clients. Use a sanitized receipt/history view.

### Webhooks

Webhook endpoint must:

1. verify provider signature/validation;
2. derive provider-specific idempotency key using a documented formula;
3. insert `payment_webhook_events`;
4. match payment attempt;
5. update attempt/order;
6. trigger idempotent fulfillment.

No anonymous RLS insert policy on `payment_webhook_events`.

Before implementation, define the idempotency key formula for each provider:

- SSLCOMMERZ: use the provider-guaranteed stable transaction/order reference selected for Bujhchi's checkout flow;
- Apple IAP: use the stable Apple transaction identifier appropriate to the individual fulfillment event. Do not use `original_transaction_id` as the sole idempotency key for renewable events because it can collapse distinct renewals/restores.

Do not ship webhook processing with a vague "derived stable key" placeholder.

Schema requirement:

```sql
payment_webhook_events(
  provider text not null,
  idempotency_key text not null
);

unique(payment_webhook_events(provider, idempotency_key));
```

The application should still handle duplicate callbacks gracefully, but the database must prevent duplicate fulfillment at the constraint level.

### Fulfillment

Fulfillment must be idempotent.

Constraints already help:

- one fulfillment per order;
- unique relevant purchase/transaction identifiers;
- exact one fulfillment target.

Backend fulfillment should also use transactions and retries.

### Refunds

Refunds are admin-only and manual in V1.

Refund functions must:

- verify refund eligibility;
- call/record provider refund as applicable;
- update purchase order status;
- revoke fulfilled benefit if allowed;
- update related credit/paper/plan state;
- write admin audit log in the same transaction where possible.

---

## Teacher vs student visibility rules

### Assignment work

Teacher visibility is batch-scoped, not student-scoped.

Teacher A can see a student's work only when the work belongs to Teacher A's batch/delivery.

If the same student is also in Teacher B's batch, Teacher A must not see Teacher B's submissions or progress.

This is why hot tables carry `teacher_id` and `batch_id`.

### Historical access after leaving

When a student leaves a batch:

- teacher keeps read access to historical assignment work/results in that batch;
- student keeps read access to their own submitted work/results;
- the student does not receive future submissions for that batch;
- late-join/backfill logic uses active enrollment only.

### Student result release

Students should not see grade results simply because a `grade_results` row exists.

Student result visibility requires:

- ownership by student; and
- `grade_results.results_released_at is not null`.

This prevents partial processing leakage.

### Inactive teacher plan

When the teacher plan is inactive:

- teacher cannot access active classroom intelligence surfaces;
- teacher cannot create batches/assignments/deliveries;
- teacher cannot process held batches;
- teacher can still access renewal/payment flows and limited lock-screen state.

In-flight student work:

- already-published deliveries remain visible to included students;
- students can continue submitting/reopening/uploading until the normal deadline/lock state;
- the deadline worker still closes submissions on schedule;
- grading/processing can enter `held_inactive_plan` until the teacher renews;
- renewal does not automatically release results; the service-role processing/release transition must still complete after renewal;
- student result visibility still requires normal result release.

The lock-screen state may include:

- preserved batch names/counts;
- assignment counts;
- held batch/payment state;
- renewal/payment history;
- last active/preserved workspace summary.

It should not include:

- Class Diagnosis;
- Batch Progress;
- Student Progress;
- Full Results;
- grade details;
- answer evidence;
- answer image metadata;
- analytics snapshots.

The security stance is:

> inactive plan preserves data but locks the classroom intelligence product.

---

## Self-practice sharing rules

Self-practice is private by default.

Teacher visibility requires an active `result_shares` row.

### V1 share creation rule

A student can share a self-practice session only if:

- the session belongs to the student;
- the teacher is connected to the student through a current or prior batch relationship that reached `active` at least once;
- the session is eligible for sharing;
- no conflicting active/share row violates uniqueness.

### Teacher read rule

Teacher can read:

- shared session metadata;
- shared answer rows;
- shared answer image metadata;
- signed URLs for shared files;

only while `result_shares.is_active = true`.

### Revocation

When `is_active = false`:

- teacher loses future access to the shared session/answers/files;
- already issued signed URLs may remain usable until their short TTL expires;
- teacher notifications should no longer reveal sensitive result content;
- teacher dashboards should not retain cached details;
- student's own history remains unchanged.

### Analytics separation

Shared self-practice must not feed:

- Class Diagnosis;
- Full Results for assignment;
- Batch Progress;
- assignment-based Student Progress;
- teacher credit/assignment analytics.

Teacher views should label shared self-practice separately.

---

## Admin/support and audit boundaries

V1 uses one broad admin role because the launch is founder-led and support needs are not yet known.

Even with one admin role, separate read and mutation behavior.

### Admin reads

Admins may read support-relevant rows across the system.

Sensitive file viewing should go through signed URL functions.

The following admin reads must be audited:

- student answer image signed URL issuance;
- self-practice material/image signed URL issuance;
- mark scheme signed URL issuance;
- raw payment provider payload access;
- payment webhook payload access;
- raw model output / grading debug access.

If the admin UI supports step-up authentication or short-lived admin sessions, use it before issuing evidence/file URLs. If not, V1 still requires 5-minute evidence URL TTLs and mandatory audit logging.

### Admin mutations

Admin mutation paths must be backend functions, not direct arbitrary table updates.

Examples:

- `admin_grant_teacher_plan`
- `admin_grant_teacher_credits`
- `admin_refund_purchase_order`
- `admin_retry_batch_processing_run`
- `admin_repair_fulfillment`

Each function should:

1. verify `is_admin()`;
2. validate target state;
3. perform the write;
4. write `admin_audit_logs`;
5. commit atomically where possible.

When a backend endpoint uses the service role on behalf of an admin, it must open an explicit transaction and set transaction-local actor context before mutation, for example:

```sql
begin;
select set_config('app.actor_auth_user_id', '<admin-auth-user-id>', true);
select set_config('app.actor_role', 'admin', true);
-- perform audited mutation here
commit;
```

Database audit triggers should read this actor context rather than relying on `auth.uid()`, which may be null for service-role connections.

High-risk audit triggers must fail closed. If a service-role/admin mutation reaches one of the audited tables without transaction-local actor context, the trigger should raise an exception rather than silently writing a null actor.

### Audit logs

`admin_audit_logs` is append-only.

No update/delete policies.

The audit log should include enough metadata to reconstruct:

- who acted;
- what changed;
- target entity;
- reason/notes;
- before/after summary where useful;
- payment/provider references when relevant.

For high-risk mutation tables, do not rely only on application code remembering to write an audit row. Add database audit triggers so service/admin direct SQL changes are not silent.

Candidate tables:

- `teacher_plan_periods`;
- `credit_lots`;
- `credit_transactions`;
- `purchase_orders`;
- `payment_attempts`;
- `fulfillments`;
- `payment_refunds`;
- `paper_packs`;
- `grade_results`;
- `self_practice_answers`;
- `batch_processing_runs`;
- `worker_jobs`;
- `ai_provider_calls`.

---

## Policy implementation patterns

### Prefer command-specific policies

Good:

```sql
create policy "teachers select own batches"
on batches for select
to authenticated
using (
  teacher_id = (select private.current_teacher_id())
);
```

Good:

```sql
create policy "teachers insert own batches"
on batches for insert
to authenticated
with check (
  teacher_id = (select private.current_teacher_id())
  and (select private.teacher_has_active_plan(teacher_id))
);
```

Avoid:

```sql
for all using (...)
```

because read and write rules usually differ.

Product-value teacher views can then add the plan predicate:

```sql
-- Example view/RPC predicate, not broad base-table SELECT
teacher_id = (select private.current_teacher_id())
and (select private.teacher_has_active_plan(teacher_id))
```

Expired-plan teachers should use narrow locked-state views/RPCs, not the same result/analytics views as active teachers.

### Always use `WITH CHECK` for writes

Tables with owner columns must prevent owner changes.

Every `INSERT`/`UPDATE` policy should have explicit `WITH CHECK`.

Examples:

- `teacher_id = current_teacher_id()`
- `student_id = current_student_id()`
- `status = 'requested'` for student-created enrollment requests
- `status = 'pending'` for any user-initiated order path, if direct insert is ever allowed later

In the current V1 design, assignment answer upload metadata, purchase orders, self-practice sessions, and grading/payment/credit state are backend/RPC-owned rather than direct client inserts.

### Use triggers for old-row/new-row comparisons

RLS cannot express all valid transitions.

Use triggers or RPCs for:

- status transition whitelist;
- immutable owner columns;
- immutable delivery snapshots;
- immutable storage paths;
- `enrollments.joined_at` set-on-first-activation and immutable after set;
- no marks above max marks;
- no student self-approval of enrollment;
- no student result visibility before release;
- profile safe-field enforcement;
- notification `read_at`-only updates;
- self-practice archive-only updates.

Denormalized ownership columns are a security invariant. Migration tests should prove, for every copied owner column:

- insert with mismatched copied owner IDs fails;
- update of copied owner IDs fails;
- storage path change after insert fails;
- service/RPC write paths still preserve the copied owner IDs.

### Avoid raw-table exposure when columns are mixed-sensitivity

RLS is row-level, not column-level.

If a table contains both user-safe and internal columns, expose a view or RPC.

For these tables, do not rely on RLS alone. Also use database privileges and API exposure rules:

- expose only sanitized views/RPCs to the client;
- use `security_invoker = true` views only when base-table grants and base-table RLS are intentionally non-deny and row-safe for the caller;
- use carefully written security-definer RPCs/views when base tables are hard-denied or contain columns that normal clients must never query directly;
- never create a broad view that accidentally carries internal JSON, storage paths, provider payloads, raw model output, or analytics snapshots.

For raw tables that should never be read directly by normal clients, either omit client `SELECT` policies/grants entirely or add an explicit deny-all policy such as `using (false)` for clarity. Any client-facing replacement over those tables must be Pattern B, not `security_invoker`.

Apply this hard-deny stance in V1 to at least:

- `assignments` — contains `ms_storage_path`, `draft_extraction`, and `qp_storage_path`; teachers read through `teacher_assignment_list` / `teacher_delivery_navigation` sanitized surfaces;
- `assignment_deliveries`;
- `grade_results`;
- `payment_attempts`;
- `payment_webhook_events`;
- `fulfillments`;
- `payment_refunds`;
- `self_practice_answers`;
- `admin_audit_logs` for non-admin users;
- `ai_provider_calls`.

Prefer the same stance for `submission_answers`, `answer_uploads`, and `answer_upload_images` wherever a screen-specific view/RPC already exists.

Examples:

- `payment_attempts.provider_response`
- `payment_webhook_events.payload`
- `fulfillments.admin_notes`
- `payment_refunds.eligibility_snapshot`
- `payment_refunds.reason`
- `grade_results.raw_model_output`
- `grade_results.confidence_score`
- `grade_results.ai_provider_call_id`
- `grade_results.output_schema_version`
- `grade_results.analytics_status`
- `grade_results.quality_flags`
- `grade_results.tag_normalization_version`
- `answer_uploads.grading_error`
- `self_practice_answers.grading_error`
- `self_practice_answers.raw_model_output`
- `self_practice_answers.provider_request_id`
- `self_practice_answers.ai_provider_call_id`
- `self_practice_answers.model_id`
- `self_practice_answers.prompt_version`
- `self_practice_answers.output_schema_version`
- `self_practice_answers.quality_flags`
- `self_practice_answers.tag_normalization_version`
- `assignments.qp_storage_path`
- `assignments.ms_storage_path`
- `assignments.draft_extraction`
- `assignment_deliveries.class_diagnosis_snapshot`
- `assignment_deliveries.class_diagnosis_model_id`
- `assignment_deliveries.class_diagnosis_prompt_version`
- `assignment_deliveries.class_diagnosis_output_schema_version`
- `assignment_deliveries.class_diagnosis_quality_summary`
- `ai_provider_calls.provider_usage`
- `ai_provider_calls.input_context_hashes`
- `ai_provider_calls.prompt_registry_ref`
- `ai_provider_calls.output_schema_version`
- `ai_provider_calls.error_message`

---

## Test matrix

Before launch, write RLS tests for every table and key view/RPC.

### RLS test harness requirements

RLS tests should run against local Supabase/Postgres with real migrations, real policies, real grants, and representative JWT claims. Do not mock the authorization layer for the tests that are supposed to prove RLS.

The harness should:

- seed deterministic personas: active teacher, expired teacher, suspended teacher, connected student, unconnected student, suspended student, admin, service role, and anonymous user;
- use real table grants and API roles where practical;
- test both positive and negative cases;
- assert sanitized view/RPC column shapes, not only row counts;
- verify service-role writes still trigger ownership/path/release/audit invariants;
- run in CI before migrations can merge;
- fail closed if a table is added without a matching RLS/grant test decision.

For mixed-sensitivity tables, a passing base-table RLS test is not enough. Tests must prove the client cannot query sensitive columns through any exposed view/RPC or accidental direct grant.

Minimum actors:

1. Teacher A
2. Teacher B
3. Student A-only
4. Student B-only
5. Student in both Teacher A and Teacher B batches
6. Student who left Teacher A batch
7. Unrelated student
8. Admin
9. Anonymous/external payer
10. Service role

Minimum scenarios:

- Teacher A cannot see Teacher B batch/delivery/submission/grade result.
- Teacher A can see historical work from a student who left Teacher A's batch.
- Teacher A cannot see the same student's work from Teacher B's batch.
- Student cannot see another student's submission or answer image metadata.
- Student cannot see own grade result before `grade_results.results_released_at`.
- Student can see own grade result after `grade_results.results_released_at`.
- `grade_results.results_released_at` cannot be set unless parent submission is `results_ready` with `results_ready_at`.
- `grade_results.results_released_at` cannot be inserted pre-set before the parent submission is released.
- Submission/delivery visibility for students requires a submission row; active enrollment alone does not reveal a delivery.
- Late-join activation creates submission rows only for still-open published deliveries and does so in the same transaction as activation.
- Student cannot self-approve enrollment.
- Student can create only `requested` enrollment for self.
- Teacher can accept/reject only enrollments for own batch through `teacher_set_enrollment_status()`.
- No normal authenticated user can directly update `enrollments.status`.
- Rejected student reapply uses `student_reapply_batch()` or equivalent backend-controlled upsert.
- Enrollment status transitions cannot be changed by arbitrary direct row update outside the controlled RPC/trigger path.
- A requested/rejected-only enrollment does not qualify for self-practice sharing.
- Inactive teacher cannot create new batch/assignment/delivery.
- Inactive teacher cannot access active classroom intelligence surfaces.
- Inactive teacher can access only minimal locked-state summary and renewal/payment flows.
- Inactive teacher cannot access Class Diagnosis, Batch Progress, Student Progress, Full Results, grade details, answer evidence, answer image metadata, or analytics snapshots.
- Student can still see own results/history independent of teacher plan state once released.
- Student cannot share self-practice with unrelated teacher.
- Student can share self-practice with connected teacher.
- Reactivating a revoked self-practice share re-checks connected-teacher eligibility.
- Revoked self-practice share immediately removes future teacher DB/signed-URL access; already issued signed URLs expire within their short TTL.
- Shared self-practice does not appear in teacher batch analytics queries.
- Teacher cannot mutate credits, grade results, processing runs, payment attempts, fulfillments, or refund rows.
- User cannot insert a paid purchase order.
- User cannot read raw payment provider payload.
- Anonymous user cannot directly read `purchase_orders` by share token.
- Direct client reads of raw mixed-sensitivity base tables are denied where sanitized views/RPCs exist.
- Pattern B sanitized RPCs/views still return authorized rows even when raw base-table direct reads are denied.
- No `security_invoker` view is used over a base table whose normal client policy is `using (false)`.
- Teacher/student views never expose raw model output, confidence, provider payload, storage path, or internal extraction JSON.
- Teacher/student views never expose analytics status, quality flags, tag-normalization internals, or class-diagnosis quality summaries.
- Teacher analytics views exclude `grade_results.analytics_status != 'eligible'` and invalid/unnormalized tags.
- Teacher cannot read student email/phone/trial/payment/private-practice fields through teacher-facing views.
- Student can access delivered question-paper PDF context only through assignment-scoped signed URL.
- Student cannot access raw mark scheme PDF but can see derived mark-scheme-based feedback.
- Admin can read support data.
- Admin mutation writes audit log.
- High-risk admin reads and admin evidence signed URL issuance write audit logs.
- High-risk audit triggers reject service/admin mutations when actor context is missing.
- Signed URL functions reject unauthorized access.
- Signed URL functions accept row IDs only, not raw storage paths.
- Student `file_kind = 'mark-scheme'` requests are rejected.
- Shared teacher `file_kind = 'mark-scheme'` requests for self-practice sessions are rejected.
- Delivered question-paper signed URL requires a submission row.
- Signed URL functions reject metadata rows whose storage path prefix does not match the authorized owner IDs.
- Path-prefix assertion failure writes an audit/security event.
- Signed URL functions respect revoked self-practice share.
- Batch signed URL endpoints enforce maximum IDs per request and per-caller rate limits.
- Batch signed URL endpoint rejects requests over the max ID count rather than silently truncating.
- Denormalized owner-column mismatch on insert fails.
- Denormalized owner-column update after insert fails.
- Storage path update after insert fails.
- Service-role writes still trigger owner/path/release invariants.
- Service-role fulfillment/admin paths can still update entitlement fields while normal profile triggers block user edits.
- Student cannot update `has_used_trial` through profile update.
- Notification user update can change only `read_at`.
- Self-practice session student update can only archive through the allowed path.
- Suspended teacher/student cannot access normal views/RPCs or receive signed URLs.
- Suspended teacher/student cannot update their own profile through identity-table self-policies.
- Revoked admin fails `is_admin()` even when their Supabase JWT is still valid.
- Revoked admin cannot call signed URL functions or admin mutation RPCs.
- Admin revoke sets `admin_users.status = 'revoked'` and removes the `auth_user_roles` row atomically; `admin_users` row is preserved for audit trail.
- Admin suspension/reactivation writes audit log.
- Expired-teacher locked-state RPC returns only the expected narrow renewal/workspace summary.
- One auth user cannot become both teacher and student through parallel signup.
- Admin revoke keeps `admin_users` and `auth_user_roles` in sync.
- Deadline close and late-join activation use the same delivery lock and do not race into inconsistent submission rows.
- Release RPC updates parent submission release state before setting `grade_results.results_released_at`.
- Credit spend consumes included monthly lots before top-ups, and oldest-expiring top-ups before newer top-ups.
- Duplicate `payment_webhook_events(provider, idempotency_key)` cannot trigger a second fulfillment.
- A paid `purchase_orders` row points to exactly one winning successful `payment_attempts` row.
- `fulfillments.source_payment_attempt_id` matches the order's winning paid attempt.
- Manual admin grants create audit logs and do not masquerade as provider-paid purchases.
- Refund/reversal decisions create `payment_refunds` and `admin_audit_logs` rows.
- Processing retry from `failed_system_error` updates the same `batch_processing_runs` row and increments `retry_count`.
- Teacher/student cannot read `worker_jobs` directly.
- Normal authenticated users cannot insert/update/delete `worker_jobs`.
- Dead-letter worker job rows do not contain raw prompts, mark scheme text, signed URLs, storage paths, full provider payloads, or payment secrets.
- Teacher/student cannot read `ai_provider_calls` directly.
- `ai_provider_calls` rows cannot contain raw prompts, mark scheme text, signed URLs, answer image URLs, full provider payloads, raw model output, or payment secrets.
- Practice recommendation source links do not expose self-practice context after share revocation.
- Notification JSONB payload rejects keys outside the allowlist.
- Join-code preview/join endpoint is rate-limited and join codes are high-entropy.

---

## Implementation order

1. Confirm/apply the target schema from `11-database-schema.md`, including denormalized owner columns and indexes.
2. Enforce `grade_results.results_released_at` and the parent-submission release invariant.
3. Confirm required `self_practice_answer_images` exists; do not expose or create JSONB image-path surfaces.
4. Add provider/idempotency columns and unique constraints for `payment_webhook_events`, winning-attempt references, and `payment_refunds`.
5. Add `worker_jobs` with service-only policies, idempotency key uniqueness, and sanitized error constraints.
6. Add `ai_provider_calls` with service-only policies, cost/usage indexes, and sanitized metadata constraints.
7. Add mandatory `auth_user_roles` table and role/profile consistency triggers.
8. Add ownership-copy/immutability triggers, including storage path immutability.
9. Add column-immutability/invariant triggers for safe profile fields, `enrollments.joined_at`, notification payload allowlist and `read_at`, self-practice archive, and result-share reactivation checks.
10. Add audit-trigger actor-context convention for service-role/admin mutations.
11. Define provider-specific webhook idempotency key formulas.
12. Create helper functions in `private` schema using fully qualified object names.
13. Enable RLS and add command-specific base-table policies/grants in the same migration transaction per table group. Do not enable RLS in one live migration and add policies in a later migration.
14. For row-safe tables, add command-specific policies and grants; for Pattern B tables, add deny-all/no direct read policies where RPCs/views are the intended surface.
15. Implement service-role/RPC functions for critical workflows, including submit/reopen, answer upload metadata, self-practice session creation, enrollment activation with late-join backfill, processing retry, worker job enqueue/retry/dead-letter, AI provider call logging, payment fulfillment, webhook replay, refund/reversal, manual grant, and credit restoration.
16. Create sanitized Pattern B RPCs/views for mixed-sensitivity and product-value surfaces, plus any Pattern A `security_invoker` views only where base RLS is row-safe.
17. Create locked-state views/RPCs for expired teachers.
18. Switch client API grants atomically where possible: grant sanitized surfaces and revoke direct `authenticated` grants on raw mixed-sensitivity base tables in the same migration/release step.
19. Create private storage buckets and path conventions.
20. Implement signed URL and signed upload functions, including batch signed URL issuance, path-prefix assertions, short TTLs, rate limits, and mandatory admin evidence audit.
21. Add scheduled orphan-upload cleanup.
22. Write RLS test matrix.
23. Run tests with representative actors.

---

## Summary stance

Bujhchi's RLS should be strict, boring, and explicit.

The safest shape is:

- simple ownership predicates on denormalized hot tables;
- helper functions for shared relationship checks;
- no anonymous table access;
- no direct client writes to money/grading/processing state, assignment upload metadata, or self-practice session creation;
- signed URLs for sensitive file bytes;
- one broad but audited admin role in V1;
- self-practice private by default and shared only with connected teachers.

This gives the product enough security for real teacher/student data without turning V1 into an overbuilt permissions platform.
