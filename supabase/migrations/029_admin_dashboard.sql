-- 029_admin_dashboard.sql
-- Block 39: admin support dashboard mutation RPCs.
--   All service-only (revoke from public/anon/authenticated, grant to
--   service_role) and SECURITY DEFINER. Each mutation writes its
--   admin_audit_logs row in the same transaction, per the admin compass.
--   No tables are created here. New SQLSTATEs: P3901-P3904.

-- ---------------------------------------------------------------------------
-- Per-teacher feature flag toggle (Block 36 'real_grading' canary, admin write).
-- ---------------------------------------------------------------------------

create or replace function public.admin_set_teacher_feature_flag(
  p_admin_user_id uuid,
  p_teacher_id uuid,
  p_flag_key text,
  p_enabled boolean
)
returns table (
  flag_id uuid,
  audit_log_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_flag_id uuid;
  v_audit_id uuid;
begin
  if not exists (select 1 from public.teachers as t where t.id = p_teacher_id) then
    raise exception 'TEACHER_NOT_FOUND' using errcode = 'P3901';
  end if;

  -- OUT param names must not shadow the column names referenced in the ON
  -- CONFLICT target / SET list, so this function returns only ids; the caller
  -- already knows flag_key + enabled (they are the inputs it just set).
  insert into public.teacher_feature_flags (
    teacher_id, flag_key, enabled, updated_by_admin_user_id
  )
  values (p_teacher_id, p_flag_key, coalesce(p_enabled, false), p_admin_user_id)
  on conflict (teacher_id, flag_key)
  do update set
    enabled = excluded.enabled,
    updated_by_admin_user_id = excluded.updated_by_admin_user_id
  returning public.teacher_feature_flags.id
    into v_flag_id;

  insert into public.admin_audit_logs (
    admin_user_id, action_type, target_entity_type, target_entity_id, metadata
  )
  values (
    p_admin_user_id,
    'feature_flag_set',
    'teacher',
    p_teacher_id,
    jsonb_build_object('flag_key', p_flag_key, 'enabled', coalesce(p_enabled, false))
  )
  returning public.admin_audit_logs.id into v_audit_id;

  flag_id := v_flag_id;
  audit_log_id := v_audit_id;
  return next;
end;
$$;

revoke all on function public.admin_set_teacher_feature_flag(uuid, uuid, text, boolean)
  from public, anon, authenticated;
grant execute on function public.admin_set_teacher_feature_flag(uuid, uuid, text, boolean)
  to service_role;

-- ---------------------------------------------------------------------------
-- Create a subsequent admin. The auth.users row is created by the API handler
-- (service-role auth admin) first; this RPC binds the role + profile + audit
-- atomically. P3904 on any identity conflict (existing role or email).
-- ---------------------------------------------------------------------------

create or replace function public.admin_create_admin_user(
  p_actor_admin_user_id uuid,
  p_new_auth_user_id uuid,
  p_full_name text,
  p_email text
)
returns table (
  admin_user_id uuid,
  audit_log_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin_id uuid;
  v_audit_id uuid;
begin
  if exists (
    select 1 from public.auth_user_roles as r where r.auth_user_id = p_new_auth_user_id
  ) then
    raise exception 'ADMIN_IDENTITY_CONFLICT' using errcode = 'P3904';
  end if;

  if exists (select 1 from public.admin_users as a where a.email = p_email) then
    raise exception 'ADMIN_IDENTITY_CONFLICT' using errcode = 'P3904';
  end if;

  insert into public.auth_user_roles (auth_user_id, role)
  values (p_new_auth_user_id, 'admin');

  insert into public.admin_users (auth_user_id, full_name, email, status)
  values (p_new_auth_user_id, p_full_name, p_email, 'active')
  returning public.admin_users.id into v_admin_id;

  insert into public.admin_audit_logs (
    admin_user_id, action_type, target_entity_type, target_entity_id, metadata
  )
  values (
    p_actor_admin_user_id,
    'admin_user_create',
    'admin_user',
    v_admin_id,
    jsonb_build_object('email', p_email)
  )
  returning public.admin_audit_logs.id into v_audit_id;

  admin_user_id := v_admin_id;
  audit_log_id := v_audit_id;
  return next;
end;
$$;

revoke all on function public.admin_create_admin_user(uuid, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.admin_create_admin_user(uuid, uuid, text, text)
  to service_role;

-- ---------------------------------------------------------------------------
-- Dead-letter grading jobs: list / dismiss / retry.
--   The dead-letter diagnostic enqueued by the grading worker carries:
--   { msg_id, read_ct, code, run_id, answer_upload_id, correlation_id }
--   (no submission_answer_id — it is resolved from answer_uploads here).
-- ---------------------------------------------------------------------------

create or replace function public.admin_list_dead_letter_grading_jobs(
  p_limit integer default 50
)
returns table (
  msg_id bigint,
  enqueued_at timestamptz,
  read_ct integer,
  code text,
  run_id uuid,
  answer_upload_id uuid,
  correlation_id text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
    select
      q.msg_id,
      q.enqueued_at,
      q.read_ct,
      q.message->>'code',
      nullif(q.message->>'run_id', '')::uuid,
      nullif(q.message->>'answer_upload_id', '')::uuid,
      q.message->>'correlation_id'
    from pgmq.q_grading_jobs_dead_letters as q
    order by q.enqueued_at desc
    limit greatest(1, least(coalesce(p_limit, 50), 200));
end;
$$;

revoke all on function public.admin_list_dead_letter_grading_jobs(integer)
  from public, anon, authenticated;
grant execute on function public.admin_list_dead_letter_grading_jobs(integer)
  to service_role;

create or replace function public.admin_dismiss_dead_letter_grading_job(
  p_admin_user_id uuid,
  p_msg_id bigint,
  p_reason text
)
returns table (
  dismissed boolean,
  audit_log_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_message jsonb;
  v_answer_upload uuid;
  v_run uuid;
  v_audit_id uuid;
begin
  select q.message into v_message
    from pgmq.q_grading_jobs_dead_letters as q
   where q.msg_id = p_msg_id;

  if not found then
    raise exception 'DEAD_LETTER_NOT_FOUND' using errcode = 'P3903';
  end if;

  v_answer_upload := nullif(v_message->>'answer_upload_id', '')::uuid;
  v_run := nullif(v_message->>'run_id', '')::uuid;

  -- Claim the message: delete returns false if another transaction (a racing
  -- dismiss/retry) already consumed it, so we never double-audit a no-op.
  if not coalesce((select pgmq.delete('grading_jobs_dead_letters', p_msg_id)), false) then
    raise exception 'DEAD_LETTER_NOT_FOUND' using errcode = 'P3903';
  end if;

  insert into public.admin_audit_logs (
    admin_user_id, action_type, target_entity_type, target_entity_id, notes, metadata
  )
  values (
    p_admin_user_id,
    'grading_dead_letter_dismiss',
    'answer_upload',
    v_answer_upload,
    left(coalesce(p_reason, ''), 500),
    jsonb_build_object('msg_id', p_msg_id, 'run_id', v_run)
  )
  returning public.admin_audit_logs.id into v_audit_id;

  dismissed := true;
  audit_log_id := v_audit_id;
  return next;
end;
$$;

revoke all on function public.admin_dismiss_dead_letter_grading_job(uuid, bigint, text)
  from public, anon, authenticated;
grant execute on function public.admin_dismiss_dead_letter_grading_job(uuid, bigint, text)
  to service_role;

-- Retry: reopen the run for ONE answer and re-enqueue its grading job. Only the
-- retried submission is reverted to locked_for_processing; every other student's
-- released grade_results stay released, so the 004 release invariant holds when
-- private.release_processing_run runs again (it only re-releases this answer).
create or replace function public.admin_retry_dead_letter_grading_job(
  p_admin_user_id uuid,
  p_msg_id bigint,
  p_reason text
)
returns table (
  retried boolean,
  run_id uuid,
  answer_upload_id uuid,
  submission_answer_id uuid,
  run_status text,
  pending_count integer,
  audit_log_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_message jsonb;
  v_run_id uuid;
  v_upload_id uuid;
  v_answer_id uuid;
  v_run public.batch_processing_runs%rowtype;
  v_upload public.answer_uploads%rowtype;
  v_answer public.submission_answers%rowtype;
  v_submission public.submissions%rowtype;
  v_ledger_updated integer;
  v_audit_id uuid;
  v_now timestamptz := now();
  v_pending integer;
  v_status text;
begin
  select q.message into v_message
    from pgmq.q_grading_jobs_dead_letters as q
   where q.msg_id = p_msg_id;

  if not found then
    raise exception 'DEAD_LETTER_NOT_FOUND' using errcode = 'P3903';
  end if;

  v_run_id := nullif(v_message->>'run_id', '')::uuid;
  v_upload_id := nullif(v_message->>'answer_upload_id', '')::uuid;

  if v_run_id is null or v_upload_id is null then
    raise exception 'DEAD_LETTER_NOT_RETRYABLE: missing ids' using errcode = 'P3902';
  end if;

  select * into v_run
    from public.batch_processing_runs
   where public.batch_processing_runs.id = v_run_id
   for update;
  if not found then
    raise exception 'DEAD_LETTER_NOT_RETRYABLE: run missing' using errcode = 'P3902';
  end if;

  -- Claim the dead-letter under the run lock BEFORE mutating any state, so two
  -- concurrent retries (or a retry racing a dismiss) cannot both reopen the run
  -- and strand it at pending_count > 0. delete returns false when another
  -- transaction already consumed the message; any later raise rolls this back.
  if not coalesce((select pgmq.delete('grading_jobs_dead_letters', p_msg_id)), false) then
    raise exception 'DEAD_LETTER_NOT_FOUND' using errcode = 'P3903';
  end if;

  select * into v_upload
    from public.answer_uploads
   where public.answer_uploads.id = v_upload_id;
  if not found
     or v_upload.is_current is distinct from true
     or v_upload.uploaded_at is null then
    raise exception 'DEAD_LETTER_NOT_RETRYABLE: stale upload' using errcode = 'P3902';
  end if;

  v_answer_id := v_upload.submission_answer_id;

  select * into v_answer
    from public.submission_answers
   where public.submission_answers.id = v_answer_id;
  if not found or v_answer.status <> 'system_failure' then
    raise exception 'DEAD_LETTER_NOT_RETRYABLE: answer not failed' using errcode = 'P3902';
  end if;

  select * into v_submission
    from public.submissions
   where public.submissions.id = v_answer.submission_id;
  if not found or v_submission.assignment_delivery_id <> v_run.assignment_delivery_id then
    raise exception 'DEAD_LETTER_NOT_RETRYABLE: delivery mismatch' using errcode = 'P3902';
  end if;

  if v_run.status not in ('completed', 'processing') then
    raise exception 'DEAD_LETTER_NOT_RETRYABLE: run not reopenable' using errcode = 'P3902';
  end if;

  -- Reopen the run accounting for this one answer.
  update public.batch_processing_runs
     set status = 'processing',
         completed_at = null,
         pending_count = public.batch_processing_runs.pending_count + 1
   where public.batch_processing_runs.id = v_run_id;

  -- Re-lock ONLY this submission (leave every other student released).
  update public.submissions
     set status = 'locked_for_processing',
         locked_at = v_now,
         results_ready_at = null
   where public.submissions.id = v_submission.id
     and public.submissions.status = 'results_ready';

  update public.submission_answers
     set status = 'uploaded',
         awarded_marks = null,
         resolved_at = null
   where public.submission_answers.id = v_answer_id;

  update public.answer_uploads
     set outcome_type = null,
         outcome_message = null
   where public.answer_uploads.id = v_upload_id;

  -- Reset the per-job ledger token so complete_grading_job will count it again.
  update public.worker_jobs
     set status = 'pending',
         dead_lettered_at = null,
         last_error_code = null,
         last_error_message = null,
         claimed_by = null,
         claimed_at = null,
         attempt_count = 0,
         updated_at = v_now
   where public.worker_jobs.batch_processing_run_id = v_run_id
     and public.worker_jobs.answer_upload_id = v_upload_id;
  get diagnostics v_ledger_updated = row_count;
  if v_ledger_updated = 0 then
    raise exception 'DEAD_LETTER_NOT_RETRYABLE: ledger row missing' using errcode = 'P3902';
  end if;

  -- Re-enqueue the grading job (the dead-letter was already claimed above).
  perform pgmq.send(
    'grading_jobs',
    jsonb_build_object(
      'job_type', 'grade_assignment_answer_upload',
      'run_id', v_run_id,
      'submission_answer_id', v_answer_id,
      'answer_upload_id', v_upload_id,
      'correlation_id', null
    )
  );

  insert into public.admin_audit_logs (
    admin_user_id, action_type, target_entity_type, target_entity_id, notes, metadata
  )
  values (
    p_admin_user_id,
    'grading_dead_letter_retry',
    'answer_upload',
    v_upload_id,
    left(coalesce(p_reason, ''), 500),
    jsonb_build_object('msg_id', p_msg_id, 'run_id', v_run_id)
  )
  returning public.admin_audit_logs.id into v_audit_id;

  select bpr.status, bpr.pending_count into v_status, v_pending
    from public.batch_processing_runs as bpr
   where bpr.id = v_run_id;

  retried := true;
  run_id := v_run_id;
  answer_upload_id := v_upload_id;
  submission_answer_id := v_answer_id;
  run_status := v_status;
  pending_count := v_pending;
  audit_log_id := v_audit_id;
  return next;
end;
$$;

revoke all on function public.admin_retry_dead_letter_grading_job(uuid, bigint, text)
  from public, anon, authenticated;
grant execute on function public.admin_retry_dead_letter_grading_job(uuid, bigint, text)
  to service_role;

comment on function public.admin_set_teacher_feature_flag(uuid, uuid, text, boolean) is
  'Block 39: admin upserts a teacher_feature_flags row + audit, atomically.';
comment on function public.admin_create_admin_user(uuid, uuid, text, text) is
  'Block 39: binds an existing auth.users row to an admin role + admin_users profile + audit.';
comment on function public.admin_list_dead_letter_grading_jobs(integer) is
  'Block 39: lists messages on the grading_jobs_dead_letters pgmq queue for the admin dashboard.';
comment on function public.admin_dismiss_dead_letter_grading_job(uuid, bigint, text) is
  'Block 39: removes a dead-letter message + audit (no re-grade).';
comment on function public.admin_retry_dead_letter_grading_job(uuid, bigint, text) is
  'Block 39: reopens the run for one answer, re-enqueues its grading job, removes the dead-letter + audit.';
