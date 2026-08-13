-- 017_enrollment_backfill_rpc.sql
-- Block 18: Late-join submission backfill RPC, delivery lock helper, queue ack helper.

create or replace function private.lock_assignment_delivery(p_delivery_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(170742113, hashtext(p_delivery_id::text));
end;
$$;

revoke all on function private.lock_assignment_delivery(uuid) from public, anon;
grant execute on function private.lock_assignment_delivery(uuid) to authenticated, service_role;

create or replace function public.delete_queue_message(p_queue_name text, p_msg_id bigint)
returns boolean
language sql
security definer
set search_path = public, pgmq
as $$
  select pgmq.delete(p_queue_name, p_msg_id);
$$;

revoke all on function public.delete_queue_message(text, bigint) from public, anon;
grant execute on function public.delete_queue_message(text, bigint) to service_role;

create or replace function public.backfill_enrollment_submissions(p_enrollment_id uuid)
returns table (
  outcome text,
  deliveries_considered integer,
  submissions_created integer,
  submissions_existing integer,
  answers_created integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_enrollment public.enrollments%rowtype;
  v_delivery public.assignment_deliveries%rowtype;
  v_delivery_id uuid;
  v_submission_id uuid;
  v_questions jsonb;
  v_snapshot_question_numbers text[];
  v_expected_count integer;
  v_resolved_count integer;
  v_answer_count integer;
  v_new_answers integer;
  v_deliveries_considered integer := 0;
  v_submissions_created integer := 0;
  v_submissions_existing integer := 0;
  v_answers_created integer := 0;
begin
  select e.*
  into v_enrollment
  from public.enrollments as e
  where e.id = p_enrollment_id;

  if not found or v_enrollment.status <> 'active' then
    return query
    select
      'noop_not_active'::text,
      0,
      0,
      0,
      0;
    return;
  end if;

  for v_delivery_id in
    select d.id
    from public.assignment_deliveries as d
    where d.batch_id = v_enrollment.batch_id
      and d.status = 'published'
      and d.deadline > now()
    order by d.id asc
  loop
    perform private.lock_assignment_delivery(v_delivery_id);

    select d.*
    into v_delivery
    from public.assignment_deliveries as d
    where d.id = v_delivery_id;

    if v_delivery.status <> 'published' or v_delivery.deadline <= now() then
      continue;
    end if;

    v_deliveries_considered := v_deliveries_considered + 1;

    insert into public.submissions (
      student_id,
      assignment_delivery_id,
      teacher_id,
      batch_id,
      status
    )
    values (
      v_enrollment.student_id,
      v_delivery.id,
      v_delivery.teacher_id,
      v_delivery.batch_id,
      'not_started'
    )
    on conflict (student_id, assignment_delivery_id) do nothing
    returning id into v_submission_id;

    if v_submission_id is null then
      select s.id
      into v_submission_id
      from public.submissions as s
      where s.student_id = v_enrollment.student_id
        and s.assignment_delivery_id = v_delivery.id;

      v_submissions_existing := v_submissions_existing + 1;
    else
      v_submissions_created := v_submissions_created + 1;
    end if;

    v_questions := case
      when jsonb_typeof(v_delivery.questions_snapshot) = 'array'
        then v_delivery.questions_snapshot
      when jsonb_typeof(v_delivery.questions_snapshot) = 'object'
        then coalesce(v_delivery.questions_snapshot -> 'questions', '[]'::jsonb)
      else '[]'::jsonb
    end;

    select coalesce(array_agg(elem ->> 'question_number'), array[]::text[])
    into v_snapshot_question_numbers
    from jsonb_array_elements(v_questions) as elem;

    v_expected_count := coalesce(array_length(v_snapshot_question_numbers, 1), 0);

    if v_expected_count = 0 then
      raise exception 'BACKFILL_SNAPSHOT_MISMATCH: empty snapshot for delivery %', v_delivery.id
        using errcode = '23514';
    end if;

    select count(*)::integer
    into v_resolved_count
    from public.assignment_questions as q
    where q.assignment_id = v_delivery.assignment_id
      and q.is_selected = true
      and q.question_number = any (v_snapshot_question_numbers);

    if v_resolved_count <> v_expected_count then
      raise exception 'BACKFILL_SNAPSHOT_MISMATCH: expected % questions, resolved % for delivery %',
        v_expected_count, v_resolved_count, v_delivery.id
        using errcode = '23514';
    end if;

    with inserted as (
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
        v_delivery.teacher_id,
        v_delivery.batch_id,
        v_enrollment.student_id,
        'not_started',
        q.max_marks
      from public.assignment_questions as q
      where q.assignment_id = v_delivery.assignment_id
        and q.is_selected = true
        and q.question_number = any (v_snapshot_question_numbers)
      on conflict (submission_id, assignment_question_id) do nothing
      returning id
    )
    select count(*)::integer
    into v_new_answers
    from inserted;

    v_answers_created := v_answers_created + v_new_answers;

    select count(*)::integer
    into v_answer_count
    from public.submission_answers as sa
    where sa.submission_id = v_submission_id
      and sa.assignment_question_id in (
        select q.id
        from public.assignment_questions as q
        where q.assignment_id = v_delivery.assignment_id
          and q.is_selected = true
          and q.question_number = any (v_snapshot_question_numbers)
      );

    if v_answer_count <> v_expected_count then
      raise exception 'BACKFILL_SNAPSHOT_MISMATCH: expected % answers, found % for delivery %',
        v_expected_count, v_answer_count, v_delivery.id
        using errcode = '23514';
    end if;
  end loop;

  if v_deliveries_considered = 0 then
    return query
    select
      'noop_no_open_deliveries'::text,
      0,
      0,
      0,
      0;
  else
    return query
    select
      'backfilled'::text,
      v_deliveries_considered,
      v_submissions_created,
      v_submissions_existing,
      v_answers_created;
  end if;
end;
$$;

revoke all on function public.backfill_enrollment_submissions(uuid) from public, anon;
grant execute on function public.backfill_enrollment_submissions(uuid) to service_role;
