-- Gradescope P1.2: student-open regrade requests and atomic teacher resolution.

create table public.answer_regrade_requests (
  id uuid primary key default gen_random_uuid(),
  submission_answer_id uuid not null references public.submission_answers(id) on delete cascade,
  assignment_delivery_id uuid not null references public.assignment_deliveries(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  reason text not null,
  status text not null default 'open' check (status in ('open', 'resolved', 'closed')),
  teacher_response text,
  responded_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (length(btrim(reason)) between 1 and 2000),
  check ((status = 'closed') = (closed_at is not null))
);

create unique index answer_regrade_requests_one_active
  on public.answer_regrade_requests(submission_answer_id)
  where status in ('open', 'resolved');
create index answer_regrade_requests_teacher_queue
  on public.answer_regrade_requests(teacher_id, status, created_at);

create trigger set_updated_at before update on public.answer_regrade_requests
for each row execute function public.set_updated_at();

alter table public.answer_regrade_requests enable row level security;
grant select on public.answer_regrade_requests to authenticated;
create policy "students select own regrade requests" on public.answer_regrade_requests
  for select to authenticated using (student_id = private.current_student_id());
create policy "teachers select owned regrade requests" on public.answer_regrade_requests
  for select to authenticated using (teacher_id = private.current_teacher_id() and private.teacher_has_active_plan(teacher_id));

create or replace function public.student_open_answer_regrade_request(p_answer_id uuid, p_reason text)
returns public.answer_regrade_requests
language plpgsql security definer set search_path = '' as $$
declare v_student_id uuid; v_request public.answer_regrade_requests%rowtype;
begin
  v_student_id := private.current_student_id();
  if v_student_id is null then raise exception 'student access required' using errcode = '42501'; end if;
  if not exists (
    select 1 from public.submission_answers sa
    join public.submissions s on s.id = sa.submission_id
    where sa.id = p_answer_id and sa.student_id = v_student_id
      and sa.status = 'graded' and s.status = 'results_ready' and s.results_ready_at is not null
  ) then raise exception 'released answer not found' using errcode = 'P0002'; end if;
  insert into public.answer_regrade_requests (
    submission_answer_id, assignment_delivery_id, student_id, teacher_id, reason
  ) select sa.id, s.assignment_delivery_id, sa.student_id, sa.teacher_id, btrim(p_reason)
      from public.submission_answers sa join public.submissions s on s.id = sa.submission_id
     where sa.id = p_answer_id
  returning * into v_request;
  return v_request;
exception when unique_violation then
  raise exception 'active regrade request already exists' using errcode = 'P5401';
end;
$$;

create or replace function public.teacher_update_answer_regrade_request(
  p_teacher_id uuid,
  p_request_id uuid,
  p_action text,
  p_teacher_response text default null,
  p_rubric_item_id uuid default null,
  p_applied boolean default null,
  p_point_adjustment integer default null
) returns public.answer_regrade_requests
language plpgsql security definer set search_path = '' as $$
declare v_request public.answer_regrade_requests%rowtype;
begin
  if not private.teacher_has_active_plan(p_teacher_id) then raise exception 'teacher plan is not active' using errcode = '42501'; end if;
  select * into v_request from public.answer_regrade_requests
   where id = p_request_id and teacher_id = p_teacher_id for update;
  if v_request.id is null then raise exception 'regrade request not found' using errcode = 'P0002'; end if;

  if p_action = 'respond' then
    if v_request.status = 'closed' or nullif(btrim(p_teacher_response), '') is null then
      raise exception 'response is required for an open request' using errcode = '22023';
    end if;
    perform private.assert_teacher_owns_answer(p_teacher_id, v_request.submission_answer_id);
    if p_rubric_item_id is not null then
      if p_applied is null then raise exception 'applied is required' using errcode = '22023'; end if;
      if not exists (select 1 from public.assignment_question_rubric_items i join public.submission_answers sa on sa.assignment_question_id = i.assignment_question_id where i.id = p_rubric_item_id and sa.id = v_request.submission_answer_id) then
        raise exception 'rubric item not found' using errcode = 'P0002';
      end if;
      if p_applied then insert into public.submission_answer_rubric_marks(submission_answer_id, rubric_item_id) values (v_request.submission_answer_id, p_rubric_item_id) on conflict do nothing;
      else delete from public.submission_answer_rubric_marks where submission_answer_id = v_request.submission_answer_id and rubric_item_id = p_rubric_item_id; end if;
    end if;
    if p_point_adjustment is not null then update public.submission_answers set point_adjustment = p_point_adjustment where id = v_request.submission_answer_id; end if;
    if p_rubric_item_id is not null or p_point_adjustment is not null then perform private.recompute_rubric_answer(v_request.submission_answer_id); end if;
    update public.answer_regrade_requests set status = 'resolved', teacher_response = btrim(p_teacher_response), responded_at = now(), closed_at = null where id = p_request_id returning * into v_request;
  elsif p_action = 'close' then
    update public.answer_regrade_requests set status = 'closed', closed_at = now() where id = p_request_id returning * into v_request;
  else
    raise exception 'invalid regrade action' using errcode = '22023';
  end if;
  return v_request;
end;
$$;

revoke all on function public.student_open_answer_regrade_request(uuid, text) from public, anon;
grant execute on function public.student_open_answer_regrade_request(uuid, text) to authenticated;
revoke all on function public.teacher_update_answer_regrade_request(uuid, uuid, text, text, uuid, boolean, integer) from public, anon, authenticated;
grant execute on function public.teacher_update_answer_regrade_request(uuid, uuid, text, text, uuid, boolean, integer) to service_role;
