-- 003_assignments.sql
-- Block 08: Assignment tables - assignments, assignment_questions, assignment_deliveries

create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teachers (id) on delete restrict,
  title text not null,
  subject text,
  description text,
  qp_storage_path text not null,
  ms_storage_path text not null,
  qp_file_size_bytes integer,
  ms_file_size_bytes integer,
  qp_sha256 text,
  ms_sha256 text,
  draft_extraction jsonb,
  extraction_status text not null default 'pending',
  total_max_marks integer,
  status text not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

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

create table public.assignment_questions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments (id) on delete restrict,
  question_number text not null,
  display_order integer not null,
  max_marks integer not null,
  topic text,
  subtopic text,
  subpart_structure jsonb not null default '[]'::jsonb,
  rubric_notes text,
  is_selected boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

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

create table public.assignment_deliveries (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments (id) on delete restrict,
  batch_id uuid not null references public.batches (id) on delete restrict,
  teacher_id uuid not null references public.teachers (id) on delete restrict,
  published_by_teacher_id uuid references public.teachers (id),
  deadline timestamptz not null,
  published_at timestamptz,
  closed_at timestamptz,
  status text not null default 'draft',
  estimated_credit_usage integer,
  actual_credits_consumed integer not null default 0,
  questions_snapshot jsonb not null default '[]'::jsonb,
  class_diagnosis_snapshot jsonb,
  class_diagnosis_generated_at timestamptz,
  class_diagnosis_model_id text,
  class_diagnosis_prompt_version text,
  class_diagnosis_output_schema_version text,
  class_diagnosis_quality_summary jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint assignment_deliveries_assignment_batch_unique
    unique (assignment_id, batch_id),
  constraint assignment_deliveries_status_check
    check (status in ('draft', 'published', 'closed', 'held', 'processing', 'completed', 'failed')),
  constraint assignment_deliveries_published_requires_fields
    check (
      status = 'draft'
      or (
        published_at is not null
        and published_by_teacher_id is not null
      )
    ),
  constraint assignment_deliveries_closed_requires_closed_at
    check (
      status <> 'closed'
      or closed_at is not null
    ),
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
