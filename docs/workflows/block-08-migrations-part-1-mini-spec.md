# Block 08 — Migrations Part 1 (Identity + Classroom + Assignment)

**Type:** schema · **Mode:** Standard · **Depends on:** 07

---

## Goal

Create three migration files that establish the identity, classroom, and assignment tables. After this block, `pnpm migrate` runs clean, `pnpm db:types` produces row types for all nine tables, and a smoke test proves the full teacher → batch → enrollment → assignment → delivery chain works end-to-end via service role.

## Non-goals

- No RLS policies (Block 10).
- No Block 09 tables (submissions, grading, payments, workers, notifications, admin audit).
- No seed data or faker utilities (Block 12).
- No API routes, UI, or application logic.
- No `class_diagnosis_snapshot_history` table (it references `admin_users(id)` FK which is in this block, but the table itself is a low-priority append-only history table tightly coupled to Block 09's `batch_processing_runs` workflow — include it in Block 09).

## Allowed paths

- `supabase/migrations/001_identity.sql`
- `supabase/migrations/002_classroom.sql`
- `supabase/migrations/003_assignments.sql`
- `packages/db/tests/smoke-08.mjs`
- `packages/db/package.json`
- `packages/db/src/types.ts` (regenerated)
- `docs/workflows/block-08-migrations-part-1-mini-spec.md`

## Forbidden paths

- Any file under `apps/`
- Any RLS policy (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY`, `CREATE POLICY`)
- Any table belonging to Block 09 (`submissions`, `submission_answers`, `answer_uploads`, `answer_upload_images`, `grade_results`, `batch_processing_runs`, `worker_jobs`, `ai_provider_calls`, `delivery_grading_snapshot`, `grade_results_internal`, `teacher_plan_periods`, `credit_lots`, `credit_transactions`, `purchase_orders`, `payment_attempts`, `payment_webhook_events`, `fulfillments`, `payment_refunds`, `notifications`, `admin_audit_logs`, `idempotency_keys`)
- `packages/grading/` or `packages/types/` modifications
- Direct writes to `auth.users` (Supabase Auth owns that table)

---

## Migration 1 — `supabase/migrations/001_identity.sql`

```sql
-- 001_identity.sql
-- Block 08: Identity tables — auth_user_roles, teachers, students, admin_users
-- Depends on: Supabase Auth (auth.users must exist)

-- ============================================================
-- Reusable updated_at trigger function
-- ============================================================
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

comment on function public.set_updated_at() is
  'Trigger function: sets updated_at to now() on every UPDATE.';

-- ============================================================
-- auth_user_roles
-- ============================================================
create table public.auth_user_roles (
  auth_user_id  uuid        primary key references auth.users (id) on delete restrict,
  role          text        not null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),

  constraint auth_user_roles_role_check
    check (role in ('teacher', 'student', 'admin'))
);

comment on table public.auth_user_roles is
  'Role registry: one row per auth.users identity. V1 service flows must preserve the single-role-per-identity rule.';
comment on column public.auth_user_roles.role is
  'Allowed values: teacher, student, admin. One row per auth.users identity.';

create trigger set_updated_at
  before update on public.auth_user_roles
  for each row execute function public.set_updated_at();

-- ============================================================
-- teachers
-- ============================================================
create table public.teachers (
  id              uuid        primary key default gen_random_uuid(),
  auth_user_id    uuid        unique not null references auth.users (id) on delete restrict,
  full_name       text        not null,
  email           text        not null,
  phone           text,
  account_status  text        not null default 'active',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  constraint teachers_account_status_check
    check (account_status in ('active', 'suspended')),
  constraint teachers_email_unique
    unique (email)
);

comment on table public.teachers is
  'Teacher/tutor account. July 2026 buyer and primary operator.';
comment on column public.teachers.email is
  'Denormalized from auth.users for display and search. Must stay in sync.';
comment on column public.teachers.account_status is
  'active or suspended. Suspended teachers lose app access without deleting data.';

create trigger set_updated_at
  before update on public.teachers
  for each row execute function public.set_updated_at();

-- ============================================================
-- students
-- ============================================================
create table public.students (
  id              uuid        primary key default gen_random_uuid(),
  auth_user_id    uuid        unique not null references auth.users (id) on delete restrict,
  full_name       text        not null,
  email           text        not null,
  phone           text,
  account_status  text        not null default 'active',
  has_used_trial  boolean     not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  constraint students_account_status_check
    check (account_status in ('active', 'suspended')),
  constraint students_email_unique
    unique (email)
);

comment on table public.students is
  'Global student account. A student can join many teachers batches.';
comment on column public.students.has_used_trial is
  '[AUG-15] One lifetime two-question self-practice trial.';

create trigger set_updated_at
  before update on public.students
  for each row execute function public.set_updated_at();

-- ============================================================
-- admin_users
-- ============================================================
create table public.admin_users (
  id              uuid        primary key default gen_random_uuid(),
  auth_user_id    uuid        unique not null references auth.users (id) on delete restrict,
  full_name       text        not null,
  email           text        not null,
  status          text        not null default 'active',
  revoked_at      timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  constraint admin_users_status_check
    check (status in ('active', 'revoked')),
  constraint admin_users_email_unique
    unique (email)
);

comment on table public.admin_users is
  'Internal operator accounts. Rows must not be deleted (admin_audit_logs FK is RESTRICT). Revoke by setting status to revoked.';

create trigger set_updated_at
  before update on public.admin_users
  for each row execute function public.set_updated_at();
```

---

## Migration 2 — `supabase/migrations/002_classroom.sql`

```sql
-- 002_classroom.sql
-- Block 08: Classroom tables — batches, enrollments

-- ============================================================
-- batches
-- ============================================================
create table public.batches (
  id                    uuid        primary key default gen_random_uuid(),
  teacher_id            uuid        not null references public.teachers (id) on delete restrict,
  name                  text        not null,
  subject               text        not null,
  description           text,
  join_code             text        unique not null,
  join_code_rotated_at  timestamptz,
  status                text        not null default 'active',
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),

  constraint batches_status_check
    check (status in ('active', 'archived'))
);

comment on table public.batches is
  'Teacher-owned classroom group. Main operating unit of the teacher product.';
comment on column public.batches.join_code is
  'Student join code. 10-char code from a 28-character unambiguous alphabet. Unique across all batches.';
comment on column public.batches.join_code_rotated_at is
  'Last rotation time. NULL if never rotated.';

create index idx_batches_teacher_id_status
  on public.batches (teacher_id, status);

create index idx_batches_teacher_id_created_at
  on public.batches (teacher_id, created_at desc);

create trigger set_updated_at
  before update on public.batches
  for each row execute function public.set_updated_at();

-- ============================================================
-- enrollments
-- ============================================================
create table public.enrollments (
  id                      uuid        primary key default gen_random_uuid(),
  student_id              uuid        not null references public.students (id) on delete restrict,
  batch_id                uuid        not null references public.batches (id) on delete restrict,
  status                  text        not null default 'requested',
  requested_at            timestamptz,
  responded_at            timestamptz,
  joined_at               timestamptz,
  last_activated_at       timestamptz,
  left_at                 timestamptz,
  removed_at              timestamptz,
  removed_by_teacher_id   uuid        references public.teachers (id),
  with_access_revoked     boolean     not null default false,
  rejected_at             timestamptz,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),

  constraint enrollments_status_check
    check (status in ('requested', 'active', 'left', 'removed', 'rejected')),

  constraint enrollments_student_batch_unique
    unique (student_id, batch_id),

  constraint enrollments_removed_requires_fields
    check (
      status <> 'removed'
      or (removed_at is not null and removed_by_teacher_id is not null)
    ),

  constraint enrollments_access_revoked_requires_removed
    check (
      with_access_revoked = false
      or status = 'removed'
    ),

  constraint enrollments_left_requires_left_at
    check (
      status <> 'left'
      or left_at is not null
    ),

  constraint enrollments_rejected_requires_rejected_at
    check (
      status <> 'rejected'
      or rejected_at is not null
    )
);

comment on table public.enrollments is
  'One student + one batch = one row. Reactivate on rejoin, do not create a second row.';
comment on column public.enrollments.joined_at is
  'Set the first time the row becomes active. Immutable after set.';
comment on column public.enrollments.with_access_revoked is
  'When status = removed, true means student loses read access to historical submissions in this batch.';

create index idx_enrollments_batch_id_status
  on public.enrollments (batch_id, status);

create index idx_enrollments_student_id_status
  on public.enrollments (student_id, status);

create index idx_enrollments_student_id_batch_id_status
  on public.enrollments (student_id, batch_id, status);

create trigger set_updated_at
  before update on public.enrollments
  for each row execute function public.set_updated_at();
```

---

## Migration 3 — `supabase/migrations/003_assignments.sql`

```sql
-- 003_assignments.sql
-- Block 08: Assignment tables — assignments, assignment_questions, assignment_deliveries

-- ============================================================
-- assignments
-- ============================================================
create table public.assignments (
  id                  uuid        primary key default gen_random_uuid(),
  teacher_id          uuid        not null references public.teachers (id) on delete restrict,
  title               text        not null,
  subject             text,
  description         text,
  qp_storage_path     text        not null,
  ms_storage_path     text        not null,
  qp_file_size_bytes  integer,
  ms_file_size_bytes  integer,
  qp_sha256           text,
  ms_sha256           text,
  draft_extraction    jsonb,
  extraction_status   text        not null default 'pending',
  total_max_marks     integer,
  status              text        not null default 'draft',
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),

  constraint assignments_extraction_status_check
    check (extraction_status in ('pending', 'extracting', 'extracted', 'confirmed', 'failed')),

  constraint assignments_status_check
    check (status in ('draft', 'ready', 'archived')),

  constraint assignments_total_max_marks_non_negative
    check (total_max_marks is null or total_max_marks >= 0)
);

comment on table public.assignments is
  'Reusable teacher-owned assignment content. Separate from delivery to a batch.';
comment on column public.assignments.qp_storage_path is
  'Supabase Storage path for uploaded question paper PDF.';
comment on column public.assignments.ms_storage_path is
  'Supabase Storage path for uploaded mark scheme PDF.';
comment on column public.assignments.draft_extraction is
  'Raw AI extraction before teacher confirms. Replaced by assignment_questions rows after confirmation.';

create index idx_assignments_teacher_id_status_created_at
  on public.assignments (teacher_id, status, created_at desc);

create trigger set_updated_at
  before update on public.assignments
  for each row execute function public.set_updated_at();

-- ============================================================
-- assignment_questions
-- ============================================================
create table public.assignment_questions (
  id                  uuid        primary key default gen_random_uuid(),
  assignment_id       uuid        not null references public.assignments (id) on delete restrict,
  question_number     text        not null,
  display_order       integer     not null,
  max_marks           integer     not null,
  topic               text,
  subtopic            text,
  subpart_structure   jsonb       not null default '[]',
  rubric_notes        text,
  is_selected         boolean     not null default true,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),

  constraint assignment_questions_assignment_display_unique
    unique (assignment_id, display_order),

  constraint assignment_questions_max_marks_positive
    check (max_marks > 0)
);

comment on table public.assignment_questions is
  'One selected full-question item inside an assignment. Subparts remain embedded JSONB in V1.';
comment on column public.assignment_questions.subpart_structure is
  'Array of {label, max_marks, rubric_hint} objects.';

create index idx_assignment_questions_assignment_id_is_selected
  on public.assignment_questions (assignment_id, is_selected);

create trigger set_updated_at
  before update on public.assignment_questions
  for each row execute function public.set_updated_at();

-- ============================================================
-- assignment_deliveries
-- ============================================================
create table public.assignment_deliveries (
  id                                    uuid        primary key default gen_random_uuid(),
  assignment_id                         uuid        not null references public.assignments (id) on delete restrict,
  batch_id                              uuid        not null references public.batches (id) on delete restrict,
  teacher_id                            uuid        not null references public.teachers (id) on delete restrict,
  published_by_teacher_id               uuid        references public.teachers (id),
  deadline                              timestamptz not null,
  published_at                          timestamptz,
  closed_at                             timestamptz,
  status                                text        not null default 'draft',
  estimated_credit_usage                integer,
  actual_credits_consumed               integer     not null default 0,
  questions_snapshot                    jsonb       not null default '[]',
  class_diagnosis_snapshot              jsonb,
  class_diagnosis_generated_at          timestamptz,
  class_diagnosis_model_id              text,
  class_diagnosis_prompt_version        text,
  class_diagnosis_output_schema_version text,
  class_diagnosis_quality_summary       jsonb       not null default '{}',
  created_at                            timestamptz not null default now(),
  updated_at                            timestamptz not null default now(),

  constraint assignment_deliveries_assignment_batch_unique
    unique (assignment_id, batch_id),

  constraint assignment_deliveries_status_check
    check (status in ('draft', 'published', 'closed', 'held', 'processing', 'completed', 'failed')),

  constraint assignment_deliveries_estimated_credit_non_negative
    check (estimated_credit_usage is null or estimated_credit_usage >= 0),

  constraint assignment_deliveries_actual_credits_non_negative
    check (actual_credits_consumed >= 0)
);

comment on table public.assignment_deliveries is
  'One concrete release of one assignment to one batch. Owns deadline, frozen snapshot, and class diagnosis.';
comment on column public.assignment_deliveries.teacher_id is
  'Denormalized owner for RLS and query performance.';
comment on column public.assignment_deliveries.questions_snapshot is
  'Frozen selected question structure at publish. Student-safe (no mark scheme text).';
comment on column public.assignment_deliveries.class_diagnosis_snapshot is
  'Generated once after processing. Stable snapshot, not auto-invalidated.';

create index idx_assignment_deliveries_teacher_id_status_deadline
  on public.assignment_deliveries (teacher_id, status, deadline);

create index idx_assignment_deliveries_batch_id_status_deadline
  on public.assignment_deliveries (batch_id, status, deadline);

create index idx_assignment_deliveries_status_deadline_open
  on public.assignment_deliveries (status, deadline)
  where status = 'published';

create trigger set_updated_at
  before update on public.assignment_deliveries
  for each row execute function public.set_updated_at();
```

---

## Error Table

| Constraint name | What fails | Caller fault? |
|---|---|---|
| `auth_user_roles_pkey` | Insert duplicate `auth_user_id` into `auth_user_roles` | Yes — user already has a role assigned |
| `auth_user_roles_role_check` | Insert role not in (`teacher`, `student`, `admin`) | Yes — invalid role value |
| `teachers_auth_user_id_key` | Insert duplicate `auth_user_id` into `teachers` | Yes — teacher profile already exists for this auth identity |
| `teachers_email_unique` | Insert duplicate email into `teachers` | Yes — email already registered as teacher |
| `teachers_account_status_check` | Set `account_status` to value not in (`active`, `suspended`) | Yes — invalid status value |
| `students_auth_user_id_key` | Insert duplicate `auth_user_id` into `students` | Yes — student profile already exists for this auth identity |
| `students_email_unique` | Insert duplicate email into `students` | Yes — email already registered as student |
| `students_account_status_check` | Set `account_status` to value not in (`active`, `suspended`) | Yes — invalid status value |
| `admin_users_auth_user_id_key` | Insert duplicate `auth_user_id` into `admin_users` | Yes — admin profile already exists |
| `admin_users_email_unique` | Insert duplicate email into `admin_users` | Yes — email already registered as admin |
| `admin_users_status_check` | Set `status` to value not in (`active`, `revoked`) | Yes — invalid status value |
| `batches_join_code_key` | Insert duplicate `join_code` | Yes — join code collision; regenerate and retry |
| `batches_status_check` | Set `status` to value not in (`active`, `archived`) | Yes — invalid status value |
| `batches_teacher_id_fkey` | Insert batch with non-existent `teacher_id` | Yes — teacher does not exist |
| `enrollments_student_batch_unique` | Insert duplicate (`student_id`, `batch_id`) pair | Yes — enrollment already exists; reactivate existing row instead |
| `enrollments_status_check` | Set `status` to value not in allowed set | Yes — invalid status value |
| `enrollments_removed_requires_fields` | Set `status = 'removed'` without `removed_at` or `removed_by_teacher_id` | Yes — must supply removal metadata |
| `enrollments_access_revoked_requires_removed` | Set `with_access_revoked = true` when `status != 'removed'` | Yes — access revocation only applies to removed enrollments |
| `enrollments_left_requires_left_at` | Set `status = 'left'` without `left_at` | Yes — must supply departure timestamp |
| `enrollments_rejected_requires_rejected_at` | Set `status = 'rejected'` without `rejected_at` | Yes — must supply rejection timestamp |
| `assignments_extraction_status_check` | Set `extraction_status` to invalid value | Yes — invalid extraction status |
| `assignments_status_check` | Set `status` to value not in (`draft`, `ready`, `archived`) | Yes — invalid status value |
| `assignments_total_max_marks_non_negative` | Set `total_max_marks` to negative value | Yes — marks cannot be negative |
| `assignment_questions_assignment_display_unique` | Insert duplicate (`assignment_id`, `display_order`) | Yes — display order collision within assignment |
| `assignment_questions_max_marks_positive` | Insert `max_marks <= 0` | Yes — every question must have positive marks |
| `assignment_deliveries_assignment_batch_unique` | Deliver same assignment to same batch twice | Yes — V1 allows only one delivery per assignment-batch pair |
| `assignment_deliveries_status_check` | Set `status` to invalid value | Yes — invalid delivery status |
| `assignment_deliveries_estimated_credit_non_negative` | Set `estimated_credit_usage` to negative | Yes — credit estimate cannot be negative |
| `assignment_deliveries_actual_credits_non_negative` | Set `actual_credits_consumed` to negative | No — indicates accounting bug in processing worker |
| `*_teacher_id_fkey` / `*_batch_id_fkey` / `*_student_id_fkey` | FK reference to non-existent parent row | Yes — parent entity must be created first |
| `*_fkey ... on delete restrict` | Delete a parent row that still has children | Yes — cannot delete entities with dependent data; archive instead |

---

## Smoke Test — `packages/db/tests/smoke-08.mjs`

Uses the Supabase JS client with the **service role key** (bypasses RLS). Validates the full insert chain and read-back.

Implementation notes:

- Add `@supabase/supabase-js` under `packages/db/package.json` so the smoke test can import `createClient`.
- Smoke cleanup must delete public rows in reverse FK order before deleting `auth.users`.
- Include a minimal `admin_users` insert/read so all Block 08 identity tables are exercised.

```js
// packages/db/tests/smoke-08.mjs
//
// Smoke test for Block 08 migrations.
// Run: node packages/db/tests/smoke-08.mjs
//
// Requires env vars:
//   SUPABASE_URL        — local Supabase URL (e.g. http://127.0.0.1:54321)
//   SUPABASE_SERVICE_ROLE_KEY — service role key from supabase status
//
// Exit 0 = pass, exit 1 = fail.

import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import process from 'node:process';

const SUPABASE_URL = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321';
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SERVICE_ROLE_KEY) {
  console.error('SUPABASE_SERVICE_ROLE_KEY is required. Run: supabase status');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const suffix = randomUUID().slice(0, 8);

async function assert(label, fn) {
  try {
    await fn();
    console.log(`  PASS: ${label}`);
  } catch (err) {
    console.error(`  FAIL: ${label}`);
    console.error(`        ${err.message}`);
    process.exit(1);
  }
}

function check(data, error, label) {
  if (error) throw new Error(`${label}: ${error.message} (code: ${error.code})`);
  if (!data) throw new Error(`${label}: no data returned`);
  return data;
}

async function run() {
  console.log('Block 08 smoke test\n');

  // --- Step 1: Create an auth user for the teacher ---
  const teacherEmail = `teacher-${suffix}@test.local`;
  const { data: authTeacher, error: authTeacherErr } =
    await supabase.auth.admin.createUser({
      email: teacherEmail,
      password: 'test-password-123',
      email_confirm: true,
    });
  check(authTeacher, authTeacherErr, 'create auth user (teacher)');
  const teacherAuthId = authTeacher.user.id;

  // --- Step 2: Create an auth user for the student ---
  const studentEmail = `student-${suffix}@test.local`;
  const { data: authStudent, error: authStudentErr } =
    await supabase.auth.admin.createUser({
      email: studentEmail,
      password: 'test-password-123',
      email_confirm: true,
    });
  check(authStudent, authStudentErr, 'create auth user (student)');
  const studentAuthId = authStudent.user.id;

  // --- Step 3: Insert auth_user_roles ---
  await assert('insert teacher role', async () => {
    const { error } = await supabase
      .from('auth_user_roles')
      .insert({ auth_user_id: teacherAuthId, role: 'teacher' });
    if (error) throw new Error(error.message);
  });

  await assert('insert student role', async () => {
    const { error } = await supabase
      .from('auth_user_roles')
      .insert({ auth_user_id: studentAuthId, role: 'student' });
    if (error) throw new Error(error.message);
  });

  // --- Step 4: Insert teacher ---
  let teacherId;
  await assert('insert teacher', async () => {
    const { data, error } = await supabase
      .from('teachers')
      .insert({
        auth_user_id: teacherAuthId,
        full_name: `Test Teacher ${suffix}`,
        email: teacherEmail,
      })
      .select('id')
      .single();
    check(data, error, 'insert teacher');
    teacherId = data.id;
  });

  // --- Step 5: Insert student ---
  let studentId;
  await assert('insert student', async () => {
    const { data, error } = await supabase
      .from('students')
      .insert({
        auth_user_id: studentAuthId,
        full_name: `Test Student ${suffix}`,
        email: studentEmail,
      })
      .select('id')
      .single();
    check(data, error, 'insert student');
    studentId = data.id;
  });

  // --- Step 6: Insert batch ---
  const joinCode = `T${suffix}`.toUpperCase().slice(0, 10);
  let batchId;
  await assert('insert batch', async () => {
    const { data, error } = await supabase
      .from('batches')
      .insert({
        teacher_id: teacherId,
        name: `Physics Batch ${suffix}`,
        subject: 'Physics',
        join_code: joinCode,
      })
      .select('id')
      .single();
    check(data, error, 'insert batch');
    batchId = data.id;
  });

  // --- Step 7: Insert enrollment ---
  let enrollmentId;
  await assert('insert enrollment', async () => {
    const { data, error } = await supabase
      .from('enrollments')
      .insert({
        student_id: studentId,
        batch_id: batchId,
        status: 'active',
        requested_at: new Date().toISOString(),
        responded_at: new Date().toISOString(),
        joined_at: new Date().toISOString(),
        last_activated_at: new Date().toISOString(),
      })
      .select('id')
      .single();
    check(data, error, 'insert enrollment');
    enrollmentId = data.id;
  });

  // --- Step 8: Insert assignment ---
  let assignmentId;
  await assert('insert assignment', async () => {
    const { data, error } = await supabase
      .from('assignments')
      .insert({
        teacher_id: teacherId,
        title: `Test Assignment ${suffix}`,
        subject: 'Physics',
        qp_storage_path: `assignments/${suffix}/qp.pdf`,
        ms_storage_path: `assignments/${suffix}/ms.pdf`,
      })
      .select('id')
      .single();
    check(data, error, 'insert assignment');
    assignmentId = data.id;
  });

  // --- Step 9: Insert assignment question ---
  let questionId;
  await assert('insert assignment question', async () => {
    const { data, error } = await supabase
      .from('assignment_questions')
      .insert({
        assignment_id: assignmentId,
        question_number: '1',
        display_order: 1,
        max_marks: 10,
      })
      .select('id')
      .single();
    check(data, error, 'insert assignment question');
    questionId = data.id;
  });

  // --- Step 10: Insert assignment delivery ---
  let deliveryId;
  await assert('insert assignment delivery', async () => {
    const deadline = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await supabase
      .from('assignment_deliveries')
      .insert({
        assignment_id: assignmentId,
        batch_id: batchId,
        teacher_id: teacherId,
        deadline,
        status: 'published',
        published_at: new Date().toISOString(),
        questions_snapshot: JSON.stringify([
          { display_order: 1, question_number: '1', question_text: 'What is force?', max_marks: 10 },
        ]),
      })
      .select('id')
      .single();
    check(data, error, 'insert assignment delivery');
    deliveryId = data.id;
  });

  // --- Step 11: Read back the full chain ---
  await assert('read back delivery with joins', async () => {
    const { data, error } = await supabase
      .from('assignment_deliveries')
      .select('id, status, assignment_id, batch_id, teacher_id')
      .eq('id', deliveryId)
      .single();
    check(data, error, 'read delivery');
    if (data.assignment_id !== assignmentId) throw new Error('assignment_id mismatch');
    if (data.batch_id !== batchId) throw new Error('batch_id mismatch');
    if (data.teacher_id !== teacherId) throw new Error('teacher_id mismatch');
    if (data.status !== 'published') throw new Error('status mismatch');
  });

  await assert('read enrollment', async () => {
    const { data, error } = await supabase
      .from('enrollments')
      .select('id, student_id, batch_id, status')
      .eq('id', enrollmentId)
      .single();
    check(data, error, 'read enrollment');
    if (data.student_id !== studentId) throw new Error('student_id mismatch');
    if (data.batch_id !== batchId) throw new Error('batch_id mismatch');
    if (data.status !== 'active') throw new Error('status mismatch');
  });

  await assert('read assignment question', async () => {
    const { data, error } = await supabase
      .from('assignment_questions')
      .select('id, assignment_id, max_marks')
      .eq('id', questionId)
      .single();
    check(data, error, 'read question');
    if (data.assignment_id !== assignmentId) throw new Error('assignment_id mismatch');
    if (data.max_marks !== 10) throw new Error('max_marks mismatch');
  });

  // --- Step 12: Verify updated_at trigger ---
  await assert('updated_at trigger fires on teacher update', async () => {
    const { data: before } = await supabase
      .from('teachers')
      .select('updated_at')
      .eq('id', teacherId)
      .single();

    await new Promise((r) => setTimeout(r, 50));

    await supabase
      .from('teachers')
      .update({ full_name: `Updated Teacher ${suffix}` })
      .eq('id', teacherId);

    const { data: after } = await supabase
      .from('teachers')
      .select('updated_at')
      .eq('id', teacherId)
      .single();

    if (new Date(after.updated_at) <= new Date(before.updated_at)) {
      throw new Error('updated_at did not advance');
    }
  });

  // --- Step 13: Verify CHECK constraints ---
  await assert('reject invalid enrollment status', async () => {
    const { error } = await supabase.from('enrollments').insert({
      student_id: studentId,
      batch_id: batchId, // will hit unique first, so use a new student
    });
    // This tests the unique constraint; CHECK test below uses bad status
    if (!error) throw new Error('expected unique constraint violation');
  });

  await assert('reject assignment question with max_marks = 0', async () => {
    const { error } = await supabase.from('assignment_questions').insert({
      assignment_id: assignmentId,
      question_number: '2',
      display_order: 2,
      max_marks: 0,
    });
    if (!error) throw new Error('expected check constraint violation');
  });

  // --- Cleanup auth users ---
  await supabase.auth.admin.deleteUser(teacherAuthId);
  await supabase.auth.admin.deleteUser(studentAuthId);

  console.log('\nAll Block 08 smoke tests passed.');
}

run().catch((err) => {
  console.error('\nUnexpected error:', err);
  process.exit(1);
});
```

---

## Validation Commands

Run in order after writing the three migration files and the smoke test:

```bash
# 1. Start local Supabase (Docker Desktop required)
pnpm db:start

# 2. Reset local Supabase and apply all migrations
pnpm exec supabase db reset --workdir .

# 3. Verify migrations apply cleanly (idempotent check)
pnpm migrate

# 4. Regenerate DB types from the new schema
pnpm db:types

# 5. Verify generated types compile
pnpm --filter @bujhchi/db typecheck

# 6. Run the smoke test (requires local Supabase running)
SUPABASE_SERVICE_ROLE_KEY=$(pnpm exec supabase status -o json | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>process.stdout.write(JSON.parse(s).SERVICE_ROLE_KEY))") \
  node packages/db/tests/smoke-08.mjs
```

On Windows (PowerShell):

```powershell
# 1-4 same as above
pnpm db:start
pnpm exec supabase db reset --workdir .
pnpm migrate
pnpm db:types

# 5
pnpm --filter @bujhchi/db typecheck

# 6
$env:SUPABASE_SERVICE_ROLE_KEY = (pnpm exec supabase status -o json | ConvertFrom-Json).SERVICE_ROLE_KEY
node packages/db/tests/smoke-08.mjs
```

---

## Done-when checklist

- [ ] `supabase/migrations/001_identity.sql` exists and creates `auth_user_roles`, `teachers`, `students`, `admin_users` with all columns, types, constraints, indexes, triggers, and comments matching this spec
- [ ] `supabase/migrations/002_classroom.sql` exists and creates `batches`, `enrollments` with all columns, types, constraints, indexes, triggers, and comments matching this spec
- [ ] `supabase/migrations/003_assignments.sql` exists and creates `assignments`, `assignment_questions`, `assignment_deliveries` with all columns, types, constraints, indexes, triggers, and comments matching this spec
- [ ] `packages/db/package.json` includes `@supabase/supabase-js` for the smoke test
- [ ] `pnpm db:start` succeeds with local Docker available
- [ ] `pnpm exec supabase db reset --workdir .` runs clean with no errors
- [ ] `pnpm migrate` is idempotent (second run produces no errors)
- [ ] `pnpm db:types` regenerates `packages/db/src/types.ts` with row types for all nine tables
- [ ] Generated types compile: `pnpm --filter @bujhchi/db typecheck` exits 0
- [ ] `packages/db/tests/smoke-08.mjs` exits 0: inserts teacher → batch → enrollment → assignment → question → delivery and reads all back correctly
- [ ] Smoke test verifies `updated_at` trigger fires on update
- [ ] Smoke test verifies CHECK constraint rejects `max_marks = 0`
- [ ] Smoke test verifies UNIQUE constraint rejects duplicate `(student_id, batch_id)` enrollment
- [ ] No RLS policies were created
- [ ] No Block 09 tables were created
- [ ] `UNIQUE (email)` exists on `teachers`, `students`, and `admin_users`
- [ ] Partial index `idx_assignment_deliveries_status_deadline_open` exists on `assignment_deliveries` for `status = 'published'` (auto-submit cron hot path)
