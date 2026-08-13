-- 011_rls_assignments.sql
-- Block 11: RLS and invariants for assignments and deliveries.

create or replace function private.teacher_owns_assignment(p_assignment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.assignments
    where public.assignments.id = p_assignment_id
      and public.assignments.teacher_id = (select private.current_teacher_id())
  )
$$;

create or replace function private.assignment_has_delivery(p_assignment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.assignment_deliveries
    where public.assignment_deliveries.assignment_id = p_assignment_id
  )
$$;

create or replace function private.student_can_read_delivery(p_delivery_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.submissions
    where public.submissions.assignment_delivery_id = p_delivery_id
      and public.submissions.student_id = (select private.current_student_id())
  )
$$;

create or replace function private.teacher_can_read_delivery(p_delivery_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.assignment_deliveries
    where public.assignment_deliveries.id = p_delivery_id
      and public.assignment_deliveries.teacher_id = (select private.current_teacher_id())
  )
$$;

create or replace function private.enforce_assignment_content_immutable_after_delivery()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.assignment_deliveries
    where public.assignment_deliveries.assignment_id = old.id
  )
  and (
    new.teacher_id <> old.teacher_id
    or new.title <> old.title
    or new.subject is distinct from old.subject
    or new.description is distinct from old.description
    or new.qp_storage_path <> old.qp_storage_path
    or new.ms_storage_path <> old.ms_storage_path
    or new.qp_file_size_bytes is distinct from old.qp_file_size_bytes
    or new.ms_file_size_bytes is distinct from old.ms_file_size_bytes
    or new.qp_sha256 is distinct from old.qp_sha256
    or new.ms_sha256 is distinct from old.ms_sha256
    or new.draft_extraction is distinct from old.draft_extraction
    or new.extraction_status <> old.extraction_status
    or new.total_max_marks is distinct from old.total_max_marks
  ) then
    raise exception 'delivered assignment content is immutable'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create or replace function private.enforce_assignment_question_immutable_after_delivery()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.assignment_deliveries
    where public.assignment_deliveries.assignment_id = old.assignment_id
  )
  and (
    new.assignment_id <> old.assignment_id
    or new.question_number <> old.question_number
    or new.display_order <> old.display_order
    or new.max_marks <> old.max_marks
    or new.topic is distinct from old.topic
    or new.subtopic is distinct from old.subtopic
    or new.subpart_structure is distinct from old.subpart_structure
    or new.rubric_notes is distinct from old.rubric_notes
    or new.is_selected <> old.is_selected
  ) then
    raise exception 'delivered assignment questions are immutable'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create or replace function private.enforce_assignment_delivery_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_assignment_teacher_id uuid;
  v_batch_teacher_id uuid;
begin
  select public.assignments.teacher_id
    into v_assignment_teacher_id
    from public.assignments
   where public.assignments.id = new.assignment_id;

  if v_assignment_teacher_id is null then
    raise exception 'assignment delivery requires an existing assignment'
      using errcode = '23503';
  end if;

  select public.batches.teacher_id
    into v_batch_teacher_id
    from public.batches
   where public.batches.id = new.batch_id;

  if v_batch_teacher_id is null then
    raise exception 'assignment delivery requires an existing batch'
      using errcode = '23503';
  end if;

  if v_assignment_teacher_id <> v_batch_teacher_id
     or new.teacher_id <> v_assignment_teacher_id
     or (
       new.published_by_teacher_id is not null
       and new.published_by_teacher_id <> v_assignment_teacher_id
     ) then
    raise exception 'assignment delivery owner columns must match assignment and batch owner'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

create or replace function private.enforce_delivery_snapshot_immutable_after_publish()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (old.status <> 'draft' or old.published_at is not null)
     and new.questions_snapshot is distinct from old.questions_snapshot then
    raise exception 'assignment delivery questions_snapshot is immutable after publish'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists a_enforce_assignment_content_immutable_after_delivery on public.assignments;
create trigger a_enforce_assignment_content_immutable_after_delivery
  before update on public.assignments
  for each row execute function private.enforce_assignment_content_immutable_after_delivery();

drop trigger if exists a_enforce_assignment_question_immutable_after_delivery on public.assignment_questions;
create trigger a_enforce_assignment_question_immutable_after_delivery
  before update on public.assignment_questions
  for each row execute function private.enforce_assignment_question_immutable_after_delivery();

drop trigger if exists a_enforce_assignment_delivery_owner on public.assignment_deliveries;
create trigger a_enforce_assignment_delivery_owner
  before insert or update of assignment_id, batch_id, teacher_id, published_by_teacher_id
  on public.assignment_deliveries
  for each row execute function private.enforce_assignment_delivery_owner();

drop trigger if exists a_enforce_delivery_snapshot_immutable_after_publish on public.assignment_deliveries;
create trigger a_enforce_delivery_snapshot_immutable_after_publish
  before update on public.assignment_deliveries
  for each row execute function private.enforce_delivery_snapshot_immutable_after_publish();

revoke all on function private.teacher_owns_assignment(uuid) from public, anon;
revoke all on function private.assignment_has_delivery(uuid) from public, anon;
revoke all on function private.student_can_read_delivery(uuid) from public, anon;
revoke all on function private.teacher_can_read_delivery(uuid) from public, anon;
revoke all on function private.enforce_assignment_content_immutable_after_delivery() from public, anon;
revoke all on function private.enforce_assignment_question_immutable_after_delivery() from public, anon;
revoke all on function private.enforce_assignment_delivery_owner() from public, anon;
revoke all on function private.enforce_delivery_snapshot_immutable_after_publish() from public, anon;

grant execute on function private.teacher_owns_assignment(uuid) to authenticated, service_role;
grant execute on function private.assignment_has_delivery(uuid) to authenticated, service_role;
grant execute on function private.student_can_read_delivery(uuid) to authenticated, service_role;
grant execute on function private.teacher_can_read_delivery(uuid) to authenticated, service_role;

alter table public.assignments enable row level security;
alter table public.assignment_questions enable row level security;
alter table public.assignment_deliveries enable row level security;
alter table public.delivery_grading_snapshot enable row level security;

revoke all on public.assignments from anon, authenticated;
revoke all on public.assignment_questions from anon, authenticated;
revoke all on public.assignment_deliveries from anon, authenticated;
revoke all on public.delivery_grading_snapshot from anon, authenticated;

grant select on public.assignments to authenticated;
grant select on public.assignment_questions to authenticated;
grant select on public.assignment_deliveries to authenticated;

drop policy if exists "admins select assignments" on public.assignments;
create policy "admins select assignments"
  on public.assignments
  for select
  to authenticated
  using ((select private.is_admin()));

drop policy if exists "admins select assignment questions" on public.assignment_questions;
create policy "admins select assignment questions"
  on public.assignment_questions
  for select
  to authenticated
  using ((select private.is_admin()));

drop policy if exists "admins select assignment deliveries" on public.assignment_deliveries;
create policy "admins select assignment deliveries"
  on public.assignment_deliveries
  for select
  to authenticated
  using ((select private.is_admin()));

comment on function private.student_can_read_delivery(uuid) is
  'True when the current active student has a backend-created submission row for the delivery. No active-enrollment fallback.';

comment on table public.delivery_grading_snapshot is
  'Worker/service-only mark-scheme snapshot. Block 11 enables RLS and grants no authenticated table access.';
