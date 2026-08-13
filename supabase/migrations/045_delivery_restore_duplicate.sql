-- 045_delivery_restore_duplicate.sql
-- Delivery lifecycle polish: restore cancelled delivery + duplicate assignment.
--
-- New SQLSTATEs extending the 044 lifecycle family:
--   P0504 DELIVERY_NOT_CANCELLED
--   P0505 DELIVERY_RESTORE_DEADLINE_REQUIRED
--   P0506 ASSIGNMENT_NOT_FOUND
--
-- Restoring only re-opens a cancelled delivery. Existing submissions, answers,
-- grades, snapshots, and credit charges are preserved.
-- Duplicating copies assignment content/questions into a new assignment row and
-- never copies deliveries, submissions, grading snapshots, or answer state.

create or replace function public.teacher_restore_assignment_delivery(
  p_delivery_id uuid,
  p_deadline timestamptz default null
)
returns table (
  delivery_id uuid,
  status text,
  deadline timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_teacher_id uuid;
  v_delivery public.assignment_deliveries%rowtype;
  v_deadline timestamptz;
begin
  perform set_config('lock_timeout', '5s', true);

  v_teacher_id := private.current_teacher_id();
  if v_teacher_id is null then
    raise exception 'teacher is not authorized'
      using errcode = '42501';
  end if;

  if not private.teacher_has_active_plan(v_teacher_id) then
    raise exception 'teacher plan is not active'
      using errcode = '42501';
  end if;

  if p_deadline is not null and p_deadline <= now() then
    raise exception 'DELIVERY_DEADLINE_NOT_FUTURE'
      using errcode = 'P0503';
  end if;

  perform private.lock_assignment_delivery(p_delivery_id);

  select *
    into v_delivery
    from public.assignment_deliveries
   where public.assignment_deliveries.id = p_delivery_id
   for update;

  if not found or v_delivery.teacher_id <> v_teacher_id then
    raise exception 'DELIVERY_NOT_FOUND'
      using errcode = 'P0501';
  end if;

  if v_delivery.status <> 'cancelled' then
    raise exception 'DELIVERY_NOT_CANCELLED'
      using errcode = 'P0504';
  end if;

  if v_delivery.deadline <= now() and p_deadline is null then
    raise exception 'DELIVERY_RESTORE_DEADLINE_REQUIRED'
      using errcode = 'P0505';
  end if;

  v_deadline := coalesce(p_deadline, v_delivery.deadline);

  update public.assignment_deliveries
     set status = 'published',
         deadline = v_deadline,
         cancelled_at = null
   where public.assignment_deliveries.id = p_delivery_id;

  delivery_id := p_delivery_id;
  status := 'published';
  deadline := v_deadline;
  return next;
end;
$$;

create or replace function public.teacher_duplicate_assignment(
  p_assignment_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_teacher_id uuid;
  v_assignment public.assignments%rowtype;
  v_new_assignment_id uuid;
  v_new_status text;
  v_new_extraction_status text;
begin
  perform set_config('lock_timeout', '5s', true);

  v_teacher_id := private.current_teacher_id();
  if v_teacher_id is null then
    raise exception 'teacher is not authorized'
      using errcode = '42501';
  end if;

  if not private.teacher_has_active_plan(v_teacher_id) then
    raise exception 'teacher plan is not active'
      using errcode = '42501';
  end if;

  select *
    into v_assignment
    from public.assignments
   where public.assignments.id = p_assignment_id
     and public.assignments.status <> 'archived'
   for share;

  if not found or v_assignment.teacher_id <> v_teacher_id then
    raise exception 'ASSIGNMENT_NOT_FOUND'
      using errcode = 'P0506';
  end if;

  if v_assignment.status = 'ready'
     and v_assignment.extraction_status = 'confirmed' then
    v_new_status := 'ready';
    v_new_extraction_status := 'confirmed';
  else
    v_new_status := v_assignment.status;
    v_new_extraction_status := v_assignment.extraction_status;
  end if;

  insert into public.assignments (
    teacher_id,
    title,
    subject,
    description,
    qp_storage_path,
    ms_storage_path,
    qp_file_size_bytes,
    ms_file_size_bytes,
    qp_sha256,
    ms_sha256,
    draft_extraction,
    extraction_status,
    total_max_marks,
    status
  )
  values (
    v_assignment.teacher_id,
    v_assignment.title || ' (copy)',
    v_assignment.subject,
    v_assignment.description,
    v_assignment.qp_storage_path,
    v_assignment.ms_storage_path,
    v_assignment.qp_file_size_bytes,
    v_assignment.ms_file_size_bytes,
    v_assignment.qp_sha256,
    v_assignment.ms_sha256,
    v_assignment.draft_extraction,
    v_new_extraction_status,
    v_assignment.total_max_marks,
    v_new_status
  )
  returning id into v_new_assignment_id;

  insert into public.assignment_questions (
    assignment_id,
    question_number,
    display_order,
    max_marks,
    topic,
    subtopic,
    subpart_structure,
    rubric_notes,
    is_selected,
    question_text,
    question_context
  )
  select
    v_new_assignment_id,
    q.question_number,
    q.display_order,
    q.max_marks,
    q.topic,
    q.subtopic,
    q.subpart_structure,
    q.rubric_notes,
    q.is_selected,
    q.question_text,
    q.question_context
  from public.assignment_questions as q
  where q.assignment_id = p_assignment_id
  order by q.display_order;

  return v_new_assignment_id;
end;
$$;

revoke all on function public.teacher_restore_assignment_delivery(uuid, timestamptz)
  from public, anon;
revoke all on function public.teacher_duplicate_assignment(uuid)
  from public, anon;

grant execute on function public.teacher_restore_assignment_delivery(uuid, timestamptz)
  to authenticated;
grant execute on function public.teacher_duplicate_assignment(uuid)
  to authenticated;

comment on function public.teacher_restore_assignment_delivery(uuid, timestamptz) is
  'Owning active teacher restores a cancelled delivery under the shared delivery lock; past deadlines require a replacement future deadline.';
comment on function public.teacher_duplicate_assignment(uuid) is
  'Owning active teacher duplicates one non-archived assignment and its question rows into a new assignment, without copying deliveries or submissions.';
