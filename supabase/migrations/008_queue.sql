-- 008_queue.sql
-- Block 09: queue bootstrap and transactional enqueue helper

create extension if not exists pgmq;
create extension if not exists pg_cron;

do $$
begin
  perform pgmq.create('enrollment_events');
  perform pgmq.create('delivery_events');
  perform pgmq.create('grading_jobs');
  perform pgmq.create('notification_events');
end;
$$;

create or replace function public.read_queue_once(
  p_queue_name text,
  p_vt integer default 30
)
returns table (
  msg_id bigint,
  read_ct integer,
  enqueued_at timestamptz,
  vt timestamptz,
  message jsonb
)
language sql
security definer
set search_path = public, pgmq
as $$
  select msg_id, read_ct, enqueued_at, vt, message
    from pgmq.read(p_queue_name, p_vt, 1);
$$;

create or replace function public.pop_queue_once(
  p_queue_name text
)
returns table (
  msg_id bigint,
  read_ct integer,
  enqueued_at timestamptz,
  vt timestamptz,
  message jsonb
)
language sql
security definer
set search_path = public, pgmq
as $$
  select msg_id, read_ct, enqueued_at, vt, message
    from pgmq.pop(p_queue_name);
$$;

create or replace function public.enqueue_grading_job(
  p_idempotency_key text,
  p_queue_name text,
  p_job_type text,
  p_payload jsonb,
  p_teacher_id uuid,
  p_student_id uuid,
  p_batch_id uuid,
  p_assignment_delivery_id uuid,
  p_batch_processing_run_id uuid,
  p_answer_upload_id uuid,
  p_credit_lot_id uuid,
  p_credit_spend integer default 0,
  p_priority integer default 100,
  p_correlation_id text default null,
  p_reason text default 'queue_enqueue_spend'
)
returns table (
  worker_job_id uuid,
  pgmq_msg_id bigint,
  created boolean
)
language plpgsql
security definer
set search_path = public, pgmq
as $$
declare
  v_worker_job_id uuid;
  v_existing_msg_id bigint;
  v_message_id bigint;
  v_payload jsonb;
begin
  insert into public.worker_jobs (
    job_type,
    idempotency_key,
    queue_name,
    payload,
    status,
    priority,
    target_table,
    target_id,
    teacher_id,
    student_id,
    batch_id,
    assignment_delivery_id,
    batch_processing_run_id,
    answer_upload_id,
    correlation_id
  )
  values (
    p_job_type,
    p_idempotency_key,
    p_queue_name,
    coalesce(p_payload, '{}'::jsonb),
    'pending',
    p_priority,
    'answer_uploads',
    p_answer_upload_id,
    p_teacher_id,
    p_student_id,
    p_batch_id,
    p_assignment_delivery_id,
    p_batch_processing_run_id,
    p_answer_upload_id,
    p_correlation_id
  )
  on conflict (idempotency_key) do nothing
  returning id into v_worker_job_id;

  if v_worker_job_id is null then
    select public.worker_jobs.id, public.worker_jobs.pgmq_msg_id
      into worker_job_id, v_existing_msg_id
      from public.worker_jobs
     where idempotency_key = p_idempotency_key;

    pgmq_msg_id := v_existing_msg_id;
    created := false;
    return next;
    return;
  end if;

  if p_credit_spend < 0 then
    raise exception 'p_credit_spend must be non-negative';
  end if;

  if p_credit_spend > 0 then
    if p_credit_lot_id is null then
      raise exception 'p_credit_lot_id is required when p_credit_spend > 0';
    end if;

    -- Lock the active plan period row inside the same transaction as the credit
    -- spend so the plan-validity check and the credit mutation form one atomic
    -- protected path (per 99999-build-order.md transactional discipline and
    -- 12-rls-design.md service release invariants).
    perform 1
       from public.teacher_plan_periods
      where teacher_id = p_teacher_id
        and status = 'active'
        and started_at <= now()
        and expires_at > now()
      for update;

    if not found then
      raise exception 'teacher plan is inactive';
    end if;

    update public.credit_lots
       set remaining_amount = remaining_amount - p_credit_spend,
           status = case
             when remaining_amount - p_credit_spend = 0 then 'exhausted'
             else status
           end,
           updated_at = now()
     where id = p_credit_lot_id
       and teacher_id = p_teacher_id
       and status = 'active'
       and remaining_amount >= p_credit_spend;

    if not found then
      raise exception 'credit lot is inactive or has insufficient balance';
    end if;

    insert into public.credit_transactions (
      teacher_id,
      credit_lot_id,
      batch_processing_run_id,
      answer_upload_id,
      delta_amount,
      transaction_type,
      reason
    )
    values (
      p_teacher_id,
      p_credit_lot_id,
      p_batch_processing_run_id,
      p_answer_upload_id,
      -p_credit_spend,
      'spend',
      p_reason
    );
  end if;

  v_payload := coalesce(p_payload, '{}'::jsonb)
    || jsonb_build_object(
      'worker_job_id', v_worker_job_id,
      'job_type', p_job_type
    );

  select *
    into v_message_id
    from pgmq.send(p_queue_name, v_payload);

  update public.worker_jobs
     set payload = v_payload,
         status = 'queued',
         pgmq_msg_id = v_message_id,
         updated_at = now()
   where id = v_worker_job_id;

  worker_job_id := v_worker_job_id;
  pgmq_msg_id := v_message_id;
  created := true;
  return next;
end;
$$;
