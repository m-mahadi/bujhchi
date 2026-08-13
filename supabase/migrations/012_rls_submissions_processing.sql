-- 012_rls_submissions_processing.sql
-- Block 11: RLS and invariants for submissions, grading rows, and processing ledgers.

create or replace function private.student_can_read_grade_result(p_grade_result_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.grade_results
    where public.grade_results.id = p_grade_result_id
      and public.grade_results.student_id = (select private.current_student_id())
      and public.grade_results.results_released_at is not null
  )
$$;

create or replace function private.student_can_mutate_submission_answer(p_submission_answer_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.submission_answers
    join public.submissions
      on public.submissions.id = public.submission_answers.submission_id
    where public.submission_answers.id = p_submission_answer_id
      and public.submission_answers.student_id = (select private.current_student_id())
      and public.submissions.student_id = (select private.current_student_id())
      and public.submissions.locked_at is null
      and public.submissions.status in ('not_started', 'in_progress', 'submitted')
  )
$$;

create or replace function private.enforce_submission_owner_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_delivery_teacher_id uuid;
  v_delivery_batch_id uuid;
begin
  select public.assignment_deliveries.teacher_id,
         public.assignment_deliveries.batch_id
    into v_delivery_teacher_id,
         v_delivery_batch_id
    from public.assignment_deliveries
   where public.assignment_deliveries.id = new.assignment_delivery_id;

  if v_delivery_teacher_id is null then
    raise exception 'submission requires an existing assignment delivery'
      using errcode = '23503';
  end if;

  if new.teacher_id <> v_delivery_teacher_id
     or new.batch_id <> v_delivery_batch_id then
    raise exception 'submission owner columns must match assignment delivery'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

create or replace function private.enforce_submission_answer_owner_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_submission public.submissions%rowtype;
  v_question_assignment_id uuid;
  v_question_max_marks integer;
  v_delivery_assignment_id uuid;
begin
  select *
    into v_submission
    from public.submissions
   where public.submissions.id = new.submission_id;

  if v_submission.id is null then
    raise exception 'submission answer requires an existing submission'
      using errcode = '23503';
  end if;

  select public.assignment_questions.assignment_id,
         public.assignment_questions.max_marks
    into v_question_assignment_id,
         v_question_max_marks
    from public.assignment_questions
   where public.assignment_questions.id = new.assignment_question_id;

  if v_question_assignment_id is null then
    raise exception 'submission answer requires an existing assignment question'
      using errcode = '23503';
  end if;

  select public.assignment_deliveries.assignment_id
    into v_delivery_assignment_id
    from public.assignment_deliveries
   where public.assignment_deliveries.id = v_submission.assignment_delivery_id;

  if v_question_assignment_id <> v_delivery_assignment_id then
    raise exception 'submission answer question must belong to the delivered assignment'
      using errcode = '23514';
  end if;

  if new.teacher_id <> v_submission.teacher_id
     or new.batch_id <> v_submission.batch_id
     or new.student_id <> v_submission.student_id
     or new.max_marks <> v_question_max_marks then
    raise exception 'submission answer owner columns must match submission'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

create or replace function private.enforce_answer_upload_owner_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_answer public.submission_answers%rowtype;
begin
  select *
    into v_answer
    from public.submission_answers
   where public.submission_answers.id = new.submission_answer_id;

  if v_answer.id is null then
    raise exception 'answer upload requires an existing submission answer'
      using errcode = '23503';
  end if;

  if new.teacher_id <> v_answer.teacher_id
     or new.batch_id <> v_answer.batch_id
     or new.student_id <> v_answer.student_id then
    raise exception 'answer upload owner columns must match submission answer'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

create or replace function private.enforce_answer_upload_image_owner_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_upload public.answer_uploads%rowtype;
begin
  if tg_op = 'UPDATE'
     and (
       new.storage_path <> old.storage_path
       or new.sha256 is distinct from old.sha256
     ) then
    raise exception 'answer upload image storage path and hash are immutable'
      using errcode = '42501';
  end if;

  select *
    into v_upload
    from public.answer_uploads
   where public.answer_uploads.id = new.answer_upload_id;

  if v_upload.id is null then
    raise exception 'answer upload image requires an existing answer upload'
      using errcode = '23503';
  end if;

  if new.teacher_id <> v_upload.teacher_id
     or new.batch_id <> v_upload.batch_id
     or new.student_id <> v_upload.student_id then
    raise exception 'answer upload image owner columns must match answer upload'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

create or replace function private.enforce_grade_result_owner_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_upload public.answer_uploads%rowtype;
  v_answer_max_marks integer;
begin
  select *
    into v_upload
    from public.answer_uploads
   where public.answer_uploads.id = new.answer_upload_id;

  if v_upload.id is null then
    raise exception 'grade result requires an existing answer upload'
      using errcode = '23503';
  end if;

  select public.submission_answers.max_marks
    into v_answer_max_marks
    from public.submission_answers
   where public.submission_answers.id = v_upload.submission_answer_id;

  if new.teacher_id <> v_upload.teacher_id
     or new.batch_id <> v_upload.batch_id
     or new.student_id <> v_upload.student_id
     or new.max_marks <> v_answer_max_marks then
    raise exception 'grade result owner/max mark columns must match answer upload and answer slot'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists a_enforce_submission_owner_columns on public.submissions;
create trigger a_enforce_submission_owner_columns
  before insert or update of assignment_delivery_id, teacher_id, batch_id
  on public.submissions
  for each row execute function private.enforce_submission_owner_columns();

drop trigger if exists a_enforce_submission_answer_owner_columns on public.submission_answers;
create trigger a_enforce_submission_answer_owner_columns
  before insert or update of submission_id, assignment_question_id, teacher_id, batch_id, student_id, max_marks
  on public.submission_answers
  for each row execute function private.enforce_submission_answer_owner_columns();

drop trigger if exists a_enforce_answer_upload_owner_columns on public.answer_uploads;
create trigger a_enforce_answer_upload_owner_columns
  before insert or update of submission_answer_id, teacher_id, batch_id, student_id
  on public.answer_uploads
  for each row execute function private.enforce_answer_upload_owner_columns();

drop trigger if exists a_enforce_answer_upload_image_owner_columns on public.answer_upload_images;
create trigger a_enforce_answer_upload_image_owner_columns
  before insert or update on public.answer_upload_images
  for each row execute function private.enforce_answer_upload_image_owner_columns();

drop trigger if exists a_enforce_grade_result_owner_columns on public.grade_results;
create trigger a_enforce_grade_result_owner_columns
  before insert or update of answer_upload_id, teacher_id, batch_id, student_id, max_marks
  on public.grade_results
  for each row execute function private.enforce_grade_result_owner_columns();

revoke all on function private.student_can_read_grade_result(uuid) from public, anon;
revoke all on function private.student_can_mutate_submission_answer(uuid) from public, anon;
revoke all on function private.enforce_submission_owner_columns() from public, anon;
revoke all on function private.enforce_submission_answer_owner_columns() from public, anon;
revoke all on function private.enforce_answer_upload_owner_columns() from public, anon;
revoke all on function private.enforce_answer_upload_image_owner_columns() from public, anon;
revoke all on function private.enforce_grade_result_owner_columns() from public, anon;

grant execute on function private.student_can_read_grade_result(uuid) to authenticated, service_role;
grant execute on function private.student_can_mutate_submission_answer(uuid) to authenticated, service_role;

alter table public.submissions enable row level security;
alter table public.submission_answers enable row level security;
alter table public.answer_uploads enable row level security;
alter table public.answer_upload_images enable row level security;
alter table public.grade_results enable row level security;
alter table public.grade_results_internal enable row level security;
alter table public.batch_processing_runs enable row level security;
alter table public.worker_jobs enable row level security;
alter table public.ai_provider_calls enable row level security;

revoke all on public.submissions from anon, authenticated;
revoke all on public.submission_answers from anon, authenticated;
revoke all on public.answer_uploads from anon, authenticated;
revoke all on public.answer_upload_images from anon, authenticated;
revoke all on public.grade_results from anon, authenticated;
revoke all on public.grade_results_internal from anon, authenticated;
revoke all on public.batch_processing_runs from anon, authenticated;
revoke all on public.worker_jobs from anon, authenticated;
revoke all on public.ai_provider_calls from anon, authenticated;

grant select on public.submissions to authenticated;
grant select on public.submission_answers to authenticated;
grant select (
  id,
  submission_answer_id,
  student_id,
  teacher_id,
  batch_id,
  is_current,
  uploaded_at,
  created_at,
  updated_at
) on public.answer_uploads to authenticated;
grant select on public.answer_upload_images to authenticated;
grant select on public.grade_results to authenticated;
grant select on public.batch_processing_runs to authenticated;
grant select on public.worker_jobs to authenticated;
grant select on public.ai_provider_calls to authenticated;

drop policy if exists "students select own submissions" on public.submissions;
create policy "students select own submissions"
  on public.submissions
  for select
  to authenticated
  using (student_id = (select private.current_student_id()));

drop policy if exists "active plan teachers select own submissions" on public.submissions;
create policy "active plan teachers select own submissions"
  on public.submissions
  for select
  to authenticated
  using (
    teacher_id = (select private.current_teacher_id())
    and (select private.teacher_has_active_plan(teacher_id))
  );

drop policy if exists "admins select submissions" on public.submissions;
create policy "admins select submissions"
  on public.submissions
  for select
  to authenticated
  using ((select private.is_admin()));

drop policy if exists "admins select submission answers" on public.submission_answers;
create policy "admins select submission answers"
  on public.submission_answers
  for select
  to authenticated
  using ((select private.is_admin()));

drop policy if exists "students select own answer uploads" on public.answer_uploads;
create policy "students select own answer uploads"
  on public.answer_uploads
  for select
  to authenticated
  using (student_id = (select private.current_student_id()));

drop policy if exists "active plan teachers select own answer uploads" on public.answer_uploads;
create policy "active plan teachers select own answer uploads"
  on public.answer_uploads
  for select
  to authenticated
  using (
    teacher_id = (select private.current_teacher_id())
    and (select private.teacher_has_active_plan(teacher_id))
  );

drop policy if exists "admins select answer uploads" on public.answer_uploads;
create policy "admins select answer uploads"
  on public.answer_uploads
  for select
  to authenticated
  using ((select private.is_admin()));

drop policy if exists "admins select answer upload images" on public.answer_upload_images;
create policy "admins select answer upload images"
  on public.answer_upload_images
  for select
  to authenticated
  using ((select private.is_admin()));

drop policy if exists "admins select grade results" on public.grade_results;
create policy "admins select grade results"
  on public.grade_results
  for select
  to authenticated
  using ((select private.is_admin()));

drop policy if exists "teachers select own processing runs" on public.batch_processing_runs;
create policy "teachers select own processing runs"
  on public.batch_processing_runs
  for select
  to authenticated
  using (teacher_id = (select private.current_teacher_id()));

drop policy if exists "admins select processing runs" on public.batch_processing_runs;
create policy "admins select processing runs"
  on public.batch_processing_runs
  for select
  to authenticated
  using ((select private.is_admin()));

drop policy if exists "admins select worker jobs" on public.worker_jobs;
create policy "admins select worker jobs"
  on public.worker_jobs
  for select
  to authenticated
  using ((select private.is_admin()));

drop policy if exists "admins select ai provider calls" on public.ai_provider_calls;
create policy "admins select ai provider calls"
  on public.ai_provider_calls
  for select
  to authenticated
  using ((select private.is_admin()));

comment on table public.grade_results_internal is
  'Service-role-only grading internals. Block 11 grants no authenticated table access.';

comment on table public.ai_provider_calls is
  'Sanitized service/admin AI cost ledger. Normal teacher/student clients have no direct access.';
