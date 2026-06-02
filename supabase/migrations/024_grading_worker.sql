-- 024_grading_worker.sql
-- Block 28: grading dispatch worker + release-when-done.
-- Adds the grading-job context loader, the atomic grade-completion and
-- dead-letter RPCs, a shared run-release helper, the run-completed event
-- enqueue, and the grading dead-letter queue. Also forward-fixes Block 27's
-- zero-upload run so its submissions are released to results_ready instead of
-- being stranded at locked_for_processing (contract R-C3 / R5).

-- ---------------------------------------------------------------------------
-- Queues + enqueue helpers
-- ---------------------------------------------------------------------------

do $$
begin
  perform pgmq.create('grading_jobs_dead_letters');
end;
$$;

create or replace function public.enqueue_grading_job_dead_letter(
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
    from pgmq.send('grading_jobs_dead_letters', coalesce(p_message, '{}'::jsonb));

  return v_message_id;
end;
$$;

revoke all on function public.enqueue_grading_job_dead_letter(jsonb) from public, anon, authenticated;
grant execute on function public.enqueue_grading_job_dead_letter(jsonb) to service_role;

create or replace function public.enqueue_run_completed_event(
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
    from pgmq.send('notification_events', coalesce(p_message, '{}'::jsonb));

  return v_message_id;
end;
$$;

revoke all on function public.enqueue_run_completed_event(jsonb) from public, anon, authenticated;
grant execute on function public.enqueue_run_completed_event(jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- Shared run-release helper
--   Order is load-bearing: submissions must reach results_ready BEFORE any
--   grade_results.results_released_at is set, otherwise the release invariant
--   trigger from 004_submissions.sql rejects the update (contract R-C5).
-- ---------------------------------------------------------------------------

create or replace function private.release_processing_run(
  p_assignment_delivery_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
begin
  update public.submissions
     set status = 'results_ready',
         results_ready_at = v_now
   where public.submissions.assignment_delivery_id = p_assignment_delivery_id
     and public.submissions.status = 'locked_for_processing';

  update public.grade_results
     set results_released_at = v_now
   where public.grade_results.results_released_at is null
     and public.grade_results.answer_upload_id in (
       select au.id
         from public.answer_uploads as au
         join public.submission_answers as sa
           on sa.id = au.submission_answer_id
         join public.submissions as s
           on s.id = sa.submission_id
        where s.assignment_delivery_id = p_assignment_delivery_id
     );

  update public.batch_processing_runs
     set status = 'completed',
         completed_at = coalesce(public.batch_processing_runs.completed_at, v_now)
   where public.batch_processing_runs.assignment_delivery_id = p_assignment_delivery_id
     and public.batch_processing_runs.status = 'processing';

  update public.assignment_deliveries
     set status = 'completed'
   where public.assignment_deliveries.id = p_assignment_delivery_id
     and public.assignment_deliveries.status <> 'completed';
end;
$$;

revoke all on function private.release_processing_run(uuid) from public, anon, authenticated;
grant execute on function private.release_processing_run(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Grading context loader
--   Mark scheme text + storage paths never leave the database except as the
--   in-memory GradingContext the worker builds; they are not queue payloads.
-- ---------------------------------------------------------------------------

create or replace function public.load_grading_job_context(
  p_run_id uuid,
  p_answer_upload_id uuid,
  p_submission_answer_id uuid
)
returns table (
  actionable boolean,
  question_number text,
  question_text text,
  question_max_marks integer,
  mark_scheme_text text,
  slot_max_marks integer,
  teacher_id uuid,
  student_id uuid,
  batch_id uuid,
  image_paths jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run public.batch_processing_runs%rowtype;
  v_upload public.answer_uploads%rowtype;
  v_answer public.submission_answers%rowtype;
  v_submission public.submissions%rowtype;
  v_question_number text;
  v_question_text text;
  v_question_max integer;
  v_mark_scheme text;
  v_images jsonb;
  v_aq_question_text text;
  v_questions jsonb;
  v_q_elem jsonb;
begin
  select * into v_run
    from public.batch_processing_runs
   where public.batch_processing_runs.id = p_run_id;

  if not found or v_run.status <> 'processing' then
    actionable := false; return next; return;
  end if;

  select * into v_upload
    from public.answer_uploads
   where public.answer_uploads.id = p_answer_upload_id;

  if not found
     or v_upload.submission_answer_id <> p_submission_answer_id
     or v_upload.is_current is distinct from true
     or v_upload.uploaded_at is null then
    actionable := false; return next; return;
  end if;

  select * into v_answer
    from public.submission_answers
   where public.submission_answers.id = v_upload.submission_answer_id;

  if not found or v_answer.status not in ('uploaded') then
    -- already graded / reset → stale, drop.
    actionable := false; return next; return;
  end if;

  select * into v_submission
    from public.submissions
   where public.submissions.id = v_answer.submission_id;

  if not found or v_submission.assignment_delivery_id <> v_run.assignment_delivery_id then
    actionable := false; return next; return;
  end if;

  select aq.question_number, aq.question_text
    into v_question_number, v_aq_question_text
    from public.assignment_questions as aq
   where aq.id = v_answer.assignment_question_id;

  -- Student-safe question text + marks from the delivery snapshot. The snapshot
  -- exists in two shapes: the Block 22 object form ({schema_version, questions,
  -- total_max_marks}) and a bare-array fixture form. Normalize both, then match
  -- by question_number.
  select case
           when jsonb_typeof(d.questions_snapshot) = 'object'
             then d.questions_snapshot->'questions'
           else d.questions_snapshot
         end
    into v_questions
    from public.assignment_deliveries as d
   where d.id = v_run.assignment_delivery_id;

  select q.value
    into v_q_elem
    from jsonb_array_elements(coalesce(v_questions, '[]'::jsonb)) as q(value)
   where q.value->>'question_number' = v_question_number
   limit 1;

  if v_q_elem is null then
    raise exception 'SNAPSHOT_QUESTION_NOT_FOUND' using errcode = 'P2804';
  end if;

  -- question_text comes from the frozen snapshot when present, else the
  -- assignment question; an empty string is acceptable (the grader tolerates it).
  v_question_text := coalesce(nullif(v_q_elem->>'question_text', ''), v_aq_question_text, '');
  v_question_max := coalesce((v_q_elem->>'max_marks')::integer, v_answer.max_marks);

  -- Worker/teacher-only mark scheme from the grading snapshot.
  select ms.value->>'mark_scheme_text'
    into v_mark_scheme
    from public.delivery_grading_snapshot as dgs
    cross join lateral jsonb_array_elements(dgs.per_question) as ms(value)
   where dgs.assignment_delivery_id = v_run.assignment_delivery_id
     and ms.value->>'question_number' = v_question_number
   limit 1;

  if v_mark_scheme is null then
    raise exception 'SNAPSHOT_QUESTION_NOT_FOUND' using errcode = 'P2804';
  end if;

  select coalesce(
           jsonb_agg(
             jsonb_build_object('page_order', img.page_order, 'storage_path', img.storage_path)
             order by img.page_order
           ),
           '[]'::jsonb
         )
    into v_images
    from public.answer_upload_images as img
   where img.answer_upload_id = p_answer_upload_id;

  actionable := true;
  question_number := v_question_number;
  question_text := v_question_text;
  question_max_marks := v_question_max;
  mark_scheme_text := v_mark_scheme;
  slot_max_marks := v_answer.max_marks;
  teacher_id := v_upload.teacher_id;
  student_id := v_upload.student_id;
  batch_id := v_upload.batch_id;
  image_paths := v_images;
  return next;
end;
$$;

revoke all on function public.load_grading_job_context(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.load_grading_job_context(uuid, uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Atomic grade completion + last-job release
--   The worker_jobs ledger row is the per-job accounting token: the
--   pending_count decrement is gated on flipping that row terminal inside the
--   same transaction, so job redelivery never double-counts or strands a run
--   (contract R-C1).
-- ---------------------------------------------------------------------------

create or replace function public.complete_grading_job(
  p_run_id uuid,
  p_answer_upload_id uuid,
  p_submission_answer_id uuid,
  p_outcome_type text,
  p_marks_awarded integer,
  p_student_feedback text,
  p_teacher_feedback text,
  p_tags jsonb,
  p_subpart_breakdown jsonb,
  p_raw_model_output jsonb,
  p_confidence_score numeric,
  p_prompt_version text,
  p_model_id text,
  p_correlation_id text default null
)
returns table (
  outcome text,
  run_status text,
  pending_count integer,
  run_completed boolean,
  assignment_delivery_id uuid,
  teacher_id uuid,
  completed_at timestamptz,
  grade_results_written integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run public.batch_processing_runs%rowtype;
  v_job public.worker_jobs%rowtype;
  v_upload public.answer_uploads%rowtype;
  v_answer public.submission_answers%rowtype;
  v_slot_max integer;
  v_awarded integer;
  v_now timestamptz := now();
  v_new_pending integer;
  v_written integer := 0;
  v_answer_status text;
  v_upload_outcome text;
  v_run_completed boolean := false;
begin
  if p_outcome_type not in ('graded', 'blank', 'input_unreadable', 'system_failure') then
    raise exception 'INVALID_GRADE_OUTCOME' using errcode = 'P2802';
  end if;

  select * into v_run
    from public.batch_processing_runs
   where public.batch_processing_runs.id = p_run_id
   for update;

  if not found then
    raise exception 'GRADING_RUN_NOT_FOUND' using errcode = 'P2801';
  end if;

  assignment_delivery_id := v_run.assignment_delivery_id;
  teacher_id := v_run.teacher_id;
  completed_at := v_run.completed_at;

  -- A run that already left 'processing' cannot accept more jobs.
  if v_run.status <> 'processing' then
    outcome := 'already_completed';
    run_status := v_run.status;
    pending_count := v_run.pending_count;
    run_completed := false;
    grade_results_written := 0;
    return next;
    return;
  end if;

  select * into v_job
    from public.worker_jobs
   where public.worker_jobs.batch_processing_run_id = p_run_id
     and public.worker_jobs.answer_upload_id = p_answer_upload_id
   for update;

  if not found then
    raise exception 'WORKER_JOB_NOT_FOUND' using errcode = 'P2803';
  end if;

  -- Already counted by a prior delivery → idempotent no-op, no second decrement.
  if v_job.status in ('succeeded', 'dead_letter', 'cancelled') then
    outcome := 'already_completed';
    run_status := v_run.status;
    pending_count := v_run.pending_count;
    run_completed := false;
    grade_results_written := 0;
    return next;
    return;
  end if;

  select * into v_upload
    from public.answer_uploads
   where public.answer_uploads.id = p_answer_upload_id;

  if not found then
    raise exception 'WORKER_JOB_NOT_FOUND' using errcode = 'P2803';
  end if;

  select * into v_answer
    from public.submission_answers
   where public.submission_answers.id = v_upload.submission_answer_id;

  v_slot_max := v_answer.max_marks;
  v_awarded := greatest(0, least(coalesce(p_marks_awarded, 0), v_slot_max));

  if p_outcome_type = 'system_failure' then
    v_answer_status := 'system_failure';
    v_upload_outcome := 'system_failure';
  elsif p_outcome_type = 'input_unreadable' then
    v_answer_status := 'input_unreadable';
    v_upload_outcome := 'input_unreadable';
  elsif p_outcome_type = 'blank' then
    v_answer_status := 'blank';
    v_upload_outcome := null; -- answer_uploads.outcome_type CHECK forbids 'blank'
  else
    v_answer_status := 'graded';
    v_upload_outcome := 'graded';
  end if;

  -- Persist a student/teacher-visible grade only for outcomes that carry a
  -- meaningful mark; system_failure records the failure on the answer only.
  if p_outcome_type in ('graded', 'blank', 'input_unreadable') then
    insert into public.grade_results (
      answer_upload_id, teacher_id, batch_id, student_id,
      awarded_marks, max_marks, student_feedback, teacher_feedback,
      tags, subpart_breakdown, graded_at
    )
    values (
      p_answer_upload_id, v_upload.teacher_id, v_upload.batch_id, v_upload.student_id,
      v_awarded, v_slot_max,
      left(coalesce(p_student_feedback, ''), 8000),
      left(coalesce(p_teacher_feedback, ''), 8000),
      coalesce(p_tags, '[]'::jsonb), coalesce(p_subpart_breakdown, '[]'::jsonb), v_now
    )
    on conflict (answer_upload_id) do nothing;

    insert into public.grade_results_internal (
      grade_result_id, raw_model_output, confidence_score, prompt_version, model_id
    )
    select gr.id,
           coalesce(p_raw_model_output, '{}'::jsonb),
           p_confidence_score,
           coalesce(p_prompt_version, 'unknown'),
           coalesce(p_model_id, 'unknown')
      from public.grade_results as gr
     where gr.answer_upload_id = p_answer_upload_id
    on conflict (grade_result_id) do nothing;

    v_written := 1;
  end if;

  update public.submission_answers
     set status = v_answer_status,
         awarded_marks = case when p_outcome_type = 'system_failure' then null else v_awarded end,
         resolved_at = v_now
   where public.submission_answers.id = v_upload.submission_answer_id;

  update public.answer_uploads
     set outcome_type = v_upload_outcome,
         outcome_message = case
           when p_outcome_type in ('input_unreadable', 'system_failure')
             then left(coalesce(p_teacher_feedback, ''), 500)
           else null
         end
   where public.answer_uploads.id = p_answer_upload_id;

  -- Flip the accounting token terminal in the same transaction as the decrement.
  update public.worker_jobs
     set status = 'succeeded',
         updated_at = v_now
   where public.worker_jobs.id = v_job.id;

  update public.batch_processing_runs
     set pending_count = public.batch_processing_runs.pending_count - 1
   where public.batch_processing_runs.id = p_run_id
     and public.batch_processing_runs.pending_count > 0
   returning public.batch_processing_runs.pending_count into v_new_pending;

  v_new_pending := coalesce(v_new_pending, 0);

  if v_new_pending = 0 then
    perform private.release_processing_run(v_run.assignment_delivery_id);
    v_run_completed := true;
  end if;

  select s.status, s.completed_at
    into run_status, completed_at
    from public.batch_processing_runs as s
   where s.id = p_run_id;

  outcome := case when v_written = 1 then 'graded_written' else 'failure_recorded' end;
  pending_count := v_new_pending;
  run_completed := v_run_completed;
  grade_results_written := v_written;
  return next;
end;
$$;

revoke all on function public.complete_grading_job(uuid, uuid, uuid, text, integer, text, text, jsonb, jsonb, jsonb, numeric, text, text, text) from public, anon, authenticated;
grant execute on function public.complete_grading_job(uuid, uuid, uuid, text, integer, text, text, jsonb, jsonb, jsonb, numeric, text, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- Terminal dead-letter: record the answer as a system failure, advance the
-- run, and release if this was the last outstanding job. Shares the same
-- ledger-gated decrement as complete_grading_job so a poisoned job can never
-- strand a run (contract R-C4 / R-M5).
-- ---------------------------------------------------------------------------

create or replace function public.dead_letter_grading_job(
  p_run_id uuid,
  p_answer_upload_id uuid,
  p_submission_answer_id uuid,
  p_reason text default null,
  p_correlation_id text default null
)
returns table (
  outcome text,
  run_status text,
  pending_count integer,
  run_completed boolean,
  assignment_delivery_id uuid,
  teacher_id uuid,
  completed_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run public.batch_processing_runs%rowtype;
  v_job public.worker_jobs%rowtype;
  v_upload public.answer_uploads%rowtype;
  v_now timestamptz := now();
  v_new_pending integer;
  v_run_completed boolean := false;
begin
  select * into v_run
    from public.batch_processing_runs
   where public.batch_processing_runs.id = p_run_id
   for update;

  if not found then
    raise exception 'GRADING_RUN_NOT_FOUND' using errcode = 'P2801';
  end if;

  assignment_delivery_id := v_run.assignment_delivery_id;
  teacher_id := v_run.teacher_id;
  completed_at := v_run.completed_at;

  if v_run.status <> 'processing' then
    outcome := 'already_completed';
    run_status := v_run.status;
    pending_count := v_run.pending_count;
    run_completed := false;
    return next;
    return;
  end if;

  select * into v_job
    from public.worker_jobs
   where public.worker_jobs.batch_processing_run_id = p_run_id
     and public.worker_jobs.answer_upload_id = p_answer_upload_id
   for update;

  if not found then
    raise exception 'WORKER_JOB_NOT_FOUND' using errcode = 'P2803';
  end if;

  if v_job.status in ('succeeded', 'dead_letter', 'cancelled') then
    outcome := 'already_completed';
    run_status := v_run.status;
    pending_count := v_run.pending_count;
    run_completed := false;
    return next;
    return;
  end if;

  select * into v_upload
    from public.answer_uploads
   where public.answer_uploads.id = p_answer_upload_id;

  if found then
    update public.submission_answers
       set status = 'system_failure',
           awarded_marks = null,
           resolved_at = v_now
     where public.submission_answers.id = v_upload.submission_answer_id;

    update public.answer_uploads
       set outcome_type = 'system_failure',
           outcome_message = left(coalesce(p_reason, 'grading dead-lettered'), 500)
     where public.answer_uploads.id = p_answer_upload_id;
  end if;

  update public.worker_jobs
     set status = 'dead_letter',
         dead_lettered_at = v_now,
         last_error_code = 'GRADING_DEAD_LETTER',
         last_error_message = left(coalesce(p_reason, ''), 500),
         updated_at = v_now
   where public.worker_jobs.id = v_job.id;

  update public.batch_processing_runs
     set pending_count = public.batch_processing_runs.pending_count - 1
   where public.batch_processing_runs.id = p_run_id
     and public.batch_processing_runs.pending_count > 0
   returning public.batch_processing_runs.pending_count into v_new_pending;

  v_new_pending := coalesce(v_new_pending, 0);

  if v_new_pending = 0 then
    perform private.release_processing_run(v_run.assignment_delivery_id);
    v_run_completed := true;
  end if;

  select s.status, s.completed_at
    into run_status, completed_at
    from public.batch_processing_runs as s
   where s.id = p_run_id;

  outcome := 'dead_lettered';
  pending_count := v_new_pending;
  run_completed := v_run_completed;
  return next;
end;
$$;

revoke all on function public.dead_letter_grading_job(uuid, uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.dead_letter_grading_job(uuid, uuid, uuid, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- Forward-fix Block 27: zero-upload runs must release their submissions to
-- results_ready and emit a RunCompletedEvent instead of stranding them at
-- locked_for_processing (contract R-C3 / R5). Everything else is identical to
-- 023_processing_worker.sql.
-- ---------------------------------------------------------------------------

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

  -- Block 28 forward-fix: a zero-upload run has no grading jobs, so release it
  -- here (submissions -> results_ready, run/delivery -> completed) and emit the
  -- run-completed event, instead of leaving submissions stranded.
  if v_run_status = 'completed' then
    perform private.release_processing_run(p_assignment_delivery_id);
    perform public.enqueue_run_completed_event(
      jsonb_build_object(
        'run_id', v_run_id,
        'delivery_id', p_assignment_delivery_id,
        'teacher_id', v_delivery.teacher_id,
        'completed_at', v_now
      )
    );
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

comment on function public.load_grading_job_context(uuid, uuid, uuid) is
  'Block 28: returns the student-safe question + worker-only mark scheme + answer image paths for one grading job; actionable=false when the job is stale.';
comment on function public.complete_grading_job(uuid, uuid, uuid, text, integer, text, text, jsonb, jsonb, jsonb, numeric, text, text, text) is
  'Block 28: atomically persists one grade (or records a failure), decrements pending_count via the worker_jobs ledger token, and releases the run when it was the last job.';
comment on function public.dead_letter_grading_job(uuid, uuid, uuid, text, text) is
  'Block 28: terminal dead-letter for a poisoned grading job; records system_failure, advances pending_count, releases the run if last.';
comment on function public.enqueue_run_completed_event(jsonb) is
  'Block 28: enqueues a RunCompletedEvent to the notification_events pgmq queue (consumed by Block 30 diagnosis + Block 38 notifications).';
comment on function private.release_processing_run(uuid) is
  'Block 28: shared release path; submissions -> results_ready before grade_results.results_released_at to satisfy the 004 release invariant.';
