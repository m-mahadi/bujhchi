-- 023_processing_worker.sql
-- Block 27: Processing worker RPC and dead-letter queue.

do $$
begin
  perform pgmq.create('processing_worker_dead_letters');
end;
$$;

create or replace function public.enqueue_processing_worker_dead_letter(
  p_message jsonb
)
returns bigint
language plpgsql
security definer
set search_path = public, pgmq
as $$
declare
  v_message_id bigint;
begin
  select *
    into v_message_id
    from pgmq.send(
      'processing_worker_dead_letters',
      coalesce(p_message, '{}'::jsonb)
    );

  return v_message_id;
end;
$$;

revoke all on function public.enqueue_processing_worker_dead_letter(jsonb) from public, anon, authenticated;
grant execute on function public.enqueue_processing_worker_dead_letter(jsonb) to service_role;

create or replace function public.start_batch_processing_run(
  p_assignment_delivery_id uuid,
  p_credit_outcome text,
  p_correlation_id text default null,
  p_credit_spend_per_answer integer default 0,
  p_credit_lot_id uuid default null
)
returns table (
  run_id uuid,
  assignment_delivery_id uuid,
  run_status text,
  delivery_status text,
  submitted_answer_count integer,
  required_credit_count integer,
  jobs_enqueued integer,
  created boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_delivery public.assignment_deliveries%rowtype;
  v_existing public.batch_processing_runs%rowtype;
  v_run_id uuid;
  v_answers jsonb := '[]'::jsonb;
  v_answer_count integer := 0;
  v_jobs_enqueued integer := 0;
  v_now timestamptz := now();
  v_run_status text;
  v_delivery_status text;
  v_answer record;
  v_enqueue record;
begin
  if p_credit_outcome not in ('ok', 'inactive_plan', 'insufficient') then
    raise exception 'INVALID_CREDIT_OUTCOME' using errcode = 'P2704';
  end if;

  if p_credit_spend_per_answer < 0 then
    raise exception 'p_credit_spend_per_answer must be non-negative' using errcode = 'P2705';
  end if;

  perform private.lock_assignment_delivery(p_assignment_delivery_id);

  select *
    into v_delivery
    from public.assignment_deliveries
   where public.assignment_deliveries.id = p_assignment_delivery_id
   for update;

  if not found then
    raise exception 'DELIVERY_NOT_FOUND' using errcode = 'P2701';
  end if;

  select *
    into v_existing
    from public.batch_processing_runs
   where public.batch_processing_runs.assignment_delivery_id = p_assignment_delivery_id;

  if found then
    run_id := v_existing.id;
    assignment_delivery_id := v_existing.assignment_delivery_id;
    run_status := v_existing.status;
    delivery_status := v_delivery.status;
    submitted_answer_count := v_existing.submitted_answer_count;
    required_credit_count := v_existing.required_credit_count;
    jobs_enqueued := 0;
    created := false;
    return next;
    return;
  end if;

  if v_delivery.status <> 'closed' then
    raise exception 'DELIVERY_NOT_CLOSED' using errcode = 'P2702';
  end if;

  if v_delivery.closed_at is null then
    raise exception 'DELIVERY_NOT_CLOSED' using errcode = 'P2702';
  end if;

  if v_delivery.closed_at + interval '60 seconds' > v_now then
    raise exception 'DELIVERY_GRACE_WINDOW_ACTIVE' using errcode = 'P2703';
  end if;

  perform 1
    from public.submissions
   where public.submissions.assignment_delivery_id = p_assignment_delivery_id
     and public.submissions.status = 'submitted'
   for update;

  with locked_answers as (
    select
      sa.id as submission_answer_id,
      au.id as answer_upload_id,
      s.student_id as student_id
    from public.submissions as s
    join public.submission_answers as sa
      on sa.submission_id = s.id
    join public.answer_uploads as au
      on au.submission_answer_id = sa.id
    where s.assignment_delivery_id = p_assignment_delivery_id
      and s.status = 'submitted'
      and sa.status = 'uploaded'
      and au.is_current = true
      and au.uploaded_at is not null
    order by sa.id asc, au.id asc
    for update of sa, au
  )
  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'submission_answer_id', locked_answers.submission_answer_id,
               'answer_upload_id', locked_answers.answer_upload_id,
               'student_id', locked_answers.student_id
             )
             order by locked_answers.submission_answer_id, locked_answers.answer_upload_id
           ),
           '[]'::jsonb
         )
    into v_answers
    from locked_answers;

  v_answer_count := jsonb_array_length(v_answers);

  if p_credit_outcome = 'inactive_plan' then
    v_run_status := 'held_inactive_plan';
    v_delivery_status := 'held';
  elsif p_credit_outcome = 'insufficient' then
    v_run_status := 'held_insufficient_credits';
    v_delivery_status := 'held';
  elsif v_answer_count = 0 then
    v_run_status := 'completed';
    v_delivery_status := 'completed';
  else
    v_run_status := 'processing';
    v_delivery_status := 'processing';
  end if;

  insert into public.batch_processing_runs (
    assignment_delivery_id,
    teacher_id,
    batch_id,
    status,
    pending_count,
    submitted_answer_count,
    required_credit_count,
    credits_consumed,
    initiated_by,
    started_at,
    completed_at
  )
  values (
    p_assignment_delivery_id,
    v_delivery.teacher_id,
    v_delivery.batch_id,
    v_run_status,
    case when v_run_status = 'processing' then v_answer_count else 0 end,
    v_answer_count,
    v_answer_count,
    case when v_run_status = 'processing' then v_answer_count * p_credit_spend_per_answer else 0 end,
    'system',
    case when v_run_status in ('processing', 'completed') then v_now else null end,
    case when v_run_status = 'completed' then v_now else null end
  )
  returning public.batch_processing_runs.id into v_run_id;

  update public.assignment_deliveries
     set status = v_delivery_status
   where public.assignment_deliveries.id = p_assignment_delivery_id;

  if v_run_status in ('processing', 'completed') then
    update public.submissions
       set status = 'locked_for_processing',
           locked_at = v_now
     where public.submissions.assignment_delivery_id = p_assignment_delivery_id
       and public.submissions.status = 'submitted';
  end if;

  if v_run_status = 'processing' then
    if p_credit_spend_per_answer > 0 and p_credit_lot_id is null then
      raise exception 'p_credit_lot_id is required when p_credit_spend_per_answer > 0'
        using errcode = 'P2706';
    end if;

    for v_answer in
      select *
        from jsonb_to_recordset(v_answers) as answer(
          submission_answer_id uuid,
          answer_upload_id uuid,
          student_id uuid
        )
    loop
      select *
        into v_enqueue
        from public.enqueue_grading_job(
          'grade:' || v_run_id::text || ':' || v_answer.answer_upload_id::text,
          'grading_jobs',
          'grade_assignment_answer_upload',
          jsonb_build_object(
            'run_id', v_run_id,
            'submission_answer_id', v_answer.submission_answer_id,
            'answer_upload_id', v_answer.answer_upload_id,
            'correlation_id', p_correlation_id
          ),
          v_delivery.teacher_id,
          v_answer.student_id,
          v_delivery.batch_id,
          p_assignment_delivery_id,
          v_run_id,
          v_answer.answer_upload_id,
          p_credit_lot_id,
          p_credit_spend_per_answer,
          100,
          p_correlation_id,
          'block_27_processing_worker'
        );

      if v_enqueue.created then
        v_jobs_enqueued := v_jobs_enqueued + 1;
      end if;
    end loop;
  end if;

  run_id := v_run_id;
  assignment_delivery_id := p_assignment_delivery_id;
  run_status := v_run_status;
  delivery_status := v_delivery_status;
  submitted_answer_count := v_answer_count;
  required_credit_count := v_answer_count;
  jobs_enqueued := v_jobs_enqueued;
  created := true;
  return next;
end;
$$;

revoke all on function public.start_batch_processing_run(uuid, text, text, integer, uuid) from public, anon, authenticated;
grant execute on function public.start_batch_processing_run(uuid, text, text, integer, uuid) to service_role;

comment on function public.enqueue_processing_worker_dead_letter(jsonb) is
  'Block 27: writes compact ProcessingWorker diagnostics to the processing_worker_dead_letters pgmq queue.';

comment on function public.start_batch_processing_run(uuid, text, text, integer, uuid) is
  'Block 27: atomically starts or holds a closed assignment delivery processing run and enqueues per-answer grading jobs.';
