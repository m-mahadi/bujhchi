-- Gradescope P0.6: explicit, atomic publication of teacher-entered grades.

alter table public.assignment_deliveries
  add column grades_published_at timestamptz;

create or replace function public.teacher_publish_manual_grades(
  p_teacher_id uuid,
  p_delivery_id uuid
) returns table (
  published_at timestamptz,
  submissions_released integer,
  answers_released integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_delivery public.assignment_deliveries%rowtype;
  v_mode text;
  v_published_at timestamptz;
  v_submissions integer;
  v_answers integer;
begin
  if not private.teacher_has_active_plan(p_teacher_id) then
    raise exception 'teacher plan is not active' using errcode = '42501';
  end if;

  perform private.lock_assignment_delivery(p_delivery_id);
  select d.*
    into v_delivery
    from public.assignment_deliveries d
   where d.id = p_delivery_id
     and d.teacher_id = p_teacher_id
   for update of d;

  if v_delivery.id is null then
    raise exception 'delivery not found' using errcode = 'P0002';
  end if;
  select grading_mode into v_mode
    from public.assignments
   where id = v_delivery.assignment_id;
  if v_mode not in ('manual', 'ai_assist') then
    raise exception 'explicit grade publication is only available for manual grading modes'
      using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.submissions s
     where s.assignment_delivery_id = p_delivery_id
  ) or exists (
    select 1
      from public.submission_answers sa
      join public.submissions s on s.id = sa.submission_id
     where s.assignment_delivery_id = p_delivery_id
       and sa.status <> 'graded'
  ) then
    raise exception 'all answers must be graded before publication' using errcode = 'P5201';
  end if;

  v_published_at := coalesce(v_delivery.grades_published_at, now());

  update public.submissions
     set status = 'results_ready',
         results_ready_at = coalesce(results_ready_at, v_published_at)
   where assignment_delivery_id = p_delivery_id
     and status <> 'results_ready';
  get diagnostics v_submissions = row_count;

  -- Existing AI result rows, if any, use the original migration-004 release
  -- invariant. The parent submissions are made results_ready first, in this
  -- same transaction. Pure manual answers need no synthetic AI result row.
  update public.grade_results gr
     set results_released_at = v_published_at
    from public.answer_uploads au
    join public.submission_answers sa on sa.id = au.submission_answer_id
    join public.submissions s on s.id = sa.submission_id
   where gr.answer_upload_id = au.id
     and s.assignment_delivery_id = p_delivery_id
     and gr.results_released_at is null;

  update public.assignment_deliveries
     set grades_published_at = v_published_at
   where id = p_delivery_id
     and grades_published_at is null;

  select count(*)::integer into v_answers
    from public.submission_answers sa
    join public.submissions s on s.id = sa.submission_id
   where s.assignment_delivery_id = p_delivery_id
     and sa.status = 'graded';

  return query select v_published_at, v_submissions, v_answers;
end;
$$;

revoke all on function public.teacher_publish_manual_grades(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.teacher_publish_manual_grades(uuid, uuid)
  to service_role;

comment on column public.assignment_deliveries.grades_published_at is
  'Teacher-confirmed publication time for manual or AI-assist grading.';
comment on function public.teacher_publish_manual_grades(uuid, uuid) is
  'Active owning teacher atomically releases a fully graded manual delivery; existing grade_results pass the migration-004 release invariant.';
