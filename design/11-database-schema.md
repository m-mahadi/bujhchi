# Bujhchi - Database Schema

## Purpose

This note defines the first implementation schema for Bujhchi.

It is not meant to be clever. It is meant to protect the product truths we have already decided:

- teachers are the July 2026 launch wedge;
- students are global accounts, not children inside a teacher account;
- assignments are delivered to batches;
- grading creates durable learning facts;
- teacher tracking is derived from those facts;
- student self-practice is staged for the August 2026 student-practice launch.

The schema should be simple enough to build quickly, but strict enough that billing, submissions, grading, and privacy do not become messy later.

---

## Global choices

| Area | Decision |
|---|---|
| Database | PostgreSQL via Supabase |
| Auth | Supabase Auth owns `auth.users` |
| Storage | Supabase Storage; database stores storage paths |
| Primary keys | UUID, generated with `gen_random_uuid()` |
| Timestamps | `TIMESTAMPTZ`; `created_at` default `now()`; `updated_at` maintained by trigger |
| Deletes | Domain state columns, not generic `deleted_at` |
| RLS | Enabled on every user-facing table |
| Money | Store BDT in paisa: Tk 2,000 = `200000` |
| JSONB usage | Allowed for flexible grading structures, snapshots, and provider payloads |
| Workload | OLTP first; analytics derived from OLTP facts/read models |
| Queue state | Postgres-native queue plus app-owned `worker_jobs` ledger |
| Cache | Redis may cache/rate-limit ephemeral state only; never durable truth |

Use explicit domain states such as `archived`, `left`, `expired`, `revoked`, and `missed_not_submitted` instead of pretending everything is a soft delete.

## Database architecture stance

Bujhchi is primarily an OLTP product:

- user-facing reads/writes must be fast and strongly consistent;
- money, credits, permissions, grade release, and audit must be ACID-safe;
- heavy AI work is asynchronous, but its durable intent and result state live in Postgres;
- teacher analytics are derived from grading facts and should start as indexed queries or read models, not a separate analytics database.

Expected high-frequency access patterns:

| Access pattern | Frequency | Design response |
|---|---|---|
| Teacher dashboard by teacher/batch/status | High | Denormalized `teacher_id`, `batch_id`, status indexes |
| Student assignment dashboard | High | `submissions(student_id, batch_id, status, created_at DESC)` |
| Deadline close / processing pickup | Medium/high spikes | `worker_jobs` + batch/run status indexes |
| AI cost audit | Medium, business-critical | Append-only `ai_provider_calls` ledger by feature/provider/model |
| Signed URL authorization | High bursts | File metadata tables with owner IDs and strict indexes |
| Credit spending | Medium, high correctness | Row locks, credit ledger, partial uniqueness |
| Payment webhook handling | Medium, bursty | Provider idempotency key uniqueness |
| Class Diagnosis / progress | Medium | Stored delivery snapshot plus derived read models |

Postgres remains the source of truth. Redis is allowed only for ephemeral rate limits, cooldowns, short locks, and non-authoritative caches.

---

## Release staging

### July 23, 2026 teacher beta / private teacher launch

Active in July 2026:

- teacher accounts;
- student accounts;
- batches and enrollments;
- assignments and assignment deliveries;
- student assignment submissions;
- answer uploads and grading results;
- Class Diagnosis snapshots;
- teacher plans, credits, top-ups, and credit ledger;
- payment orders / attempts / fulfillment for teacher purchases;
- webhook idempotency;
- notifications;
- admin audit log;
- worker job ledger / dead-letter support.

### August 15, 2026 student-practice launch

Tables marked **[AUG-15]** are designed now but do not need active UI in July 2026:

- paper packs;
- self-practice sessions;
- self-practice answers;
- practice recommendations;
- result shares;
- student paper-pack fulfillment;
- parent / external payer links;
- Apple IAP handling.

The July 2026 app may show a **Practice Papers - Coming Soon** shell, but it should not activate the student commerce/practice loop yet.

---

## Naming conventions

- Table names are plural snake_case.
- Status fields are `TEXT` in the first implementation, with app-level enums and optional DB `CHECK` constraints.
- Foreign keys should use `ON DELETE RESTRICT` by default. Bujhchi preserves history.
- For high-read RLS paths, denormalized owner IDs are allowed when they make policies safer or faster.
- V1 does not support one Supabase auth identity acting as both teacher and student. Represent this with `auth_user_roles` and preserve it through service-owned profile creation flows; do not rely only on cross-table triggers.

---

# 1. Identity and roles

## `auth_user_roles`

Role registry for one Supabase auth identity.

| Column | Type | Notes |
|---|---|---|
| `auth_user_id` | UUID PK FK -> `auth.users(id)` | |
| `role` | TEXT NOT NULL | `teacher`, `student`, `admin` |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

Rules:

- One `auth.users.id` can have only one V1 role. In V1 this invariant is preserved by service-owned profile creation flows, not by cross-table DB constraints alone.
- Teacher/student/admin profile creation inserts the role row in the same transaction.
- `admin_users` is the source of truth for `is_admin()`, but `auth_user_roles(role = 'admin')` must stay in sync with active admin membership.
- Admin revoke removes/revokes both `admin_users` and the matching role row in one audited transaction.

## `teachers`

Teacher / tutor account. This is the July 2026 buyer and primary operator.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `auth_user_id` | UUID UNIQUE FK -> `auth.users(id)` | Supabase Auth identity |
| `full_name` | TEXT NOT NULL | |
| `email` | TEXT NOT NULL | Denormalized from auth for display/search |
| `phone` | TEXT | Optional |
| `account_status` | TEXT NOT NULL DEFAULT `active` | `active`, `suspended` |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

Indexes:

- unique: `auth_user_id`
- index: `email`

V1 identity rule:

- The same `auth.users.id` should not also appear in `students.auth_user_id`.
- If a real person needs both teacher and student behavior, they use separate accounts in V1.
- Suspended teachers lose normal app/RPC/signed URL access without deleting historical data.

## `students`

Global student account. A student can join many teachers' batches.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `auth_user_id` | UUID UNIQUE FK -> `auth.users(id)` | Supabase Auth identity |
| `full_name` | TEXT NOT NULL | |
| `email` | TEXT NOT NULL | |
| `phone` | TEXT | Optional |
| `account_status` | TEXT NOT NULL DEFAULT `active` | `active`, `suspended` |
| `has_used_trial` | BOOLEAN DEFAULT false | [AUG-15] one lifetime two-question trial |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

Indexes:

- unique: `auth_user_id`
- index: `email`
- optional later: normalized phone lookup for duplicate-student detection

V1 identity rule:

- The same `auth.users.id` should not also appear in `teachers.auth_user_id`.
- Suspended students lose normal app/RPC/signed URL access without deleting historical data.

## `admin_users`

Internal operator accounts.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `auth_user_id` | UUID UNIQUE FK -> `auth.users(id)` | |
| `full_name` | TEXT NOT NULL | |
| `email` | TEXT NOT NULL | |
| `status` | TEXT NOT NULL DEFAULT `active` | `active`, `revoked` |
| `revoked_at` | TIMESTAMPTZ | |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

Rules:

- `admin_users` rows must not be deleted because `admin_audit_logs.admin_user_id` FK is `ON DELETE RESTRICT`. Revoke by setting `status = 'revoked'`, `revoked_at`, and removing the matching `auth_user_roles` row in one audited transaction.

---

# 2. Batches and enrollments

## `batches`

A teacher-owned classroom group. This is the main operating unit of the teacher product.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `teacher_id` | UUID FK -> `teachers(id)` | Owner |
| `name` | TEXT NOT NULL | e.g. `Physics Saturday 4 PM` |
| `subject` | TEXT NOT NULL | Flexible text in V1 |
| `description` | TEXT | Optional |
| `join_code` | TEXT UNIQUE NOT NULL | Student join code; currently-active code for this batch |
| `join_code_rotated_at` | TIMESTAMPTZ | Last rotation time; NULL if never rotated |
| `status` | TEXT NOT NULL DEFAULT `active` | `active`, `archived` |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

Rules:

- Archived batches are read-only by default.
- Archived batches remain visible in history where needed.
- `join_code` generation must use a cryptographically secure random source over a 28-character unambiguous alphabet (digits 2-9 and uppercase consonants excluding O, I, and L to avoid visual ambiguity) and a code length of 10 characters. Effective keyspace ≈ 28^10 ≈ 2.96 × 10^14. Generate, attempt insert, retry on unique-constraint conflict.
- Join-code preview/join endpoints must be backend functions with rate limits: per-IP 10 attempts/minute and 100 attempts/hour, per authenticated user 20 attempts/hour. Use sliding-window counters (not fixed calendar minute/hour buckets) to prevent boundary-burst attacks. Exceeding limits returns a generic "too many attempts" response without revealing whether the code exists. Response latency for "code exists" vs "code does not exist" must be uniform (constant-time comparison plus a small fixed processing delay) to prevent timing-based enumeration.
- Join codes are rotatable. The teacher RPC `teacher_rotate_batch_join_code(batch_id)` generates a fresh code and updates `join_code` and `join_code_rotated_at`. Rotation requires an active teacher plan and `teachers.account_status = 'active'`. Suspended teachers cannot rotate. Already-`active` enrollments are unaffected by rotation. Rotation is the V1 affordance for a teacher who wants to stop new joiners (e.g., batch is full) without archiving.
- Effect on pending requests: rotation does NOT auto-reject existing `enrollments` rows with `status = 'requested'` — these are legitimate prior join requests the teacher can still accept or reject. Rotation only invalidates the OLD code string for future join attempts. If the teacher wants to clear pending requests as well, they reject them explicitly via the standard accept/reject flow.
- Active rate-limit counters and any short-lived join-code preview caches must be flushed for the affected batch on rotation so the old code stops working immediately.

Indexes:

- `batches(teacher_id, status)`
- unique: `join_code`

## `enrollments`

Relationship between one student and one batch.

One student + one batch = one row. If a student leaves and later rejoins, reactivate this row rather than creating a second enrollment.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `student_id` | UUID FK -> `students(id)` | |
| `batch_id` | UUID FK -> `batches(id)` | |
| `status` | TEXT NOT NULL DEFAULT `requested` | `requested`, `active`, `left`, `removed`, `rejected` |
| `requested_at` | TIMESTAMPTZ | Last join request time |
| `responded_at` | TIMESTAMPTZ | Last accept/reject time |
| `joined_at` | TIMESTAMPTZ | First accepted time |
| `last_activated_at` | TIMESTAMPTZ | Most recent activation/reactivation |
| `left_at` | TIMESTAMPTZ | Most recent student-initiated leave time |
| `removed_at` | TIMESTAMPTZ | Most recent teacher-initiated removal time |
| `removed_by_teacher_id` | UUID FK -> `teachers(id)` | Teacher who performed the removal; required when status = 'removed' |
| `with_access_revoked` | BOOLEAN NOT NULL DEFAULT false | When status = 'removed', set true to revoke student's read access to historical submissions in this batch from the moment of removal |
| `rejected_at` | TIMESTAMPTZ | Most recent rejection time |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

Constraints and indexes:

- unique: `enrollments(student_id, batch_id)`
- index: `enrollments(batch_id, status)`
- index: `enrollments(student_id, batch_id, status)`
- check: `status = 'removed'` requires `removed_at IS NOT NULL AND removed_by_teacher_id IS NOT NULL`
- check: `with_access_revoked = true` requires `status = 'removed'`
- check: `status = 'left'` requires `left_at IS NOT NULL`
- check: `status = 'rejected'` requires `rejected_at IS NOT NULL`

Status semantics (authoritative; doc 03 defers to this section):

- `requested` — student requested to join; no batch access.
- `active` — student has full access to assignments in the batch.
- `left` — student-initiated departure. Retains read-only access to their own historical submissions in this batch. No new assignments delivered.
- `removed` — teacher-initiated removal (`removed_by_teacher_id`, `removed_at` set). By default the student retains read-only access to their own historical submissions; if `with_access_revoked = true` the student loses read access to submissions in this batch from `removed_at` onward. This option exists for documented misconduct cases; it is not the default.
- `rejected` — teacher rejected a join request; no batch access; not the same as `removed`.

History rule:

- Leaving a batch stops future work from being added for that student in that batch.
- Historical submissions/results remain visible to the teacher for that batch regardless of `left`, `removed`, or `with_access_revoked` state. `with_access_revoked` is a student-side access flag only.
- Student-side read access to their own historical submissions is preserved for `left` and for `removed` with `with_access_revoked = false`. For `removed` with `with_access_revoked = true`, student loses access from `removed_at` onward.

Status transition rules (authoritative):

- `requested → active`: teacher accept, via `teacher_set_enrollment_status` RPC. Sets `joined_at` (if NULL), `last_activated_at`, `responded_at`. Triggers late-join backfill.
- `requested → rejected`: teacher reject, via the same RPC. Sets `rejected_at`, `responded_at`.
- `active → left`: NOT supported in V1 (students cannot self-leave). May be added later behind a student-initiated RPC.
- `active → removed`: teacher remove, via `teacher_remove_student_from_batch(batch_id, student_id, with_access_revoked)` RPC. Sets `removed_at`, `removed_by_teacher_id`, `with_access_revoked` (boolean argument). If `with_access_revoked = true`, the same transaction must deactivate any `result_shares` rows between this student and this teacher where the student has no other qualifying enrollment (see connected-teacher rule).
- `left → active`: re-activation, via the same teacher accept RPC if the student submits a new join request. The existing row's status flips back to `requested` first (by `student_request_join_batch_again` RPC) then to `active` on teacher accept.
- `removed → active`: re-activation, same path as `left → active`. If the prior removal had `with_access_revoked = true`, re-activation does NOT automatically restore previously suspended `result_shares`; the student must re-share if desired.
- `rejected → requested`: student may re-apply via `student_request_join_batch_again(batch_id)` RPC, subject to per-`(student_id, batch_id)` anti-spam: maximum 3 reapplies within any rolling 30-day window for that specific pair. The cap is per-pair, not per-student globally, so a student trying to join many batches is not penalized. The RPC resets the existing row to `requested`, updates `requested_at`, and records the reapply timestamp in a small `enrollment_reapply_attempts` audit table (or by counting `requested_at` updates in the existing row's history if a side-effect-free pattern is preferred).
- `with_access_revoked` toggle: a teacher MAY toggle this flag on a `removed` enrollment via `teacher_update_removal_access(enrollment_id, with_access_revoked)` RPC. Authorization: the calling teacher must own the batch the enrollment belongs to (`batches.teacher_id = current_teacher_id()`) and have `teachers.account_status = 'active'`. The teacher does NOT need to be the same teacher who performed the original removal — co-teachers in future multi-teacher batch models are not yet supported in V1 but the rule generalizes cleanly. Toggling true → false restores student read access to historical submissions in that batch. Toggling false → true revokes it from that moment onward AND, in the same transaction, deactivates any active `result_shares` rows between this student and this teacher where the student no longer has any qualifying enrollment (applying the connected-teacher rule fresh). Toggling true → false does NOT automatically reactivate previously suspended `result_shares`; the student must re-share if desired. Each toggle writes an `admin_audit_logs` row with `action_type = 'enrollment_access_toggled'`, `target_entity_type = 'enrollment'`, `target_entity_id = enrollment.id`, and `metadata` containing the prior and new `with_access_revoked` values and the acting teacher id. `admin_audit_logs.admin_user_id` is NULL for teacher-initiated audited actions, and the metadata field carries the teacher id explicitly; the audit log is reused for both admin and high-stakes teacher actions to avoid a second nearly-identical table in V1.
- Direct client UPDATEs on `enrollments` are forbidden by RLS in V1. All transitions go through service-definer RPCs above.

Late-join rule:

- If an enrollment becomes `active` after an assignment delivery has already been published, create `submissions` and `submission_answers` for that student only for still-open deliveries whose deadline has not passed.
- Do not backfill closed or completed deliveries for late joiners.
- `joined_at` is set the first time the row becomes `active` and is immutable after set. It is the durable proof that the relationship was accepted at least once.
- Enrollment status changes are RPC/service controlled in V1. No normal authenticated user should directly update `enrollments.status`.

---

# 3. Assignments

## `assignments`

Reusable teacher-owned assignment content. It is separate from delivery to a batch.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `teacher_id` | UUID FK -> `teachers(id)` | Owner |
| `title` | TEXT NOT NULL | |
| `subject` | TEXT | Flexible V1 text |
| `description` | TEXT | Optional |
| `qp_storage_path` | TEXT NOT NULL | Uploaded question paper PDF |
| `ms_storage_path` | TEXT NOT NULL | Uploaded mark scheme PDF |
| `qp_file_size_bytes` | INTEGER | Upload validation / storage observability |
| `ms_file_size_bytes` | INTEGER | Upload validation / storage observability |
| `qp_sha256` | TEXT | Reproducibility / tamper detection |
| `ms_sha256` | TEXT | Reproducibility / tamper detection |
| `draft_extraction` | JSONB | Raw AI extraction before teacher confirms |
| `extraction_status` | TEXT NOT NULL DEFAULT `pending` | `pending`, `extracting`, `extracted`, `confirmed`, `failed` |
| `total_max_marks` | INTEGER | Cached after confirmation; recompute from questions when edited |
| `status` | TEXT NOT NULL DEFAULT `draft` | `draft`, `ready`, `archived` |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

Rules:

- Before confirmation, extracted structure lives in `draft_extraction`.
- After teacher confirmation, real rows are created in `assignment_questions`.
- Existing `assignment_questions` should not be edited after the assignment has any delivery. To change delivered content, duplicate the assignment and edit the duplicate.
- File hashes are not user-facing. They support grading reproducibility, dispute debugging, and storage integrity checks.

Indexes:

- `assignments(teacher_id, status, created_at DESC)`

## `assignment_questions`

One selected full-question item inside an assignment. Subparts remain embedded JSONB in V1.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `assignment_id` | UUID FK -> `assignments(id)` | |
| `question_number` | TEXT NOT NULL | e.g. `1`, `3(b)`, `5` |
| `display_order` | INTEGER NOT NULL | |
| `max_marks` | INTEGER NOT NULL | |
| `topic` | TEXT | Teacher-confirmed broad topic |
| `subtopic` | TEXT | Optional teacher/AI inferred |
| `subpart_structure` | JSONB NOT NULL DEFAULT `[]` | `[{label, max_marks, rubric_hint}]` |
| `rubric_notes` | TEXT | Extracted mark-scheme guidance |
| `is_selected` | BOOLEAN NOT NULL DEFAULT true | Teacher can deselect before delivery |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

Constraints and indexes:

- unique: `assignment_questions(assignment_id, display_order)`
- index: `assignment_questions(assignment_id, is_selected)`
- check: `max_marks > 0`

Implementation note:

- `total_max_marks` on `assignments` is a cache. Recompute after teacher edits the selected questions. Do not treat it as independent truth.

---

# 4. Assignment deliveries and processing

## `assignment_deliveries`

One concrete release of one assignment to one batch.

This table owns the batch-specific deadline, frozen question snapshot, processing outcome, and Class Diagnosis snapshot.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `assignment_id` | UUID FK -> `assignments(id)` | Source assignment |
| `batch_id` | UUID FK -> `batches(id)` | Receiving batch |
| `teacher_id` | UUID FK -> `teachers(id)` | Denormalized owner for RLS/perf |
| `published_by_teacher_id` | UUID FK -> `teachers(id)` | Usually same as `teacher_id` |
| `deadline` | TIMESTAMPTZ NOT NULL | |
| `published_at` | TIMESTAMPTZ | |
| `closed_at` | TIMESTAMPTZ | Deadline close / lock time |
| `status` | TEXT NOT NULL DEFAULT `draft` | `draft`, `published`, `closed`, `held`, `processing`, `completed`, `failed` |
| `estimated_credit_usage` | INTEGER | Active enrolled students x selected questions at publish |
| `actual_credits_consumed` | INTEGER NOT NULL DEFAULT 0 | Updated after processing |
| `questions_snapshot` | JSONB NOT NULL DEFAULT `[]` | Frozen selected question structure at publish |
| `class_diagnosis_snapshot` | JSONB | Generated after processing |
| `class_diagnosis_generated_at` | TIMESTAMPTZ | |
| `class_diagnosis_model_id` | TEXT | Internal |
| `class_diagnosis_prompt_version` | TEXT | Registry prompt slug + semver, e.g. `class_diagnosis@1.0.0` |
| `class_diagnosis_output_schema_version` | TEXT | Structured output schema version |
| `class_diagnosis_quality_summary` | JSONB NOT NULL DEFAULT `{}` | Internal counts/flags explaining eligible/excluded data |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

Constraints and indexes:

- unique: `assignment_deliveries(assignment_id, batch_id)` for V1
- index: `assignment_deliveries(teacher_id, status, deadline)`
- index: `assignment_deliveries(batch_id, status, deadline)`

Rules:

- The V1 uniqueness constraint prevents delivering the same assignment to the same batch twice. If teachers later need to repeat an assignment for reteaching/retesting, relax this constraint and update delivery/deadline state logic. Teacher-facing UX note: if a teacher tries to re-deliver after a failed processing run is resolved, the existing delivery row is reused (no new row needed). For a deliberate re-attempt against the same material, the V1 affordance is "Duplicate assignment" — the teacher duplicates the source `assignments` row, which creates a new `assignment_id` eligible for fresh delivery to the same batch.
- `questions_snapshot` is frozen after publish.
- Old deliveries must not silently change if the reusable assignment is later duplicated or edited.
- Class Diagnosis is generated once after processing and stored as a stable snapshot.
- `class_diagnosis_snapshot` is intentionally NOT auto-invalidated when downstream grading facts change. If a `grade_result` is repaired by admin (e.g., credit restoration with re-grading, or a future override path), the snapshot does not automatically update. Snapshot regeneration is an explicit admin-only action `admin_regenerate_class_diagnosis(assignment_delivery_id)`. Regeneration MUST preserve the prior snapshot in full (not just metadata), via the `class_diagnosis_snapshot_history` table below. Routine teacher activity never triggers regeneration.

### `class_diagnosis_snapshot_history`

Append-only history of replaced Class Diagnosis snapshots. Populated only when admin regenerates a diagnosis.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `assignment_delivery_id` | UUID FK -> `assignment_deliveries(id)` | |
| `superseded_snapshot` | JSONB NOT NULL | The full prior `class_diagnosis_snapshot` content |
| `superseded_generated_at` | TIMESTAMPTZ NOT NULL | Prior `class_diagnosis_generated_at` |
| `superseded_prompt_version` | TEXT | Prior `class_diagnosis_prompt_version` |
| `superseded_output_schema_version` | TEXT | Prior `class_diagnosis_output_schema_version` |
| `superseded_quality_summary` | JSONB NOT NULL DEFAULT `{}` | Prior `class_diagnosis_quality_summary` |
| `replaced_by_admin_user_id` | UUID FK -> `admin_users(id)` | |
| `replaced_at` | TIMESTAMPTZ NOT NULL DEFAULT `now()` | |
| `reason` | TEXT NOT NULL | Admin-supplied reason for regeneration |

Indexes:

- `class_diagnosis_snapshot_history(assignment_delivery_id, replaced_at DESC)`

Rules:

- The `admin_regenerate_class_diagnosis` RPC must, in one transaction: copy the current `class_diagnosis_*` fields from `assignment_deliveries` into a new `class_diagnosis_snapshot_history` row, write the new diagnosis bytes onto `assignment_deliveries`, and write an `admin_audit_logs` row with `action_type = 'class_diagnosis_regenerated'` referencing the history row.
- If `class_diagnosis_snapshot IS NULL` (never generated), the RPC may write the new snapshot without a history row.
- Append-only: no UPDATE/DELETE on `class_diagnosis_snapshot_history` from the application.
- The teacher-facing UI always shows the current snapshot; history is admin-only.
- `class_diagnosis_*` fields use a prefix to distinguish diagnosis-generation metadata from per-answer grading metadata.
- Delivery status must be maintained by service-owned delivery/run transition functions that lock the delivery and latest active `batch_processing_runs` row together. Add a trigger or invariant check so direct table updates cannot leave `assignment_deliveries.status` inconsistent with the latest active run.
- Delivery-level `status = 'held'` is a teacher-facing aggregate. The exact hold reason lives on the latest active `batch_processing_runs.status`, such as `held_inactive_plan` or `held_insufficient_credits`.
- Because `held` is derived from the processing run, the app/service job must maintain it when a run moves into or out of a held state. Do not let delivery status and latest run status drift.

## `batch_processing_runs`

One attempt to process one assignment delivery after deadline.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `assignment_delivery_id` | UUID FK -> `assignment_deliveries(id)` | |
| `teacher_id` | UUID FK -> `teachers(id)` | Denormalized owner for RLS/perf; copied from delivery |
| `batch_id` | UUID FK -> `batches(id)` | Denormalized owner for RLS/perf; copied from delivery |
| `status` | TEXT NOT NULL | `ready_to_evaluate`, `held_inactive_plan`, `held_insufficient_credits`, `processing`, `completed`, `failed_system_error` |
| `submitted_answer_count` | INTEGER NOT NULL DEFAULT 0 | Chargeable candidates before unreadable/system outcomes |
| `required_credit_count` | INTEGER NOT NULL DEFAULT 0 | Needed to start/continue processing |
| `credits_consumed` | INTEGER NOT NULL DEFAULT 0 | Final debited amount |
| `initiated_by` | TEXT NOT NULL DEFAULT `system` | `system`, `teacher_manual`, `admin` |
| `started_at` | TIMESTAMPTZ | |
| `completed_at` | TIMESTAMPTZ | |
| `failed_at` | TIMESTAMPTZ | |
| `failure_reason` | TEXT | |
| `retry_count` | INTEGER NOT NULL DEFAULT 0 | |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

Constraints and indexes:

- index: `batch_processing_runs(assignment_delivery_id, created_at DESC)`
- index: `batch_processing_runs(teacher_id, status, created_at DESC)`
- partial unique index: one active run per delivery where status in `ready_to_evaluate`, `held_inactive_plan`, `held_insufficient_credits`, `processing`

Processing rules:

- If both plan inactive and credits insufficient, `held_inactive_plan` wins.
- One classroom batch is processed whole or held whole. No partial batch grading.
- Credit check/spend must happen inside a DB transaction using `SELECT FOR UPDATE` on relevant `credit_lots`.

---

# 5. Submissions and answers

## `submissions`

One student's work for one assignment delivery.

Rows are created for all active enrolled students when the delivery is published. This makes missed work and blank work explicit.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `student_id` | UUID FK -> `students(id)` | |
| `assignment_delivery_id` | UUID FK -> `assignment_deliveries(id)` | |
| `teacher_id` | UUID FK -> `teachers(id)` | Denormalized owner for RLS/perf; copied from delivery |
| `batch_id` | UUID FK -> `batches(id)` | Denormalized owner for RLS/perf; copied from delivery |
| `status` | TEXT NOT NULL DEFAULT `not_started` | See below |
| `submitted_at` | TIMESTAMPTZ | Explicit submit |
| `auto_submitted_at` | TIMESTAMPTZ | Deadline auto-submit when work exists |
| `last_reopened_at` | TIMESTAMPTZ | If student reopens before deadline |
| `reopen_count` | INTEGER NOT NULL DEFAULT 0 | |
| `locked_at` | TIMESTAMPTZ | Frozen for processing |
| `results_ready_at` | TIMESTAMPTZ | Feedback visible |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

Status values:

- `not_started` - no work yet;
- `in_progress` - at least one answer upload exists, not submitted;
- `submitted` - student pressed Submit;
- `locked_for_processing` - deadline closed and submission is frozen;
- `results_ready` - grading completed / feedback visible;
- `missed_not_submitted` - no work existed by deadline.

Notes:

- Reopening before deadline should move the submission back to `in_progress` and increment `reopen_count`.
- Reopening is forbidden after `locked_at` is set.
- Auto-submit is represented by `auto_submitted_at`, not by a separate status.
- If no answer uploads exist by deadline, status becomes `missed_not_submitted`.
- `locked_at` is only for submissions that have work to process. `missed_not_submitted` submissions should not receive `locked_at`; they are closed by status, not locked for grading.

Constraints and indexes:

- unique: `submissions(student_id, assignment_delivery_id)`
- index: `submissions(teacher_id, batch_id, status)`
- index: `submissions(assignment_delivery_id, status)`
- index: `submissions(student_id, batch_id, status, created_at DESC)`
- check: if `locked_at IS NOT NULL`, status must be `locked_for_processing` or `results_ready`

## `submission_answers`

One answer slot per assigned question per submission.

These rows are pre-created at publish time alongside submissions.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `submission_id` | UUID FK -> `submissions(id)` | |
| `assignment_question_id` | UUID FK -> `assignment_questions(id)` | |
| `teacher_id` | UUID FK -> `teachers(id)` | Denormalized owner for RLS/perf; copied from submission |
| `batch_id` | UUID FK -> `batches(id)` | Denormalized owner for RLS/perf; copied from submission |
| `student_id` | UUID FK -> `students(id)` | Denormalized owner for RLS/perf; copied from submission |
| `status` | TEXT NOT NULL DEFAULT `not_started` | See below |
| `awarded_marks` | INTEGER | Resolved display marks; 0 for blank |
| `max_marks` | INTEGER NOT NULL | Copied from delivery snapshot/question at publish |
| `resolved_at` | TIMESTAMPTZ | When final status/marks were set |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

Status values:

| Status | Meaning | Credit charged? |
|---|---|---|
| `not_started` | Pre-created slot, no upload yet | No |
| `uploaded` | Current upload exists, awaiting grading | Not yet |
| `blank` | Deadline passed/submitted without answer | No |
| `graded` | Current upload graded successfully | Yes |
| `input_unreadable` | Grading attempted; submitted image unusable | Yes |
| `system_failure` | Infrastructure/model failure | No |

Source-of-truth rule:

- `grade_results.awarded_marks` is the original AI grading output.
- `submission_answers.awarded_marks` is the resolved value used for displays and totals.
- In V1, because there is no grade override, `submission_answers.awarded_marks` is copied from `grade_results.awarded_marks` for graded answers, and set to `0` for blank answers.
- If future mock/review override exists, it should update resolved marks without mutating the original `grade_results`.

Constraints and indexes:

- unique: `submission_answers(submission_id, assignment_question_id)`
- index: `submission_answers(teacher_id, batch_id, status)`
- index: `submission_answers(student_id, status, created_at DESC)`
- index: `submission_answers(submission_id, status)`
- check: `awarded_marks IS NULL OR awarded_marks >= 0`
- check: `max_marks > 0`

## `answer_uploads`

One logical handwritten answer for one assigned full question.

This is the teacher-side billable unit. One current `AnswerUpload` graded or judged input-unreadable consumes one teacher credit.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `submission_answer_id` | UUID FK -> `submission_answers(id)` | |
| `student_id` | UUID FK -> `students(id)` | Denormalized owner for RLS/perf; copied from submission |
| `teacher_id` | UUID FK -> `teachers(id)` | Denormalized owner for RLS/perf; copied from submission answer |
| `batch_id` | UUID FK -> `batches(id)` | Denormalized owner for RLS/perf; copied from submission answer |
| `is_current` | BOOLEAN NOT NULL DEFAULT true | False after student replaces upload before deadline |
| `outcome_type` | TEXT | NULL/pending, `graded`, `input_unreadable`, `system_failure` |
| `outcome_message` | TEXT | User-facing message for unreadable/system states |
| `grading_error` | JSONB | Debug payload for system failures |
| `uploaded_at` | TIMESTAMPTZ | |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

Constraints and indexes:

- partial unique index: `UNIQUE (submission_answer_id) WHERE is_current = true`
- index: `answer_uploads(teacher_id, batch_id, created_at DESC)`
- index: `answer_uploads(submission_answer_id, is_current)`
- index: `answer_uploads(student_id, created_at DESC)`
- index: `answer_uploads(outcome_type)`

Rules:

- `student_id` is copied from the parent submission at insert time and should be immutable.
- `GradeResult` exists only when `outcome_type = 'graded'`.
- `outcome_type` may be NULL while grading is pending. If non-null, it must be one of `graded`, `input_unreadable`, or `system_failure`.
- `input_unreadable` still consumes credit because the model attempted to grade submitted input.
- `system_failure` does not consume credit; if a credit was reserved/spent, it must be restored through `credit_transactions`.

## `answer_upload_images`

One image file inside one logical answer upload. A long answer may have multiple images.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `answer_upload_id` | UUID FK -> `answer_uploads(id)` | |
| `student_id` | UUID FK -> `students(id)` | Denormalized owner for RLS/perf; copied from answer upload |
| `teacher_id` | UUID FK -> `teachers(id)` | Denormalized owner for RLS/perf; copied from answer upload |
| `batch_id` | UUID FK -> `batches(id)` | Denormalized owner for RLS/perf; copied from answer upload |
| `storage_path` | TEXT NOT NULL | Supabase Storage path |
| `mime_type` | TEXT | Validated upload MIME type |
| `file_size_bytes` | INTEGER | Upload size guard / cost control |
| `sha256` | TEXT | File integrity and grading reproducibility |
| `width_px` | INTEGER | Optional image metadata |
| `height_px` | INTEGER | Optional image metadata |
| `page_order` | INTEGER NOT NULL DEFAULT 1 | |
| `created_at` | TIMESTAMPTZ | |

Constraints and indexes:

- unique: `answer_upload_images(answer_upload_id, page_order)`
- index: `answer_upload_images(teacher_id, batch_id, created_at DESC)`
- index: `answer_upload_images(student_id, created_at DESC)`
- check: `page_order > 0`
- check: `file_size_bytes IS NULL OR file_size_bytes > 0`
- app-level guard: cap images per logical answer to control cost and abuse
- V1 recommended cap: maximum 10 images per logical answer upload
- accepted formats and size limits are enforced by upload-init/finalize endpoints, not by open Storage writes.

---

# 6. Grade results

## `grade_results`

AI grading output for one current answer upload.

Only created for successful grading. Not created for blank, input-unreadable, or system-failure outcomes.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `answer_upload_id` | UUID UNIQUE FK -> `answer_uploads(id)` | One-to-one |
| `teacher_id` | UUID FK -> `teachers(id)` | Denormalized owner for RLS/perf; copied from answer upload |
| `batch_id` | UUID FK -> `batches(id)` | Denormalized owner for RLS/perf; copied from answer upload |
| `student_id` | UUID FK -> `students(id)` | Denormalized owner for RLS/perf; copied from answer upload |
| `awarded_marks` | INTEGER NOT NULL | Original AI-awarded marks |
| `max_marks` | INTEGER NOT NULL | |
| `student_feedback` | TEXT NOT NULL | Student-facing explanation |
| `tags` | JSONB NOT NULL DEFAULT `[]` | Topic/problem/lost-mark tags |
| `subpart_breakdown` | JSONB NOT NULL DEFAULT `{}` | Embedded subpart marks/feedback |
| `analytics_status` | TEXT NOT NULL DEFAULT `eligible` | `eligible`, `excluded_low_confidence`, `excluded_validation_warning`, `excluded_admin_hold` |
| `quality_flags` | JSONB NOT NULL DEFAULT `[]` | Internal data-quality warnings |
| `tag_normalization_version` | TEXT | Version of tag normalization rules |
| `provider` | TEXT | AI provider used |
| `provider_request_id` | TEXT | Provider trace ID if safe to store |
| `ai_provider_call_id` | UUID FK -> `ai_provider_calls(id)` | Successful provider call used for this grade |
| `model_id` | TEXT | Internal |
| `prompt_version` | TEXT | Registry prompt slug + semver, e.g. `assignment_grading@1.0.0` |
| `output_schema_version` | TEXT | Structured output schema version used to validate/normalize |
| `grading_adapter_version` | TEXT | Bujhchi grading adapter/version |
| `question_snapshot_hash` | TEXT | Hash of delivered question/rubric context |
| `mark_scheme_hash` | TEXT | Hash of mark scheme input used for grading |
| `input_image_hashes` | JSONB NOT NULL DEFAULT `[]` | Ordered hashes of graded images |
| `confidence_score` | FLOAT | Internal; not shown to teachers |
| `raw_model_output` | JSONB | Restricted audit/debug; never client-facing |
| `results_released_at` | TIMESTAMPTZ | Student visibility marker; set only after parent submission is results-ready |
| `graded_at` | TIMESTAMPTZ | |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

Tag object shape:

```json
{
  "tag_type": "lost_mark_reason",
  "raw_label": "Missing units in final answer",
  "normalized_key": "missing_units",
  "confidence": 0.91,
  "normalization_status": "normalized",
  "evidence": {
    "question_numbers": ["3", "5"],
    "subparts": ["(b)"]
  }
}
```

Allowed `tag_type` values:

- `topic`
- `subtopic`
- `problem_area`
- `lost_mark_reason`

Tag data-quality rules:

- `normalized_key` should be lowercase snake_case.
- `normalization_status` should be one of `normalized`, `raw_only`, or `rejected`.
- Only `normalized` tags with a non-empty `normalized_key` participate in cross-student aggregation.
- Duplicate `(tag_type, normalized_key)` pairs inside one grade result should be collapsed by the grading normalizer.
- `raw_label` is retained for audit/debug and individual explanation, but it is not the aggregation key.
- `confidence` is internal and may be used to suppress weak insights or representative examples.

Subpart breakdown shape:

```json
{
  "(a)": { "awarded_marks": 2, "max_marks": 2, "feedback_text": "Correct method and units." },
  "(b)": { "awarded_marks": 1, "max_marks": 3, "feedback_text": "Method correct but unit missing." }
}
```

Constraints and indexes:

- unique: `answer_upload_id`
- index: `grade_results(teacher_id, batch_id, created_at DESC)`
- index: `grade_results(student_id, results_released_at, created_at DESC)`
- check: `awarded_marks >= 0`
- check: `max_marks > 0`
- check: `awarded_marks <= max_marks`
- optional GIN index later: `grade_results(tags)` if tag queries become slow

Reproducibility rules:

- Store enough hashes/versions to explain how a grade was produced without exposing raw mark schemes to clients.
- `prompt_version` must reference a production prompt version in the file-based prompt registry, not `latest`.
- `output_schema_version` should change whenever the expected structured grading output shape changes.
- `analytics_status` controls whether this row is eligible for teacher-facing aggregate analytics. It does not by itself control student result visibility.
- `quality_flags` should describe why a result or tag was excluded/suppressed without storing raw prompt, mark scheme, or provider payloads.
- Do not log or expose raw prompts, raw mark scheme text, signed URLs, or full provider payloads through teacher/student/admin routine views.
- `raw_model_output` is restricted debug evidence and should be accessible only through audited support paths.

Pre-grading hash verification (authoritative; required before the July 23, 2026 teacher launch):

- Before sending mark scheme or question paper bytes to the AI provider, the grading worker must:
  1. fetch the file bytes from Storage;
  2. compute SHA-256 over the fetched bytes;
  3. compare against the stored `assignments.ms_sha256` / `assignments.qp_sha256` (or self-practice equivalents);
  4. on mismatch, do NOT proceed to grading; mark the relevant `batch_processing_runs` row as `failed_system_error` with `failure_reason = 'mark_scheme_hash_mismatch'` (or `question_paper_hash_mismatch`), and create an `admin_audit_logs` row with `action_type = 'storage_integrity_failure'`.
- The same rule applies to answer images: compute SHA-256 over fetched bytes and compare against `answer_upload_images.sha256` before they reach the provider. Mismatch means the file does not match what was uploaded; do not silently proceed.
- These verifications are not optional and are not skippable in V1. Hashes recorded on `grade_results` (`mark_scheme_hash`, `input_image_hashes`) are the verified hashes used at grading time, not just the upload-time hashes.
- Hash-mismatch incidents are treated as security events, not ordinary system failures. They should never consume a teacher credit.

Cached parsed artifacts (self-practice repeated-paper optimization) MUST include the source file's SHA-256 in the cache key, e.g. `cache_key = sha256(file_kind || '|' || file_sha256 || '|' || parser_version)`. A cache hit therefore proves the cached parse came from a file with the same hash as the current upload. The grading worker still computes the hash of the freshly fetched file before consulting the cache. If the computed hash does not match an existing cache entry, that is a cache miss (not a security event) and the parse runs fresh. If the computed hash does not match the hash stored on the originating database row (`assignments.qp_sha256` / `ms_sha256`, `self_practice_sessions.qp_sha256` / `ms_sha256`), that IS a security event per the rules above, regardless of cache state.

Release invariant:

- `results_released_at` may be non-null only after the parent submission is `results_ready` and has `results_ready_at`.
- Service release updates the parent submission first, then sets `grade_results.results_released_at` for that submission.
- Student-facing grade-result surfaces must check `results_released_at is not null`.

---

# 7. Teacher billing and credits

## `teacher_plan_periods`

One paid 30-day teacher platform period.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `teacher_id` | UUID FK -> `teachers(id)` | |
| `started_at` | TIMESTAMPTZ NOT NULL | |
| `expires_at` | TIMESTAMPTZ NOT NULL | |
| `status` | TEXT NOT NULL DEFAULT `active` | `active`, `expired`, `revoked` |
| `included_credits_granted` | INTEGER NOT NULL DEFAULT 500 | |
| `purchase_order_id` | UUID FK -> `purchase_orders(id)` | Nullable for admin-granted plan |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

Indexes:

- `teacher_plan_periods(teacher_id, status, expires_at DESC)`

Rules:

- Active workspace access depends on an active plan period.
- Plan expiry locks access, not data.
- When a teacher plan period is created, the system should also create exactly one included `credit_lot` linked by `teacher_plan_period_id`.
- That included credit lot should receive a positive `credit_transactions` row of type `grant`, so the credit grant is auditable.

## `credit_lots`

A bucket of teacher answer-check credits.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `teacher_id` | UUID FK -> `teachers(id)` | |
| `origin` | TEXT NOT NULL | `included`, `topup`, `admin_granted` |
| `granted_amount` | INTEGER NOT NULL | |
| `remaining_amount` | INTEGER NOT NULL | Mutated only with transaction ledger |
| `granted_at` | TIMESTAMPTZ NOT NULL DEFAULT `now()` | |
| `expires_at` | TIMESTAMPTZ NOT NULL | |
| `teacher_plan_period_id` | UUID FK -> `teacher_plan_periods(id)` | Required for included lots |
| `purchase_order_id` | UUID FK -> `purchase_orders(id)` | Required for top-up lots |
| `status` | TEXT NOT NULL DEFAULT `active` | `active`, `exhausted`, `expired`, `revoked` |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

Constraints and indexes:

- check: `granted_amount > 0`
- check: `remaining_amount >= 0 AND remaining_amount <= granted_amount`
- check: `origin = 'included'` requires `teacher_plan_period_id IS NOT NULL`
- check: `origin = 'topup'` requires `purchase_order_id IS NOT NULL`
- check: `origin = 'admin_granted'` allows both `teacher_plan_period_id` and `purchase_order_id` to be NULL when appropriate
- index: `credit_lots(teacher_id, status, origin, expires_at)`

Spend order:

1. included lots first;
2. then non-included lots by earliest `expires_at`;
3. if multiple lots have the same expiry, spend the older lot first using `created_at ASC`, then `id ASC` as the final deterministic tie-breaker;
4. do not spend top-up lots while teacher plan is inactive.

Canonical ordering:

```sql
ORDER BY
  CASE WHEN origin = 'included' THEN 0 ELSE 1 END,
  expires_at ASC NULLS LAST,
  created_at ASC,
  id ASC
```

Plan access rule:

- No teacher credits are spendable while the teacher plan is inactive.
- Included credits expire with the plan period.
- Top-up credits remain preserved until their own expiry, but remain unusable until the teacher renews the platform plan.

Restore rule:

- Restores should be positive `credit_transactions` on the original affected credit lot when possible.
- Do not create a separate `credit_lots.origin = 'restored'` path in V1. If a restoration cannot be tied to an original lot, use `origin = 'admin_granted'` with an admin audit note.

## `credit_transactions`

Append-only credit ledger. This is required for audit, support, restoration, and disputes.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `teacher_id` | UUID FK -> `teachers(id)` | Denormalized for query/audit |
| `credit_lot_id` | UUID FK -> `credit_lots(id)` | |
| `batch_processing_run_id` | UUID FK -> `batch_processing_runs(id)` | Nullable for admin/expiry actions |
| `answer_upload_id` | UUID FK -> `answer_uploads(id)` | Nullable; set if tracking per-answer spend |
| `delta_amount` | INTEGER NOT NULL | Negative for spend, positive for restore/grant adjustment |
| `transaction_type` | TEXT NOT NULL | `grant`, `spend`, `restore`, `admin_adjustment`, `expiry`, `revoke` |
| `reason` | TEXT | Human-readable/admin-facing |
| `created_by_admin_user_id` | UUID FK -> `admin_users(id)` | Nullable |
| `created_at` | TIMESTAMPTZ | |

Rules:

- Every mutation of `credit_lots.remaining_amount` should have a matching `credit_transactions` row.
- Batch spend happens in the same DB transaction as row locks on `credit_lots`.
- `transaction_type = 'spend'` for a grading outcome should always include `answer_upload_id`.
- Non-grading ledger rows such as plan grants, expiry, broad admin adjustments, or failed-run restorations may leave `answer_upload_id` NULL.
- This table is append-only; do not edit historical transactions.
- A successful grading spend should be unique per `(batch_processing_run_id, answer_upload_id)` so worker retries cannot double-charge.

Indexes:

- `credit_transactions(teacher_id, created_at DESC)`
- `credit_transactions(credit_lot_id, created_at DESC)`
- `credit_transactions(batch_processing_run_id)`
- partial unique: `credit_transactions(batch_processing_run_id, answer_upload_id)` where `transaction_type = 'spend' AND answer_upload_id IS NOT NULL`

---

# 8. Payments and fulfillment

## `purchase_orders`

Immutable purchase intent. The item being bought is snapshotted when the order is created.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `beneficiary_auth_user_id` | UUID FK -> `auth.users(id)` | Account receiving benefit |
| `beneficiary_type` | TEXT NOT NULL | `teacher`, `student` |
| `teacher_id` | UUID FK -> `teachers(id)` | Set when beneficiary is teacher |
| `student_id` | UUID FK -> `students(id)` | [AUG-15] set when beneficiary is student |
| `payer_email` | TEXT | Optional external payer snapshot |
| `payer_name` | TEXT | Optional external payer snapshot |
| `purchase_type` | TEXT NOT NULL | `teacher_plan`, `teacher_topup`, `student_paper_pack` |
| `item_snapshot` | JSONB NOT NULL | Immutable price/item details |
| `amount_paisa` | INTEGER NOT NULL | BDT paisa |
| `currency` | TEXT NOT NULL DEFAULT `BDT` | |
| `paid_payment_attempt_id` | UUID FK -> `payment_attempts(id)` | Set only after validated successful payment |
| `share_token` | TEXT UNIQUE | [AUG-15] parent/external payer link |
| `share_token_expires_at` | TIMESTAMPTZ | [AUG-15] normally 24h |
| `status` | TEXT NOT NULL DEFAULT `pending` | `pending`, `paid`, `expired`, `cancelled`, `refunded` |
| `expires_at` | TIMESTAMPTZ | Order expiry before payment |
| `paid_at` | TIMESTAMPTZ | |
| `refunded_at` | TIMESTAMPTZ | |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

`item_snapshot` requirements:

- immutable at order creation;
- includes `price_book_version`, `product_code`, display label, purchase channel, list price, discount amount, net amount, currency, and tax/fee assumptions where applicable;
- for teacher plans, includes plan length, included credit count, and included-credit expiry rule;
- for teacher top-ups, includes granted credit count, top-up expiry rule, and effective price per credit;
- for student paper packs, includes purchased paper count, unused-paper expiry rule, and whether the order came from web, native IAP, or admin/manual grant;
- fulfillment must use this snapshot, not whatever the current pricing config says later;
- sanitized receipts may expose friendly snapshot fields, but must not expose raw provider payloads or internal cost data.

Constraints and indexes:

- check: `beneficiary_type = 'teacher'` means `teacher_id IS NOT NULL AND student_id IS NULL`
- check: `beneficiary_type = 'student'` means `student_id IS NOT NULL AND teacher_id IS NULL`
- check: `purchase_type IN ('teacher_plan', 'teacher_topup')` requires `beneficiary_type = 'teacher'`
- check: `purchase_type = 'student_paper_pack'` requires `beneficiary_type = 'student'`
- check: `amount_paisa > 0`
- check: `status = 'paid'` requires `paid_payment_attempt_id IS NOT NULL AND paid_at IS NOT NULL`
- check: `status = 'refunded'` requires `refunded_at IS NOT NULL`
- index: `purchase_orders(teacher_id, created_at DESC)`
- index: `purchase_orders(student_id, created_at DESC)`
- index: `purchase_orders(status, created_at DESC)`
- unique partial: `share_token` where not null

Why both auth and profile IDs?

- `beneficiary_auth_user_id` preserves the account identity.
- `teacher_id` / `student_id` makes product billing queries and RLS practical without joining through Supabase auth tables.
- A service trigger/function should verify `paid_payment_attempt_id` belongs to the same order and has `status = 'succeeded'`. This is a cross-row invariant, not a plain check constraint.

## `payment_attempts`

One concrete attempt to pay one purchase order through one provider.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `purchase_order_id` | UUID FK -> `purchase_orders(id)` | |
| `provider` | TEXT NOT NULL | `sslcommerz`, `apple_iap`, `admin_manual` |
| `provider_transaction_id` | TEXT | Provider transaction/session ID |
| `status` | TEXT NOT NULL DEFAULT `initiated` | `initiated`, `pending_gateway`, `succeeded`, `failed`, `cancelled`, `expired`, `superseded` |
| `amount_paisa` | INTEGER NOT NULL | |
| `provider_response` | JSONB | Restricted provider response; never exposed to clients |
| `verified_at` | TIMESTAMPTZ | Set when provider success/failure has been validated |
| `initiated_at` | TIMESTAMPTZ | |
| `completed_at` | TIMESTAMPTZ | |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

Constraints and indexes:

- unique: `payment_attempts(provider, provider_transaction_id)` where `provider_transaction_id IS NOT NULL`
- index: `payment_attempts(purchase_order_id, created_at DESC)`
- index: `payment_attempts(status, created_at DESC)`

Providers in schema from day one:

- `sslcommerz`
- `apple_iap`
- `admin_manual`

July 2026 may use `admin_manual` first while SSLCOMMERZ approval is pending.

## `payment_webhook_events`

Raw inbound payment-provider events. This protects idempotency before fulfillment logic runs.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `provider` | TEXT NOT NULL | `sslcommerz`, `apple_iap` |
| `provider_event_id` | TEXT | If provider supplies one |
| `provider_transaction_id` | TEXT | Transaction/session reference |
| `idempotency_key` | TEXT NOT NULL | Derived stable key for duplicate detection |
| `payment_attempt_id` | UUID FK -> `payment_attempts(id)` | Nullable until matched |
| `payload` | JSONB NOT NULL | Raw webhook body |
| `processing_status` | TEXT NOT NULL DEFAULT `received` | `received`, `processed`, `ignored_duplicate`, `failed` |
| `received_at` | TIMESTAMPTZ NOT NULL DEFAULT `now()` | |
| `processed_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |
| `error_message` | TEXT | |

Constraints and indexes:

- unique: `payment_webhook_events(provider, idempotency_key)`
- index: `payment_webhook_events(provider_transaction_id)`
- index: `payment_webhook_events(processing_status, received_at)`

Rules:

- Duplicate callbacks should be handled with insert-on-conflict / lookup behavior against `unique(provider, idempotency_key)`.
- A duplicate should return a provider-safe success response after confirming the first event is already stored or processed.
- Duplicate handling must not call fulfillment again.
- If implementation uses `ON CONFLICT DO UPDATE`, the existing row may be marked `ignored_duplicate` with no fulfillment side effect. If implementation uses lookup-before-insert or `ON CONFLICT DO NOTHING`, `ignored_duplicate` may remain unused; in either case the duplicate must be observable in logs/metrics.
- Failed webhook processing should leave a row that can be retried by a service/admin replay path.

**Required webhook handler ordering (load-bearing; do not reorder):**

1. Receive raw payload.
2. Validate provider signature / IPN authenticity FIRST. Reject and do NOT persist anything if signature validation fails.
3. Parse fields from the validated payload only.
4. Derive `idempotency_key` using the formula below.
5. Insert into `payment_webhook_events` with `ON CONFLICT (provider, idempotency_key) DO NOTHING`.
6. If insert succeeded, proceed to processing. If conflict, return safe success and skip processing.

Deriving the key BEFORE signature validation would allow an attacker to populate `payment_webhook_events` with forged rows, polluting the dedupe table and potentially blocking real callbacks. Always validate first.

Idempotency key formulas (authoritative; required before the July 23, 2026 teacher launch):

- **SSLCOMMERZ:** `idempotency_key = sha256(provider || '|' || val_id || '|' || tran_id || '|' || status)` where `val_id` is the SSLCOMMERZ validation ID returned by the IPN, `tran_id` is the merchant transaction ID Bujhchi created at checkout, and `status` is the IPN status field (e.g., `VALID`, `VALIDATED`, `FAILED`). Rationale: `val_id` is unique per successful validation; including `tran_id` and `status` prevents collisions across distinct attempt/status combinations on the same merchant order while still collapsing genuine duplicate validations of the same event.
- **Apple IAP:** `idempotency_key = sha256(provider || '|' || transaction_id || '|' || notification_type || '|' || notification_subtype)` where `transaction_id` is the Apple `transactionId` for the specific event (NOT `originalTransactionId`, which collapses renewals/restores). For App Store Server Notifications V2, include `notificationType` and `subtype` so RENEWAL, RESTORE, and REFUND notifications for the same underlying transaction lineage produce distinct keys.
- **admin_manual:** `idempotency_key = sha256(provider || '|' || purchase_order_id || '|' || admin_grant_request_id)` so repeated admin retries against the same grant request collapse but distinct grants do not.

These formulas must be implemented in a shared helper in `packages/domain/src/billing` and reused by webhook ingestion and admin-grant ingestion. Do not inline string concatenation at the call site.

## `fulfillments`

Exactly-once delivery of the purchased benefit after a purchase order is paid.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `purchase_order_id` | UUID UNIQUE FK -> `purchase_orders(id)` | One fulfillment per order |
| `source_payment_attempt_id` | UUID FK -> `payment_attempts(id)` | Winning successful attempt that funded this fulfillment |
| `fulfillment_type` | TEXT NOT NULL | `teacher_plan`, `credit_lot`, `paper_pack` |
| `teacher_plan_period_id` | UUID FK -> `teacher_plan_periods(id)` | Set for plan |
| `credit_lot_id` | UUID FK -> `credit_lots(id)` | Set for top-up |
| `paper_pack_id` | UUID FK -> `paper_packs(id)` | [AUG-15] set for paper pack |
| `status` | TEXT NOT NULL DEFAULT `pending_fulfillment` | `pending_fulfillment`, `fulfilled`, `failed_needs_admin`, `revoked` |
| `fulfilled_at` | TIMESTAMPTZ | |
| `admin_notes` | TEXT | |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

Constraints:

- unique: `purchase_order_id`
- exactly one of `teacher_plan_period_id`, `credit_lot_id`, `paper_pack_id` must be set according to `fulfillment_type`
- check: `fulfillment_type = 'teacher_plan'` means only `teacher_plan_period_id` is set
- check: `fulfillment_type = 'credit_lot'` means only `credit_lot_id` is set
- check: `fulfillment_type = 'paper_pack'` means only `paper_pack_id` is set

Indexes:

- `fulfillments(teacher_plan_period_id)` where not null — find the fulfillment for a plan period
- `fulfillments(credit_lot_id)` where not null — find the fulfillment for a credit lot
- `fulfillments(paper_pack_id)` where not null — find the fulfillment for a paper pack

Rules:

- Fulfillment is created and completed in a service-owned transaction after the order is paid.
- Fulfillment uses `purchase_orders.item_snapshot`, not live pricing config.
- A service trigger/function should verify `source_payment_attempt_id` equals the parent order's `paid_payment_attempt_id`.
- If automatic fulfillment fails, keep `status = 'failed_needs_admin'` and repair through service/admin tooling without deleting the row.
- Manual repair must reuse the existing fulfillment row for the order.

## `payment_refunds`

Append-only refund/reversal ledger for paid orders. V1 refunds are admin-only and manual, but they still need durable state separate from provider payloads and order status.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `purchase_order_id` | UUID FK -> `purchase_orders(id)` | |
| `payment_attempt_id` | UUID FK -> `payment_attempts(id)` | Winning successful payment attempt for this order |
| `provider` | TEXT NOT NULL | `sslcommerz`, `apple_iap`, `admin_manual` |
| `provider_refund_id` | TEXT | Provider refund/reference ID, if any |
| `amount_paisa` | INTEGER NOT NULL | |
| `currency` | TEXT NOT NULL DEFAULT `BDT` | |
| `status` | TEXT NOT NULL DEFAULT `requested` | `requested`, `succeeded`, `failed`, `cancelled` |
| `reason` | TEXT NOT NULL | Admin/support reason |
| `eligibility_snapshot` | JSONB NOT NULL DEFAULT `{}` | Why refund was allowed/denied at decision time |
| `admin_user_id` | UUID FK -> `admin_users(id)` | |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |
| `completed_at` | TIMESTAMPTZ | |

Constraints and indexes:

- check: `amount_paisa > 0`
- unique: `payment_refunds(provider, provider_refund_id)` where `provider_refund_id IS NOT NULL`
- index: `payment_refunds(purchase_order_id, created_at DESC)`
- index: `payment_refunds(status, created_at DESC)`

Rules:

- A successful full refund sets `purchase_orders.status = 'refunded'` and `refunded_at` in the same service/admin transaction.
- A service trigger/function should verify `payment_attempt_id` belongs to the same order and equals the order's `paid_payment_attempt_id`.
- If the fulfilled benefit is still refund-eligible, revoke the related `teacher_plan_periods`, `credit_lots`, or `paper_packs` row and mark the fulfillment `revoked`.
- If credits need to be restored after a system-side grading failure, use `credit_transactions.transaction_type = 'restore'`; do not record that as a payment refund.
- Every refund decision writes an `admin_audit_logs` row.

---

# 9. Student paper packs [AUG-15]

## `paper_packs`

One student purchase of paper unlocks.

Unused paper unlocks expire after 30 days. Already set-up self-practice sessions remain available permanently.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `student_id` | UUID FK -> `students(id)` | |
| `purchase_order_id` | UUID FK -> `purchase_orders(id)` | Nullable for admin-granted pack |
| `papers_purchased` | INTEGER NOT NULL | |
| `papers_remaining` | INTEGER NOT NULL | |
| `purchased_at` | TIMESTAMPTZ | |
| `expires_at` | TIMESTAMPTZ NOT NULL | 30 days from purchase |
| `status` | TEXT NOT NULL DEFAULT `active` | `active`, `exhausted`, `expired`, `revoked` |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

Constraints and indexes:

- check: `papers_purchased > 0`
- check: `papers_remaining >= 0 AND papers_remaining <= papers_purchased`
- index: `paper_packs(student_id, status, expires_at)`

---

# 10. Self-practice [AUG-15]

## `self_practice_sessions`

One student-owned full-paper practice session.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `student_id` | UUID FK -> `students(id)` | |
| `paper_pack_id` | UUID FK -> `paper_packs(id)` | NULL for trial sessions |
| `funding_type` | TEXT NOT NULL | `trial`, `paid_pack`, `admin_granted` |
| `qp_storage_path` | TEXT NOT NULL | Student-uploaded QP |
| `ms_storage_path` | TEXT NOT NULL | Student-uploaded MS |
| `qp_file_size_bytes` | INTEGER | Upload validation / storage observability |
| `ms_file_size_bytes` | INTEGER | Upload validation / storage observability |
| `qp_sha256` | TEXT | Reproducibility / tamper detection |
| `ms_sha256` | TEXT | Reproducibility / tamper detection |
| `setup_status` | TEXT NOT NULL DEFAULT `pending` | `pending`, `setup_complete`, `setup_failed` |
| `setup_error` | JSONB | Debug info if setup fails |
| `extracted_questions` | JSONB NOT NULL DEFAULT `[]` | Flexible structure |
| `subject` | TEXT | Inferred/user-provided |
| `board` | TEXT | Cambridge, Edexcel, etc. |
| `paper_code` | TEXT | |
| `paper_session` | TEXT | e.g. `May/June 2023` |
| `status` | TEXT NOT NULL DEFAULT `active` | `active`, `archived`, `trial_archived` |
| `setup_completed_at` | TIMESTAMPTZ | |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

Rules:

- One paper is consumed when setup succeeds for a paid session.
- Trial allows only the first two questions.
- If the trial is not converted within 30 days, mark `trial_archived`.
- When consuming from a paid paper pack, lock the relevant `paper_packs` row with `SELECT FOR UPDATE` before decrementing `papers_remaining`.
- File hashes support later disputes and ensure grading can be tied to the exact uploaded paper/mark scheme.

Trial atomicity rule (authoritative; doc 07 defers to this):

- The `create_trial_self_practice_session` RPC must, within a single Postgres transaction:
  1. acquire `SELECT FOR UPDATE` on the `students` row for the calling student;
  2. verify `students.has_used_trial = false` (reject otherwise);
  3. insert the new `self_practice_sessions` row with `funding_type = 'trial'`;
  4. set `students.has_used_trial = true`;
  5. commit.
- Setting `has_used_trial = true` before session insert is forbidden (would burn the trial on a transaction abort).
- Setting `has_used_trial = true` after the transaction commits is forbidden (would allow a parallel request to start a second trial).
- If `self_practice_sessions.setup_status` later becomes `setup_failed` for a trial session, `has_used_trial` is NOT reset. The student must request admin support for a trial restoration; admin restoration creates an `admin_granted` session, not a new trial. This is intentional: it prevents abuse via deliberately failed setups.

Indexes:

- `self_practice_sessions(student_id, status, created_at DESC)`
- `self_practice_sessions(student_id, subject, created_at DESC)`

## `self_practice_answers`

One answer inside a self-practice session. Grading is immediate, not batch-processed.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `session_id` | UUID FK -> `self_practice_sessions(id)` | |
| `student_id` | UUID FK -> `students(id)` | Denormalized owner for RLS/perf; copied from session |
| `question_number` | TEXT NOT NULL | |
| `display_order` | INTEGER NOT NULL | |
| `status` | TEXT NOT NULL DEFAULT `not_started` | `not_started`, `uploaded`, `graded`, `input_unreadable`, `system_failure` |
| `awarded_marks` | INTEGER | |
| `max_marks` | INTEGER NOT NULL | Known after paper setup |
| `student_feedback` | TEXT | |
| `tags` | JSONB NOT NULL DEFAULT `[]` | Same shape as `grade_results.tags` |
| `subpart_breakdown` | JSONB NOT NULL DEFAULT `{}` | Same shape as `grade_results.subpart_breakdown` |
| `quality_flags` | JSONB NOT NULL DEFAULT `[]` | Internal data-quality warnings |
| `tag_normalization_version` | TEXT | Version of tag normalization rules |
| `grading_error` | JSONB | For `system_failure` debugging |
| `provider` | TEXT | AI provider used |
| `provider_request_id` | TEXT | Provider trace ID if safe to store |
| `ai_provider_call_id` | UUID FK -> `ai_provider_calls(id)` | Successful provider call used for this answer |
| `model_id` | TEXT | Internal |
| `prompt_version` | TEXT | Registry prompt slug + semver, e.g. `self_practice_grading@1.0.0` |
| `output_schema_version` | TEXT | Structured output schema version used to validate/normalize |
| `grading_adapter_version` | TEXT | Bujhchi grading adapter/version |
| `question_snapshot_hash` | TEXT | Hash of self-practice question context |
| `mark_scheme_hash` | TEXT | Hash of mark scheme input used for grading |
| `input_image_hashes` | JSONB NOT NULL DEFAULT `[]` | Ordered hashes of graded images |
| `raw_model_output` | JSONB | Restricted audit/debug; never client-facing |
| `graded_at` | TIMESTAMPTZ | |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

Constraints and indexes:

- unique: `self_practice_answers(session_id, display_order)`
- index: `self_practice_answers(student_id, session_id, display_order)`
- check: `awarded_marks IS NULL OR awarded_marks >= 0`
- check: `max_marks > 0`
- check: `awarded_marks IS NULL OR awarded_marks <= max_marks`

Reproducibility rules:

- Self-practice grading stores the same provider/model/prompt/hash metadata as assignment grading.
- `prompt_version` must reference a production prompt version in the file-based prompt registry, not `latest`.
- Self-practice tags can support the student's own practice history and shared result surface, but they must not feed teacher assignment analytics.
- Shared teachers may see derived feedback/results through the share surface, not raw self-practice mark scheme files or raw provider payloads.

## `self_practice_answer_images`

One uploaded answer image inside one self-practice answer.

Required before the August 2026 student-practice launch. Do not authorize self-practice image access from JSONB paths on `self_practice_answers`.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `self_practice_answer_id` | UUID FK -> `self_practice_answers(id)` | |
| `self_practice_session_id` | UUID FK -> `self_practice_sessions(id)` | Denormalized for RLS/perf |
| `student_id` | UUID FK -> `students(id)` | Denormalized owner for RLS/perf |
| `storage_path` | TEXT NOT NULL | Supabase Storage path |
| `mime_type` | TEXT | Validated upload MIME type |
| `file_size_bytes` | INTEGER | Upload size guard / cost control |
| `sha256` | TEXT | File integrity and grading reproducibility |
| `width_px` | INTEGER | Optional image metadata |
| `height_px` | INTEGER | Optional image metadata |
| `page_order` | INTEGER NOT NULL | |
| `created_at` | TIMESTAMPTZ | |

Constraints and indexes:

- unique: `self_practice_answer_images(self_practice_answer_id, page_order)`
- index: `self_practice_answer_images(student_id, created_at DESC)`
- index: `self_practice_answer_images(self_practice_session_id, page_order)`
- check: `page_order > 0`
- check: `file_size_bytes IS NULL OR file_size_bytes > 0`
- accepted formats and size limits are enforced by upload-init/finalize endpoints, not by open Storage writes.

---

# 11. Practice recommendations and sharing [AUG-15]

## `practice_recommendations`

Teacher-created full-paper recommendation. It is not an assignment and does not reveal results automatically.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `teacher_id` | UUID FK -> `teachers(id)` | |
| `target_type` | TEXT NOT NULL | `student`, `batch` |
| `target_student_id` | UUID FK -> `students(id)` | Required if target is student |
| `target_batch_id` | UUID FK -> `batches(id)` | Required if target is batch |
| `board` | TEXT | |
| `subject` | TEXT | |
| `paper_code` | TEXT | |
| `paper_session` | TEXT | |
| `teacher_note` | TEXT | Optional |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

Constraints and indexes:

- check: target fields match `target_type`
- index: `practice_recommendations(teacher_id, created_at DESC)`
- index: `practice_recommendations(target_student_id, created_at DESC)`
- index: `practice_recommendations(target_batch_id, created_at DESC)`

## `result_shares`

Student-issued permission for a teacher to see one self-practice session/result.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `student_id` | UUID FK -> `students(id)` | |
| `self_practice_session_id` | UUID FK -> `self_practice_sessions(id)` | |
| `teacher_id` | UUID FK -> `teachers(id)` | |
| `is_active` | BOOLEAN NOT NULL DEFAULT true | False when revoked |
| `shared_at` | TIMESTAMPTZ | |
| `revoked_at` | TIMESTAMPTZ | |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

Constraints and indexes:

- unique: `result_shares(student_id, self_practice_session_id, teacher_id)`
- index: `result_shares(teacher_id, is_active, shared_at DESC)`
- index: `result_shares(student_id, is_active, shared_at DESC)`

**Canonical "connected teacher" definition (referenced by docs 03, 05, 07, 09, 12):**

A student may only create a `result_shares` row targeting a teacher who is **connected** to that student. Connected means the student has at least one row in `enrollments` where ALL of the following hold:

- `teacher_id` matches the target teacher (via the row's `batch_id` → `batches.teacher_id`);
- `joined_at IS NOT NULL` (the enrollment reached `active` at least once during its lifetime, which is durable proof of the relationship even if the enrollment later moved to `left` or `removed`);
- NOT (`status = 'removed' AND with_access_revoked = true`) — a misconduct-removal that revoked access also revokes the sharing relationship. The student is not "connected" to a teacher who removed them for cause.

The `enrollments.status` does not need to be `active` at the time of sharing — past activation is sufficient. This is intentional: a student who completed a course with a teacher should still be able to share later self-practice with them, but a student who only ever sent a `pending` request cannot share with a teacher who never accepted them, and a student removed for misconduct with `with_access_revoked = true` cannot share with the teacher who removed them.

If a student has multiple enrollment rows with the same teacher (different batches), the connection holds if ANY one of those rows satisfies the above. A misconduct removal in one batch does not by itself break the connection if the student has another qualifying enrollment with the same teacher.

This definition is enforced at insert time on `result_shares` via the share-creation RPC (a security-definer function that performs the enrollment lookup). It must not be left to client-side validation alone. Any other document that refers to "connected teacher" defers to this definition.

When a teacher sets `with_access_revoked = true` on a `removed` enrollment, the `result_shares` RPC must also deactivate any existing active `result_shares` rows between that student and that teacher where the student has no other qualifying enrollment. This is performed in the same transaction as the enrollment update.

Privacy rule:

- Shared self-practice stays separate from teacher batch analytics.
- Revoking a share removes it from teacher visibility going forward but preserves the student's own history.
- Shared teachers do not receive raw self-practice mark scheme file access in V1. They may see derived feedback/results exposed by the share surface.
- If practice recommendations later store a source self-practice ID, teacher-facing recommendation views must re-check an active share before exposing source linkage/detail, or strip the source link on revocation.

---

# 12. Notifications

## `notifications`

In-app notifications only.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `user_id` | UUID FK -> `auth.users(id)` | Recipient auth user |
| `user_type` | TEXT NOT NULL | `teacher`, `student`, `admin` |
| `type` | TEXT NOT NULL | e.g. `new_assignment`, `results_ready`, `batch_held_credits` |
| `title` | TEXT NOT NULL | |
| `body` | TEXT | |
| `entity_type` | TEXT | e.g. `assignment_delivery`, `batch`, `purchase_order` |
| `entity_id` | UUID | |
| `metadata` | JSONB NOT NULL DEFAULT `{}` | Extra context |
| `read_at` | TIMESTAMPTZ | NULL means unread |
| `created_at` | TIMESTAMPTZ | |

Indexes:

- `notifications(user_id, read_at, created_at DESC)`
- `notifications(entity_type, entity_id)`

Metadata rule:

- Notification metadata should contain IDs and coarse event type only.
- Allowed JSON keys in V1: `type`, `target_table`, `target_id`, optional `secondary_target_id`.
- Do not store names, marks, feedback excerpts, payment details, file paths, or provider/debug payloads in notification JSON.

July 2026 notification examples:

- new assignment for student;
- assignment feedback ready;
- teacher batch completed;
- teacher batch held for credits;
- teacher batch held for inactive plan;
- teacher credits low;
- teacher plan expiring.

---

# 13. Admin audit

## `admin_audit_logs`

Append-only record of admin/operator actions.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `admin_user_id` | UUID FK -> `admin_users(id)` | |
| `action_type` | TEXT NOT NULL | e.g. `manual_credit_grant`, `refund_issued`, `plan_granted`, `batch_processing_retry` |
| `target_entity_type` | TEXT | e.g. `teacher`, `student`, `purchase_order` |
| `target_entity_id` | UUID | |
| `notes` | TEXT | |
| `metadata` | JSONB NOT NULL DEFAULT `{}` | |
| `created_at` | TIMESTAMPTZ | |

Indexes:

- `admin_audit_logs(admin_user_id, created_at DESC)`
- `admin_audit_logs(target_entity_type, target_entity_id)`

---

# 14. Worker jobs and outbox

## `worker_jobs`

Thin durable ledger for background work. This is not the product source of truth; product state still lives in domain tables such as `batch_processing_runs`, `answer_uploads`, `self_practice_answers`, `purchase_orders`, and `notifications`.

If Supabase Queues/PGMQ is used, the queue message should contain only `worker_jobs.id` plus a small type hint. The app still keeps this ledger for idempotency, attempts, dead-letter state, and support visibility.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `job_type` | TEXT NOT NULL | See explicit V1 list below |
| `idempotency_key` | TEXT NOT NULL | Stable key for at-least-once retry safety |
| `status` | TEXT NOT NULL DEFAULT `pending` | `pending`, `queued`, `running`, `retry_wait`, `succeeded`, `dead_letter`, `cancelled` |
| `priority` | INTEGER NOT NULL DEFAULT 100 | Lower number means earlier |
| `run_after` | TIMESTAMPTZ NOT NULL DEFAULT `now()` | Backoff / scheduled work |
| `target_table` | TEXT | e.g. `answer_uploads`, `batch_processing_runs` |
| `target_id` | UUID | Primary entity for support/debug |
| `teacher_id` | UUID FK -> `teachers(id)` | Nullable denormalized owner/context |
| `student_id` | UUID FK -> `students(id)` | Nullable denormalized owner/context |
| `batch_id` | UUID FK -> `batches(id)` | Nullable denormalized owner/context |
| `assignment_delivery_id` | UUID FK -> `assignment_deliveries(id)` | Nullable |
| `batch_processing_run_id` | UUID FK -> `batch_processing_runs(id)` | Nullable |
| `answer_upload_id` | UUID FK -> `answer_uploads(id)` | Nullable |
| `self_practice_answer_id` | UUID FK -> `self_practice_answers(id)` | [AUG-15 column] nullable; add with self-practice tables |
| `attempt_count` | INTEGER NOT NULL DEFAULT 0 | |
| `max_attempts` | INTEGER NOT NULL DEFAULT 3 | |
| `claimed_by` | TEXT | Worker instance ID |
| `claimed_at` | TIMESTAMPTZ | Lease start |
| `last_error_code` | TEXT | Sanitized |
| `last_error_message` | TEXT | Sanitized; no mark schemes/prompts/signed URLs |
| `dead_lettered_at` | TIMESTAMPTZ | |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

V1 job types:

- `close_assignment_delivery`
- `prepare_batch_processing_run`
- `grade_assignment_answer_upload`
- `release_batch_results`
- `grade_self_practice_answer`
- `expire_purchase_order`
- `cleanup_orphan_storage`
- `send_notification`

Constraints and indexes:

- unique: `worker_jobs(idempotency_key)`
- index: `worker_jobs(status, priority, run_after, created_at)`
- index: `worker_jobs(job_type, status, run_after)`
- index: `worker_jobs(batch_processing_run_id, status)`
- index: `worker_jobs(answer_upload_id, status)`
- index: `worker_jobs(teacher_id, status, created_at DESC)`
- index: `worker_jobs(student_id, status, created_at DESC)`

Rules:

- Enqueue `worker_jobs` in the same DB transaction as the state change that requires the work.
- Queue messages must contain references, not mark scheme text, student names, prompts, signed URLs, or provider payloads.
- Worker handlers must be idempotent because queue delivery is at-least-once.
- After `max_attempts`, a system-side failure moves to `dead_letter` and requires admin/service retry.
- Admin retry should update the existing job or create a new job with a new idempotency key that references the dead-letter job.

---

# 15. AI provider call ledger

## `ai_provider_calls`

Append-mostly ledger for every AI provider call. This table is for cost accounting, provider debugging, rate-limit analysis, and quality investigations. It must record failed calls and retries too, not only successful grade results.

This table is not a user-facing grading surface. It must never store raw prompts, mark scheme text, answer image URLs, signed URLs, full provider payloads, or raw model output.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `request_id` | TEXT | Correlation ID from web/worker flow |
| `worker_job_id` | UUID FK -> `worker_jobs(id)` | Nullable for synchronous/setup calls |
| `feature` | TEXT NOT NULL | e.g. `assignment_grading`, `self_practice_grading`, `paper_structure_extraction`, `answer_readability`, `weak_point_extraction`, `class_diagnosis`, `feedback_rewrite` |
| `status` | TEXT NOT NULL | `started`, `succeeded`, `input_unreadable`, `invalid_output`, `provider_error`, `rate_limited`, `cancelled` |
| `provider` | TEXT NOT NULL | AI provider name |
| `provider_request_id` | TEXT | Safe provider trace/reference ID |
| `model_id` | TEXT NOT NULL | Provider model identifier |
| `prompt_version` | TEXT | Registry prompt slug + semver, e.g. `assignment_grading@1.0.0` |
| `prompt_registry_ref` | TEXT | Git SHA or registry digest used by the worker build |
| `output_schema_version` | TEXT | Structured output schema version |
| `grading_adapter_version` | TEXT | Adapter/version that shaped the request |
| `teacher_id` | UUID FK -> `teachers(id)` | Nullable context |
| `student_id` | UUID FK -> `students(id)` | Nullable context |
| `batch_id` | UUID FK -> `batches(id)` | Nullable context |
| `assignment_delivery_id` | UUID FK -> `assignment_deliveries(id)` | Nullable context |
| `batch_processing_run_id` | UUID FK -> `batch_processing_runs(id)` | Nullable context |
| `answer_upload_id` | UUID FK -> `answer_uploads(id)` | Nullable context |
| `self_practice_session_id` | UUID FK -> `self_practice_sessions(id)` | [AUG-15 column] nullable |
| `self_practice_answer_id` | UUID FK -> `self_practice_answers(id)` | [AUG-15 column] nullable |
| `input_token_count` | INTEGER | Provider-reported or estimated |
| `cached_input_token_count` | INTEGER | Nullable; provider-specific prompt-cache accounting |
| `output_token_count` | INTEGER | Provider-reported or estimated |
| `image_count` | INTEGER NOT NULL DEFAULT 0 | Number of answer/question images sent |
| `estimated_cost_micros` | BIGINT | Estimated cost in micros of `cost_currency` |
| `cost_currency` | TEXT | e.g. `USD`; do not mix with customer BDT money ledgers |
| `latency_ms` | INTEGER | End-to-end provider call latency |
| `input_context_hashes` | JSONB NOT NULL DEFAULT `{}` | Hashes/IDs only, such as question, mark scheme, and image hashes |
| `provider_usage` | JSONB NOT NULL DEFAULT `{}` | Sanitized usage metadata only |
| `error_code` | TEXT | Sanitized |
| `error_message` | TEXT | Sanitized; no raw prompt/content/provider payload |
| `started_at` | TIMESTAMPTZ | |
| `completed_at` | TIMESTAMPTZ | |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

Constraints and indexes:

- check: `input_token_count IS NULL OR input_token_count >= 0`
- check: `cached_input_token_count IS NULL OR cached_input_token_count >= 0`
- check: `output_token_count IS NULL OR output_token_count >= 0`
- check: `image_count >= 0`
- check: `estimated_cost_micros IS NULL OR estimated_cost_micros >= 0`
- check: `latency_ms IS NULL OR latency_ms >= 0`
- index: `ai_provider_calls(created_at DESC)`
- index: `ai_provider_calls(feature, created_at DESC)`
- index: `ai_provider_calls(provider, model_id, created_at DESC)`
- index: `ai_provider_calls(teacher_id, created_at DESC)`
- index: `ai_provider_calls(batch_processing_run_id, created_at DESC)`
- index: `ai_provider_calls(worker_job_id, created_at DESC)`
- index: `ai_provider_calls(answer_upload_id, created_at DESC)`

Rules:

- Insert a `started` row before the external call where practical, then update it to a terminal status.
- If the worker crashes before update, the stale `started` row is evidence for timeout/reconciliation.
- Cost can be estimated from provider usage at call time, then corrected by a later reconciliation job if provider billing exports differ.
- `prompt_version` must resolve to a registry entry shipped with the worker version that made the call.
- Use aggregate views/dashboards for finance/ops. Do not expose this table directly to teachers or students.
- If a provider returns a payload that may contain sensitive content, store it in restricted grading/debug fields only when explicitly needed, not in this cost ledger.

---

# 16. Read models and projections

Do not create a first-class `weak_points` table in V1.

Teacher tracking should be derived from:

- `grade_results.tags` where `analytics_status = 'eligible'` and tag `normalization_status = 'normalized'`;
- `submission_answers.status` and resolved marks;
- `assignment_questions` / `questions_snapshot`;
- `submissions` timing;
- `enrollments` history;
- `assignment_deliveries.class_diagnosis_snapshot` for post-assignment report display.

Useful read models/views later:

- per-batch student progress;
- batch progress over assignments;
- repeated weak areas;
- completion/missed-work patterns;
- student assignment history.

These can be SQL views, materialized views, or application-level queries once real usage shows what is slow.

---

# 17. Core invariants

These rules must remain true in code and schema.

1. **Student is global.** There is no direct Student -> Teacher ownership. The bridge is Enrollment through Batch.
2. **Batch is first-class.** Assignments are delivered to batches, and teacher tracking is scoped through batches.
3. **Assignment content is separate from delivery.** Assignment is reusable content; AssignmentDelivery is one classroom release.
4. **Delivery snapshots are frozen.** `questions_snapshot` must not change after publish.
5. **Class Diagnosis is a stable snapshot.** It belongs to `assignment_deliveries`, not reusable `assignments`.
6. **Submission slots are explicit.** Submissions and SubmissionAnswers are pre-created for all active enrolled students at publish.
7. **Blank answers consume no credit.** Blank means no current upload to grade.
8. **Input-unreadable consumes credit. System failure does not.**
9. **One current upload per answer slot.** Enforced by partial unique index.
10. **Credit spending is atomic.** Lock credit lots with `SELECT FOR UPDATE`, write credit transactions, then mutate balances.
11. **Spend included credits first, then oldest expiring top-ups.**
12. **Inactive teacher plan locks access, not data.**
13. **Self-practice is private by default.** Teacher visibility requires active ResultShare.
14. **Recommended practice is not an assignment.** Full-paper pointer only, student-paid, no automatic teacher visibility.
15. **Fulfillment is exactly-once.** Duplicate provider callbacks must not grant duplicate benefits.
16. **Paid orders name their winning attempt.** A paid order references one successful `payment_attempts` row, and the matching fulfillment references the same attempt.
17. **Refunds are ledgered.** Refund/reversal decisions create `payment_refunds` rows and audit logs; they are not only order-status changes.
18. **Admin actions are auditable.** No ordinary payment/support operation should require silent direct DB editing.
19. **Worker jobs are idempotent.** Background work may be retried, so durable writes need uniqueness guards and dead-letter state.
20. **File metadata supports reproducibility.** Grading rows should be traceable to exact question/mark-scheme/image hashes without exposing raw sensitive files.
21. **AI provider calls are measured.** Every provider call, including failed attempts and retries, writes sanitized usage/cost metadata.
22. **Prompts are governed artifacts.** Production grading uses registry prompt versions, output schema versions, and eval gates rather than inline untracked prompt strings.

---

# 17a. Critical RPC atomicity rules (cross-reference)

Implementation-load-bearing atomicity requirements scattered across this schema and other docs, gathered here so the RPC-layer implementer has one index. Each entry names the rule, the canonical doc, and the failure mode if violated.

| Rule | Canonical location | Failure mode if violated |
|---|---|---|
| Credit spend + queue enqueue in one Postgres transaction (Pattern A `worker_jobs` insert, or Pattern B PGMQ transactional `pgmq.send` plus `worker_jobs` row) | `13-system-architecture.md` → "Atomicity rule" under Data flow: payment and credits | Silent credit loss: credits consumed, no grading queued |
| Trial session creation + `students.has_used_trial = true` in one transaction with `SELECT FOR UPDATE` on the student row | `11-database-schema.md` → `self_practice_sessions` → "Trial atomicity rule" | Trial bypass (multiple trials per student) or burned trial on abort |
| Pre-grading SHA-256 verification of mark scheme, question paper, and answer images before sending to provider | `11-database-schema.md` → `grade_results` → "Pre-grading hash verification" | Storage tampering / wrong file silently graded; reproducibility hashes invalidated |
| Webhook signature validation BEFORE deriving idempotency key or inserting `payment_webhook_events` | `11-database-schema.md` → `payment_webhook_events` → "Required webhook handler ordering" | Forged webhooks pollute dedupe table; potential duplicate fulfillment paths |
| Credit lot lock with `SELECT FOR UPDATE` before reading balance and deducting (FEFO order) | `11-database-schema.md` → `credit_lots` "Spend order"; `13-system-architecture.md` | Negative credit balance under concurrent batch close |
| Submission row `SELECT FOR UPDATE` lock during deadline-close vs student submit race | `07-state-machines-submission-and-payment.md` → "Race condition guard" | Undefined final submission state at deadline boundary |
| Held-batch release: lock credit balance row, re-validate plan + sufficiency, deduct, advance run state, all in one transaction; concurrent releases serialize on the credit row | `07-state-machines-submission-and-payment.md` → "Concurrent held-batch release" | Negative credit balance from concurrent "Process now" presses |
| Admin enrollment removal with `with_access_revoked = true` must deactivate qualifying `result_shares` rows in same transaction | `11-database-schema.md` → "Status transition rules" + `result_shares` connected-teacher rule | Removed-for-misconduct student retains share access |
| Class diagnosis regeneration must copy prior snapshot to `class_diagnosis_snapshot_history` before overwriting | `11-database-schema.md` → `class_diagnosis_snapshot_history` | Loss of audit-grade diagnosis history |
| Admin actions must write `admin_audit_logs` in same transaction as the mutation; high-risk actions fail closed if actor context is missing | `03-roles.md` → "Admin visibility"; `11-database-schema.md` → `admin_audit_logs` | Repudiation; silent admin changes |
| Refund RPC must `SELECT FOR UPDATE` on the credit lot and verify zero spend in same transaction before approving | `04-business-model-and-credits.md` → "Refund-in-flight race" | Refund issued for already-spent lot |

This table is a reading aid, not new policy. Each row's canonical doc is the authoritative source if any drift appears.

---

# 18. RLS summary

Detailed RLS policy intent lives in `12-rls-design.md`; that document is authoritative.

This schema-level summary is intentionally high-level:

- RLS is enabled on every user-facing table.
- Mixed-sensitivity base tables should be exposed through sanitized Pattern B RPCs/views, not direct client reads.
- Sensitive files use backend-issued signed URLs.
- Money, credits, grading, fulfillment, processing, upload metadata, and admin mutations are service/RPC controlled.
- Teachers see student name plus batch/progress context only; no email/phone/trial/payment/private-practice fields through teacher-facing surfaces.
- Student assignment delivery visibility is anchored by backend-created `submissions` rows, not just active enrollment.
- Student grade-result visibility requires `grade_results.results_released_at is not null`.

| Table | Teacher | Student | Admin |
|---|---|---|---|
| `teachers` | Own row | - | Read/support |
| `students` | Sanitized connected-student views only | Own row | Read/support |
| `admin_users` | - | - | Own/admin; revoke via `status = 'revoked'` not DELETE |
| `auth_user_roles` | Own role read only | Own role read only | Support; service mutation only |
| `batches` | Own | Read if enrolled | Support |
| `enrollments` | Own batch rows via RPC for changes | Own rows + request/reapply RPC | Support |
| `assignments` | Own via sanitized surfaces | - | Support |
| `assignment_questions` | Own via assignment | Delivered snapshot only | Support |
| `assignment_deliveries` | Sanitized navigation/result RPCs | Delivered-assignment RPC if submission row exists | Support |
| `batch_processing_runs` | Read own | - | Support/retry |
| `submissions` | Sanitized progress/result RPCs | Own | Support |
| `submission_answers` | Sanitized progress/result RPCs | Own safe surfaces | Support |
| `answer_uploads` | Sanitized evidence RPCs | Own metadata via controlled flows | Support |
| `answer_upload_images` | Signed URL/evidence RPCs | Own metadata + signed URLs | Support |
| `grade_results` | Sanitized result RPCs | Own released result RPCs only | Support |
| `teacher_plan_periods` | Own | - | All |
| `credit_lots` | Own | - | All |
| `credit_transactions` | Own read | - | All |
| `purchase_orders` | Sanitized order/receipt RPCs | Sanitized order/receipt RPCs | All |
| `payment_attempts` | Sanitized receipt only | Sanitized receipt only | All |
| `payment_webhook_events` | - | - | All/service only |
| `fulfillments` | Sanitized receipt only | Sanitized receipt only | All |
| `payment_refunds` | Sanitized refund status only | Sanitized refund status only | All/service only |
| `paper_packs` [AUG-15] | - | Own | All |
| `self_practice_sessions` [AUG-15] | Shared result surface only | Own | Support |
| `self_practice_answers` [AUG-15] | Shared result surface only | Own safe result surface/RPC | Support |
| `self_practice_answer_images` [AUG-15] | Signed URLs only if actively shared | Own signed URLs | Support |
| `practice_recommendations` [AUG-15] | Own | Read if targeted | Support |
| `result_shares` [AUG-15] | Read active shares to them | Own via RPC | Support |
| `notifications` | Own | Own | Support |
| `admin_audit_logs` | - | - | All |
| `worker_jobs` | - | - | Support/service only |
| `ai_provider_calls` | - | - | Support/service only |

Service-role-only operations:

- payment webhook insertion/processing;
- fulfillment jobs;
- refund/reversal processing;
- batch-processing jobs;
- worker job enqueue/claim/retry/dead-letter transitions;
- AI provider call ledger insert/update;
- credit spending transactions;
- credit restoration transactions;
- assignment answer upload metadata;
- self-practice session creation;
- admin manual grants.

---

# 19. Required indexes and constraints checklist

Before launch, create these at minimum.

## Hot-path indexes

```sql
-- Batches / enrollment
batches(teacher_id, status);
enrollments(batch_id, status);
enrollments(student_id, batch_id, status);

-- Assignment delivery
assignment_deliveries(teacher_id, status, deadline);
assignment_deliveries(batch_id, status, deadline);

-- Submissions
submissions(teacher_id, batch_id, status);
submissions(assignment_delivery_id, status);
submissions(student_id, batch_id, status, created_at DESC);
submission_answers(teacher_id, batch_id, status);
submission_answers(student_id, status, created_at DESC);
submission_answers(submission_id, status);

-- Uploads / grading
answer_uploads(teacher_id, batch_id, created_at DESC);
answer_uploads(submission_answer_id, is_current);
answer_uploads(student_id, created_at DESC);
answer_upload_images(teacher_id, batch_id, created_at DESC);
answer_upload_images(answer_upload_id, page_order);
answer_upload_images(student_id, created_at DESC);
grade_results(answer_upload_id);
grade_results(teacher_id, batch_id, created_at DESC);
grade_results(student_id, results_released_at, created_at DESC);

-- Credits
credit_lots(teacher_id, status, origin, expires_at);
credit_lots(teacher_plan_period_id);
credit_transactions(teacher_id, created_at DESC);
credit_transactions(credit_lot_id, created_at DESC);
credit_transactions(batch_processing_run_id);

-- Payments
purchase_orders(teacher_id, created_at DESC);
purchase_orders(student_id, created_at DESC);
purchase_orders(status, created_at DESC);
payment_attempts(purchase_order_id, created_at DESC);
payment_attempts(status, created_at DESC);
payment_webhook_events(provider, idempotency_key);
payment_webhook_events(provider_transaction_id);
payment_webhook_events(processing_status, received_at);
payment_refunds(purchase_order_id, created_at DESC);
payment_refunds(status, created_at DESC);

-- Notifications
notifications(user_id, read_at, created_at DESC);

-- Worker jobs
worker_jobs(status, priority, run_after, created_at);
worker_jobs(job_type, status, run_after);
worker_jobs(batch_processing_run_id, status);
worker_jobs(answer_upload_id, status);
worker_jobs(teacher_id, status, created_at DESC);
worker_jobs(student_id, status, created_at DESC);

-- AI provider calls
ai_provider_calls(created_at DESC);
ai_provider_calls(feature, created_at DESC);
ai_provider_calls(provider, model_id, created_at DESC);
ai_provider_calls(teacher_id, created_at DESC);
ai_provider_calls(batch_processing_run_id, created_at DESC);
ai_provider_calls(worker_job_id, created_at DESC);
ai_provider_calls(answer_upload_id, created_at DESC);

-- Roles
auth_user_roles(auth_user_id);

-- Self-practice [AUG-15]
self_practice_sessions(student_id, status, created_at DESC);
self_practice_sessions(student_id, subject, created_at DESC);
self_practice_answers(student_id, session_id, display_order);
self_practice_answer_images(student_id, created_at DESC);
self_practice_answer_images(self_practice_session_id, page_order);
```

## Critical uniqueness

```sql
UNIQUE teachers(auth_user_id);
UNIQUE students(auth_user_id);
UNIQUE admin_users(auth_user_id);
UNIQUE auth_user_roles(auth_user_id);
UNIQUE batches(join_code);
UNIQUE enrollments(student_id, batch_id);
UNIQUE assignment_questions(assignment_id, display_order);
UNIQUE assignment_deliveries(assignment_id, batch_id);
UNIQUE batch_processing_runs(assignment_delivery_id)
  WHERE status IN ('ready_to_evaluate', 'held_inactive_plan', 'held_insufficient_credits', 'processing');
UNIQUE submissions(student_id, assignment_delivery_id);
UNIQUE submission_answers(submission_id, assignment_question_id);
UNIQUE answer_uploads(submission_answer_id) WHERE is_current = true;
UNIQUE grade_results(answer_upload_id);
UNIQUE credit_transactions(batch_processing_run_id, answer_upload_id)
  WHERE transaction_type = 'spend' AND answer_upload_id IS NOT NULL;
UNIQUE purchase_orders(share_token) WHERE share_token IS NOT NULL;
UNIQUE payment_attempts(provider, provider_transaction_id) WHERE provider_transaction_id IS NOT NULL;
UNIQUE payment_webhook_events(provider, idempotency_key);
UNIQUE fulfillments(purchase_order_id);
UNIQUE payment_refunds(provider, provider_refund_id) WHERE provider_refund_id IS NOT NULL;
UNIQUE worker_jobs(idempotency_key);
UNIQUE result_shares(student_id, self_practice_session_id, teacher_id);
UNIQUE self_practice_answer_images(self_practice_answer_id, page_order);
```

## Critical checks

- marks cannot be negative;
- awarded marks cannot exceed max marks;
- non-negative counter fields must have `CHECK (column >= 0)`: `batch_processing_runs.retry_count`, `batch_processing_runs.submitted_answer_count`, `batch_processing_runs.required_credit_count`, `batch_processing_runs.credits_consumed`, `submissions.reopen_count`, `assignment_deliveries.actual_credits_consumed`; nullable counters `assignment_deliveries.estimated_credit_usage` and `assignments.total_max_marks` must have `CHECK (column IS NULL OR column >= 0)`;
- credit remaining cannot exceed credit granted;
- status fields should have DB-level `CHECK (status IN (...))` or Postgres enum constraints for core workflow tables;
- minimum status/type checks: `teachers.account_status`, `students.account_status`, `admin_users.status`, `batches.status`, `enrollments.status`, `assignments.extraction_status`, `assignments.status`, `teacher_plan_periods.status`, `credit_lots.origin`, `credit_lots.status`, `credit_transactions.transaction_type`, `submissions.status`, `submission_answers.status`, `answer_uploads.outcome_type`, `assignment_deliveries.status`, `batch_processing_runs.status`, `purchase_orders.status`, `payment_attempts.status`, `payment_webhook_events.processing_status`, `fulfillments.status`, `payment_refunds.status`, `paper_packs.status`, `self_practice_sessions.funding_type`, `self_practice_sessions.setup_status`, `self_practice_sessions.status`, `self_practice_answers.status`, `worker_jobs.status`, `ai_provider_calls.status`, and `grade_results.analytics_status`;
- `answer_uploads.outcome_type` check must allow NULL for pending uploads and otherwise only allow `graded`, `input_unreadable`, or `system_failure`;
- `worker_jobs.last_error_message` must be sanitized and must not store raw prompts, mark scheme text, signed URLs, or provider payloads;
- `ai_provider_calls.error_message`, `provider_usage`, and `input_context_hashes` must be sanitized and must not store raw prompts, mark scheme text, signed URLs, answer image URLs, or full provider payloads;
- `prompt_version` values should reference registry prompt slugs and semver versions, never `latest`;
- `credit_lots.origin` must enforce the correct FK requirements for included/top-up/admin-granted lots;
- late-joining students only receive still-open published deliveries, not closed historical deliveries;
- exactly one fulfillment target is set;
- exactly one purchase beneficiary profile is set;
- purchase type must match beneficiary type;
- paid purchase orders must reference the winning successful payment attempt and `paid_at`;
- refunded purchase orders must have a refund ledger row and `refunded_at`;
- fulfillment source payment attempt must match the order's winning payment attempt;
- practice recommendation target fields match target type;
- notification metadata keys are allowlisted;
- `enrollments.joined_at` cannot be cleared after first activation;
- denormalized owner columns on hot RLS tables are immutable after insert;
- storage paths and file hashes on uploaded-file metadata rows are immutable after finalization;
- `grade_results.results_released_at` requires parent submission release state;
- grading reproducibility hash fields should be set when a real model attempt occurs;
- page order/display order must be positive;
- `grade_results.analytics_status` should use the allowed status set and should not be silently changed by normal client paths;
- class diagnosis snapshots should record eligible/excluded counts in `class_diagnosis_quality_summary`;
- analytics queries should exclude non-current uploads, input-unreadable outcomes, system failures, and self-practice rows from teacher assignment metrics.

## Query optimization and database observability

Before launch, turn on and review:

- slow query logging or Supabase query insights;
- `pg_stat_statements` for top queries by total time and mean time;
- index usage for every hot-path index in this checklist;
- table size and bloat growth for image/grade/job/payment/AI call tables;
- connection pool usage separately for web, worker, and migration paths;
- lock wait monitoring around credit spending, payment fulfillment, and batch processing.

Before paid launch, add a data-quality review for:

- invalid tag shape or unsupported `tag_type`;
- empty/invalid `normalized_key` rates;
- tag cardinality spikes by prompt/model version;
- unreadable/blank/system-failure rate by teacher/batch/assignment;
- sudden average-mark distribution shifts by subject/topic/prompt version;
- stale class diagnosis snapshots after processing completes.

Optimization order:

1. verify the access pattern;
2. run `EXPLAIN ANALYZE`;
3. check whether the query uses the intended composite index;
4. add or adjust indexes only when the query is frequent enough to justify write overhead;
5. denormalize owner/status columns only when it simplifies RLS or removes repeated hot joins;
6. create read models/projections before introducing Redis query cache.

Transaction retry stance:

- retry deadlocks and transient connection failures in service/worker code with small bounded retries;
- do not retry constraint violations, RLS/permission failures, or state-machine violations;
- keep DB transactions short and never hold a DB transaction open while waiting on an AI provider call.

---

# 20. Table count

| Phase | Tables |
|---|---:|
| July 2026 teacher beta | 27 |
| August 2026 student-practice launch | +6 |
| Total staged schema | 33 |

July 2026 tables:

1. `teachers`
2. `students`
3. `admin_users`
4. `auth_user_roles`
5. `batches`
6. `enrollments`
7. `assignments`
8. `assignment_questions`
9. `assignment_deliveries`
10. `batch_processing_runs`
11. `submissions`
12. `submission_answers`
13. `answer_uploads`
14. `answer_upload_images`
15. `grade_results`
16. `teacher_plan_periods`
17. `credit_lots`
18. `credit_transactions`
19. `purchase_orders`
20. `payment_attempts`
21. `payment_webhook_events`
22. `fulfillments`
23. `payment_refunds`
24. `notifications`
25. `admin_audit_logs`
26. `worker_jobs`
27. `ai_provider_calls`

August 2026 tables:

28. `paper_packs`
29. `self_practice_sessions`
30. `self_practice_answers`
31. `self_practice_answer_images`
32. `practice_recommendations`
33. `result_shares`

---

## Final stance

This schema intentionally stores raw grading facts and flexible snapshots, not polished analytics objects.

That is the right V1 shape:

> preserve the evidence, derive the intelligence, and avoid over-modeling before real teacher usage tells us which reports matter most.
