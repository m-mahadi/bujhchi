-- 020_assignment_deliver.sql
-- Block 22: publish assignment delivery + create submission slots.

create or replace function private.prevent_assignment_question_insert_delete_after_delivery()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_assignment_id uuid;
begin
  if tg_op = 'INSERT' then
    v_assignment_id := new.assignment_id;
  else
    v_assignment_id := old.assignment_id;
  end if;

  if exists (
    select 1
    from public.assignment_deliveries as d
    where d.assignment_id = v_assignment_id
  ) then
    raise exception 'delivered assignment questions are immutable'
      using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    return new;
  end if;

  return old;
end;
$$;

drop trigger if exists a_prevent_assignment_question_insert_delete_after_delivery
  on public.assignment_questions;
create trigger a_prevent_assignment_question_insert_delete_after_delivery
  before insert or delete on public.assignment_questions
  for each row execute function private.prevent_assignment_question_insert_delete_after_delivery();

revoke all on function private.prevent_assignment_question_insert_delete_after_delivery()
  from public, anon;

create or replace function public.teacher_deliver_assignment(
  p_assignment_id uuid,
  p_batch_id uuid,
  p_deadline timestamptz
)
returns table (
  delivery_id uuid,
  deadline timestamptz,
  questions_snapshot jsonb,
  submissions_created integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_teacher_id uuid;
  v_assignment public.assignments%rowtype;
  v_batch public.batches%rowtype;
  v_selected_count integer;
  v_valid_count integer;
  v_duplicate_count integer;
  v_total_marks integer;
  v_questions_snapshot jsonb;
  v_grading_per_question jsonb;
  v_delivery_id uuid;
  v_enrollment record;
  v_submission_id uuid;
  v_submissions_created integer := 0;
  v_answer_count integer;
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

  if p_deadline is null or p_deadline <= now() then
    raise exception 'deadline must be in the future'
      using errcode = '22023';
  end if;

  select a.*
    into v_assignment
    from public.assignments as a
   where a.id = p_assignment_id
   for update;

  if not found or v_assignment.teacher_id <> v_teacher_id then
    raise exception 'assignment not found'
      using errcode = 'P0002';
  end if;

  if v_assignment.status <> 'ready'
     or v_assignment.extraction_status <> 'confirmed' then
    raise exception 'assignment is not confirmed'
      using errcode = '22023';
  end if;

  select b.*
    into v_batch
    from public.batches as b
   where b.id = p_batch_id
   for update;

  if not found
     or v_batch.teacher_id <> v_teacher_id
     or v_batch.status <> 'active' then
    raise exception 'batch not found'
      using errcode = 'P0002';
  end if;

  perform pg_advisory_xact_lock(
    170742114,
    hashtext(p_assignment_id::text || ':' || p_batch_id::text)
  );

  if exists (
    select 1
    from public.assignment_deliveries as d
    where d.assignment_id = p_assignment_id
      and d.batch_id = p_batch_id
  ) then
    raise exception 'delivery already exists'
      using errcode = 'P0001';
  end if;

  select count(*)::integer
    into v_selected_count
    from public.assignment_questions as q
   where q.assignment_id = p_assignment_id
     and q.is_selected = true;

  select count(*)::integer
    into v_valid_count
    from public.assignment_questions as q
   where q.assignment_id = p_assignment_id
     and q.is_selected = true
     and btrim(coalesce(q.question_text, '')) <> ''
     and btrim(coalesce(q.rubric_notes, '')) <> ''
     and q.max_marks > 0;

  select count(*)::integer
    into v_duplicate_count
    from (
      select q.question_number
      from public.assignment_questions as q
      where q.assignment_id = p_assignment_id
        and q.is_selected = true
      group by q.question_number
      having count(*) > 1
    ) as duplicates;

  if v_selected_count = 0
     or v_valid_count <> v_selected_count
     or v_duplicate_count <> 0 then
    raise exception 'assignment is not confirmed'
      using errcode = '22023';
  end if;

  select
      coalesce(sum(q.max_marks), 0)::integer,
      jsonb_build_object(
        'schema_version', 1,
        'questions',
        coalesce(
          jsonb_agg(
            jsonb_build_object(
              'display_order', q.display_order,
              'question_number', q.question_number,
              'question_text', btrim(coalesce(q.question_text, '')),
              'max_marks', q.max_marks
            )
            order by q.display_order
          ),
          '[]'::jsonb
        ),
        'total_max_marks', coalesce(sum(q.max_marks), 0)::integer
      ),
      coalesce(
        jsonb_agg(
          jsonb_build_object(
            'question_number', q.question_number,
            'mark_scheme_text', btrim(coalesce(q.rubric_notes, ''))
          )
          order by q.display_order
        ),
        '[]'::jsonb
      )
    into v_total_marks,
         v_questions_snapshot,
         v_grading_per_question
    from public.assignment_questions as q
   where q.assignment_id = p_assignment_id
     and q.is_selected = true;

  insert into public.assignment_deliveries (
    assignment_id,
    batch_id,
    teacher_id,
    published_by_teacher_id,
    deadline,
    published_at,
    status,
    questions_snapshot
  )
  values (
    p_assignment_id,
    p_batch_id,
    v_teacher_id,
    v_teacher_id,
    p_deadline,
    now(),
    'published',
    v_questions_snapshot
  )
  returning id into v_delivery_id;

  insert into public.delivery_grading_snapshot (
    assignment_delivery_id,
    schema_version,
    per_question
  )
  values (
    v_delivery_id,
    1,
    v_grading_per_question
  );

  for v_enrollment in
    select e.id, e.student_id
    from public.enrollments as e
    where e.batch_id = p_batch_id
      and e.status = 'active'
    order by e.id
    for update
  loop
    v_submission_id := null;

    insert into public.submissions (
      student_id,
      assignment_delivery_id,
      teacher_id,
      batch_id,
      status
    )
    values (
      v_enrollment.student_id,
      v_delivery_id,
      v_teacher_id,
      p_batch_id,
      'not_started'
    )
    on conflict (student_id, assignment_delivery_id) do nothing
    returning id into v_submission_id;

    if v_submission_id is null then
      select s.id
        into v_submission_id
        from public.submissions as s
       where s.student_id = v_enrollment.student_id
         and s.assignment_delivery_id = v_delivery_id;
    else
      v_submissions_created := v_submissions_created + 1;
    end if;

    if v_submission_id is null then
      raise exception 'delivery publish integrity failure'
        using errcode = '23514';
    end if;

    insert into public.submission_answers (
      submission_id,
      assignment_question_id,
      teacher_id,
      batch_id,
      student_id,
      status,
      max_marks
    )
    select
      v_submission_id,
      q.id,
      v_teacher_id,
      p_batch_id,
      v_enrollment.student_id,
      'not_started',
      q.max_marks
    from public.assignment_questions as q
    where q.assignment_id = p_assignment_id
      and q.is_selected = true
    order by q.display_order
    on conflict (submission_id, assignment_question_id) do nothing;

    select count(*)::integer
      into v_answer_count
      from public.submission_answers as sa
      join public.assignment_questions as q
        on q.id = sa.assignment_question_id
     where sa.submission_id = v_submission_id
       and q.assignment_id = p_assignment_id
       and q.is_selected = true;

    if v_answer_count <> v_selected_count then
      raise exception 'delivery publish integrity failure'
        using errcode = '23514';
    end if;
  end loop;

  return query
  select
    v_delivery_id,
    p_deadline,
    v_questions_snapshot,
    v_submissions_created;
end;
$$;

comment on function public.teacher_deliver_assignment(uuid, uuid, timestamptz) is
  'Publishes a ready/confirmed assignment to an active owned batch, writes student-safe and grading snapshots, and creates not_started submission slots atomically.';

revoke all on function public.teacher_deliver_assignment(uuid, uuid, timestamptz)
  from public, anon;
grant execute on function public.teacher_deliver_assignment(uuid, uuid, timestamptz)
  to authenticated;
