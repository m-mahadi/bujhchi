-- 002_classroom.sql
-- Block 08: Classroom tables - batches, enrollments

create table public.batches (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teachers (id) on delete restrict,
  name text not null,
  subject text not null,
  description text,
  join_code text unique not null,
  join_code_rotated_at timestamptz,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint batches_status_check
    check (status in ('active', 'archived')),
  constraint batches_join_code_format_check
    check (join_code ~ '^[BCDFGHJKMNPQRSTVWXYZ2-9]{10}$')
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

create table public.enrollments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete restrict,
  batch_id uuid not null references public.batches (id) on delete restrict,
  status text not null default 'requested',
  requested_at timestamptz,
  responded_at timestamptz,
  joined_at timestamptz,
  last_activated_at timestamptz,
  left_at timestamptz,
  removed_at timestamptz,
  removed_by_teacher_id uuid references public.teachers (id),
  with_access_revoked boolean not null default false,
  rejected_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint enrollments_status_check
    check (status in ('requested', 'active', 'left', 'removed', 'rejected')),
  constraint enrollments_student_batch_unique
    unique (student_id, batch_id),
  constraint enrollments_requested_requires_requested_at
    check (
      status <> 'requested'
      or requested_at is not null
    ),
  constraint enrollments_active_requires_fields
    check (
      status <> 'active'
      or (
        joined_at is not null
        and responded_at is not null
        and last_activated_at is not null
      )
    ),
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
    ),
  constraint enrollments_rejected_requires_responded_at
    check (
      status <> 'rejected'
      or responded_at is not null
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
