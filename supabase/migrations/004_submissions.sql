-- 004_submissions.sql
-- Block 09: submission intake, uploads, and grading result tables

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete restrict,
  assignment_delivery_id uuid not null references public.assignment_deliveries (id) on delete restrict,
  teacher_id uuid not null references public.teachers (id) on delete restrict,
  batch_id uuid not null references public.batches (id) on delete restrict,
  status text not null default 'not_started',
  submitted_at timestamptz,
  auto_submitted_at timestamptz,
  last_reopened_at timestamptz,
  reopen_count integer not null default 0,
  locked_at timestamptz,
  results_ready_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint submissions_student_delivery_unique
    unique (student_id, assignment_delivery_id),
  constraint submissions_status_check
    check (status in (
      'not_started',
      'in_progress',
      'submitted',
      'locked_for_processing',
      'results_ready',
      'missed_not_submitted'
    )),
  constraint submissions_reopen_count_non_negative
    check (reopen_count >= 0),
  constraint submissions_locked_requires_processing_state
    check (
      locked_at is null
      or status in ('locked_for_processing', 'results_ready')
    ),
  constraint submissions_missed_has_no_lock
    check (
      status <> 'missed_not_submitted'
      or locked_at is null
    ),
  constraint submissions_results_ready_timestamp_check
    check (
      results_ready_at is null
      or status = 'results_ready'
    )
);

create index idx_submissions_teacher_id_batch_id_status
  on public.submissions (teacher_id, batch_id, status);

create index idx_submissions_assignment_delivery_id_status
  on public.submissions (assignment_delivery_id, status);

create index idx_submissions_student_id_batch_id_status_created_at
  on public.submissions (student_id, batch_id, status, created_at desc);

create trigger set_updated_at
  before update on public.submissions
  for each row execute function public.set_updated_at();

create table public.submission_answers (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions (id) on delete restrict,
  assignment_question_id uuid not null references public.assignment_questions (id) on delete restrict,
  teacher_id uuid not null references public.teachers (id) on delete restrict,
  batch_id uuid not null references public.batches (id) on delete restrict,
  student_id uuid not null references public.students (id) on delete restrict,
  status text not null default 'not_started',
  awarded_marks integer,
  max_marks integer not null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint submission_answers_submission_question_unique
    unique (submission_id, assignment_question_id),
  constraint submission_answers_status_check
    check (status in (
      'not_started',
      'uploaded',
      'blank',
      'graded',
      'input_unreadable',
      'system_failure'
    )),
  constraint submission_answers_awarded_marks_non_negative
    check (awarded_marks is null or awarded_marks >= 0),
  constraint submission_answers_max_marks_positive
    check (max_marks > 0)
);

create index idx_submission_answers_teacher_id_batch_id_status
  on public.submission_answers (teacher_id, batch_id, status);

create index idx_submission_answers_student_id_status_created_at
  on public.submission_answers (student_id, status, created_at desc);

create index idx_submission_answers_submission_id_status
  on public.submission_answers (submission_id, status);

create trigger set_updated_at
  before update on public.submission_answers
  for each row execute function public.set_updated_at();

create table public.answer_uploads (
  id uuid primary key default gen_random_uuid(),
  submission_answer_id uuid not null references public.submission_answers (id) on delete restrict,
  student_id uuid not null references public.students (id) on delete restrict,
  teacher_id uuid not null references public.teachers (id) on delete restrict,
  batch_id uuid not null references public.batches (id) on delete restrict,
  is_current boolean not null default true,
  outcome_type text,
  outcome_message text,
  grading_error jsonb,
  uploaded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint answer_uploads_outcome_type_check
    check (
      outcome_type is null
      or outcome_type in ('graded', 'input_unreadable', 'system_failure')
    )
);

create unique index idx_answer_uploads_current_unique
  on public.answer_uploads (submission_answer_id)
  where is_current = true;

create index idx_answer_uploads_teacher_id_batch_id_created_at
  on public.answer_uploads (teacher_id, batch_id, created_at desc);

create index idx_answer_uploads_submission_answer_id_is_current
  on public.answer_uploads (submission_answer_id, is_current);

create index idx_answer_uploads_student_id_created_at
  on public.answer_uploads (student_id, created_at desc);

create index idx_answer_uploads_outcome_type
  on public.answer_uploads (outcome_type);

create trigger set_updated_at
  before update on public.answer_uploads
  for each row execute function public.set_updated_at();

create table public.answer_upload_images (
  id uuid primary key default gen_random_uuid(),
  answer_upload_id uuid not null references public.answer_uploads (id) on delete restrict,
  student_id uuid not null references public.students (id) on delete restrict,
  teacher_id uuid not null references public.teachers (id) on delete restrict,
  batch_id uuid not null references public.batches (id) on delete restrict,
  storage_path text not null,
  mime_type text,
  file_size_bytes integer,
  sha256 text,
  width_px integer,
  height_px integer,
  page_order integer not null default 1,
  created_at timestamptz not null default now(),

  constraint answer_upload_images_answer_upload_page_order_unique
    unique (answer_upload_id, page_order),
  constraint answer_upload_images_page_order_positive
    check (page_order > 0),
  constraint answer_upload_images_file_size_positive
    check (file_size_bytes is null or file_size_bytes > 0)
);

create index idx_answer_upload_images_teacher_id_batch_id_created_at
  on public.answer_upload_images (teacher_id, batch_id, created_at desc);

create index idx_answer_upload_images_student_id_created_at
  on public.answer_upload_images (student_id, created_at desc);

create table public.grade_results (
  id uuid primary key default gen_random_uuid(),
  answer_upload_id uuid not null unique references public.answer_uploads (id) on delete restrict,
  teacher_id uuid not null references public.teachers (id) on delete restrict,
  batch_id uuid not null references public.batches (id) on delete restrict,
  student_id uuid not null references public.students (id) on delete restrict,
  awarded_marks integer not null,
  max_marks integer not null,
  student_feedback text not null,
  teacher_feedback text not null,
  tags jsonb not null default '[]'::jsonb,
  subpart_breakdown jsonb not null default '{}'::jsonb,
  analytics_status text not null default 'eligible',
  quality_flags jsonb not null default '[]'::jsonb,
  tag_normalization_version text,
  provider text,
  provider_request_id text,
  ai_provider_call_id uuid,
  output_schema_version text,
  grading_adapter_version text,
  question_snapshot_hash text,
  mark_scheme_hash text,
  input_image_hashes jsonb not null default '[]'::jsonb,
  results_released_at timestamptz,
  graded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint grade_results_awarded_marks_non_negative
    check (awarded_marks >= 0),
  constraint grade_results_max_marks_positive
    check (max_marks > 0),
  constraint grade_results_awarded_marks_lte_max_marks
    check (awarded_marks <= max_marks),
  constraint grade_results_analytics_status_check
    check (analytics_status in (
      'eligible',
      'excluded_low_confidence',
      'excluded_validation_warning',
      'excluded_admin_hold'
    ))
);

create index idx_grade_results_teacher_id_batch_id_created_at
  on public.grade_results (teacher_id, batch_id, created_at desc);

create index idx_grade_results_student_id_results_released_at_created_at
  on public.grade_results (student_id, results_released_at, created_at desc);

create trigger set_updated_at
  before update on public.grade_results
  for each row execute function public.set_updated_at();

-- Invariant trigger for grade_results.results_released_at.
-- Per 12-rls-design.md (release invariant): results_released_at may be non-null
-- only after the parent submission is `results_ready` with `results_ready_at`,
-- and once set it is immutable in V1. The parent submission is reached via
-- answer_uploads -> submission_answers -> submissions.
create or replace function public.enforce_grade_results_release_invariant()
returns trigger
language plpgsql
as $$
declare
  v_submission_status text;
  v_results_ready_at timestamptz;
begin
  if tg_op = 'UPDATE' then
    if old.results_released_at is not null
       and new.results_released_at is distinct from old.results_released_at then
      raise exception 'grade_results.results_released_at is immutable once set';
    end if;
  end if;

  if new.results_released_at is not null then
    select s.status, s.results_ready_at
      into v_submission_status, v_results_ready_at
      from public.submissions s
      join public.submission_answers sa on sa.submission_id = s.id
      join public.answer_uploads au on au.submission_answer_id = sa.id
     where au.id = new.answer_upload_id;

    if v_submission_status is null then
      raise exception 'grade_results.results_released_at requires the parent submission to exist';
    end if;

    if v_submission_status <> 'results_ready' or v_results_ready_at is null then
      raise exception 'grade_results.results_released_at can only be set when the parent submission is results_ready with results_ready_at';
    end if;
  end if;

  return new;
end;
$$;

create trigger enforce_grade_results_release
  before insert or update on public.grade_results
  for each row execute function public.enforce_grade_results_release_invariant();

create table public.grade_results_internal (
  grade_result_id uuid primary key references public.grade_results (id) on delete cascade,
  raw_model_output jsonb not null,
  confidence_score numeric(4, 3),
  prompt_version text not null,
  model_id text not null,
  created_at timestamptz not null default now(),

  constraint grade_results_internal_confidence_score_range
    check (
      confidence_score is null
      or (confidence_score >= 0 and confidence_score <= 1)
    )
);
