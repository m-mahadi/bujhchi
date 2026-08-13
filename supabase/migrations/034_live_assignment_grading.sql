-- 034_live_assignment_grading.sql
-- Live per-question grading for teacher assignments.
--
-- Students now get self-practice-style instant feedback on assignment answers:
-- each finalized upload is graded immediately by a runless live path. Deadline
-- rules are untouched — the Block 27/28 batch run still starts when the
-- delivery closes, but it only collects answers still in 'uploaded' status, so
-- live-graded answers are skipped and a fully live-graded delivery completes
-- (and releases + notifies) instantly through the existing zero-job path.
--
-- Race safety: complete_live_grading takes the same per-delivery advisory lock
-- as start_batch_processing_run and refuses to write once ANY run row exists
-- for the delivery. This guarantees an answer is graded by exactly one path:
-- either live completion lands first (the run's collection then skips the
-- answer because its status left 'uploaded'), or the run exists first (the
-- live completion no-ops and the run's own job grades the answer).
--
-- Credits (Monir, 2026-06-10): 1 credit is spent per successful live grade,
-- including re-scans of an already-marked question. Failure outcomes (blank /
-- input_unreadable / system_failure) are free. If the teacher has no active
-- plan or no credits, the live grade is aborted without persisting anything —
-- the answer stays 'uploaded' and the deadline run applies the existing
-- hold-for-credits behavior.

-- ---------------------------------------------------------------------------
-- Queue
-- ---------------------------------------------------------------------------

do $$
begin
  perform pgmq.create('live_grading_jobs');
end;
$$;

-- ---------------------------------------------------------------------------
-- Credit spend with an explicit reason (live grades have no run id).
-- Same lot-ordering and plan-gating semantics as public.spend_credits (026).
-- ---------------------------------------------------------------------------

create or replace function private.spend_credits_with_reason(
  p_teacher_id uuid,
  p_amount integer,
  p_reason text
)
returns table (
  success boolean,
  remaining_total integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total integer := 0;
  v_remaining integer;
  v_lot record;
  v_take integer;
begin
  if p_amount < 0 then
    raise exception 'spend amount must be non-negative' using errcode = 'P3403';
  end if;

  perform 1
     from public.teacher_plan_periods
    where teacher_id = p_teacher_id
      and status = 'active'
      and started_at <= now()
      and expires_at > now()
    for update;

  if not found then
    select coalesce(sum(cl.remaining_amount), 0)
      into v_total
      from public.credit_lots cl
     where cl.teacher_id = p_teacher_id
       and cl.status = 'active'
       and cl.expires_at > now();

    success := false;
    remaining_total := v_total;
    return next;
    return;
  end if;

  perform cl.id
     from public.credit_lots cl
    where cl.teacher_id = p_teacher_id
      and cl.status = 'active'
      and cl.expires_at > now()
    for update;

  select coalesce(sum(cl.remaining_amount), 0)
    into v_total
    from public.credit_lots cl
   where cl.teacher_id = p_teacher_id
     and cl.status = 'active'
     and cl.expires_at > now();

  if v_total < p_amount then
    success := false;
    remaining_total := v_total;
    return next;
    return;
  end if;

  if p_amount = 0 then
    success := true;
    remaining_total := v_total;
    return next;
    return;
  end if;

  v_remaining := p_amount;

  for v_lot in
    select cl.id, cl.remaining_amount
      from public.credit_lots cl
     where cl.teacher_id = p_teacher_id
       and cl.status = 'active'
       and cl.expires_at > now()
     order by
       case when cl.origin = 'included' then 0 else 1 end,
       cl.expires_at asc,
       cl.created_at asc,
       cl.id asc
     for update
  loop
    exit when v_remaining <= 0;

    v_take := least(v_lot.remaining_amount, v_remaining);

    if v_take <= 0 then
      continue;
    end if;

    update public.credit_lots
       set remaining_amount = remaining_amount - v_take,
           status = case
             when remaining_amount - v_take = 0 then 'exhausted'
             else status
           end,
           updated_at = now()
     where id = v_lot.id;

    insert into public.credit_transactions (
      teacher_id,
      credit_lot_id,
      batch_processing_run_id,
      delta_amount,
      transaction_type,
      reason
    )
    values (
      p_teacher_id,
      v_lot.id,
      null,
      -v_take,
      'spend',
      coalesce(p_reason, 'spend:live')
    );

    v_remaining := v_remaining - v_take;
  end loop;

  success := true;
  remaining_total := v_total - p_amount;
  return next;
end;
$$;

revoke all on function private.spend_credits_with_reason(uuid, integer, text)
  from public, anon, authenticated;
grant execute on function private.spend_credits_with_reason(uuid, integer, text)
  to service_role;

-- ---------------------------------------------------------------------------
-- Enqueue: called by the answer-upload finalize API (service role) right after
-- a successful finalize. Validates eligibility cheaply; the worker re-validates
-- everything inside the completion transaction.
-- ---------------------------------------------------------------------------

create or replace function public.enqueue_live_grading_job(
  p_answer_upload_id uuid
)
returns table (
  enqueued boolean,
  reason text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_upload public.answer_uploads%rowtype;
  v_answer public.submission_answers%rowtype;
  v_submission public.submissions%rowtype;
  v_delivery public.assignment_deliveries%rowtype;
begin
  select * into v_upload
    from public.answer_uploads
   where public.answer_uploads.id = p_answer_upload_id;

  if not found or v_upload.is_current is distinct from true or v_upload.uploaded_at is null then
    enqueued := false; reason := 'upload_not_ready'; return next; return;
  end if;

  select * into v_answer
    from public.submission_answers
   where public.submission_answers.id = v_upload.submission_answer_id;

  if not found or v_answer.status <> 'uploaded' then
    enqueued := false; reason := 'answer_not_uploaded'; return next; return;
  end if;

  select * into v_submission
    from public.submissions
   where public.submissions.id = v_answer.submission_id;

  if not found then
    enqueued := false; reason := 'submission_not_found'; return next; return;
  end if;

  select * into v_delivery
    from public.assignment_deliveries
   where public.assignment_deliveries.id = v_submission.assignment_delivery_id;

  -- Only while the delivery is still collecting work; after close the batch
  -- run owns grading.
  if not found or v_delivery.status not in ('published') then
    enqueued := false; reason := 'delivery_not_open'; return next; return;
  end if;

  if exists (
    select 1 from public.batch_processing_runs r
     where r.assignment_delivery_id = v_delivery.id
  ) then
    enqueued := false; reason := 'run_exists'; return next; return;
  end if;

  perform pgmq.send(
    'live_grading_jobs',
    jsonb_build_object(
      'job_type', 'live_grade_assignment_answer',
      'answer_upload_id', p_answer_upload_id,
      'submission_answer_id', v_answer.id
    )
  );

  enqueued := true; reason := 'ok'; return next;
end;
$$;

revoke all on function public.enqueue_live_grading_job(uuid) from public, anon, authenticated;
grant execute on function public.enqueue_live_grading_job(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Context loader (runless twin of load_grading_job_context). Mark scheme text
-- and storage paths never leave the database except as the worker's in-memory
-- GradingContext.
-- ---------------------------------------------------------------------------

create or replace function public.load_live_grading_context(
  p_answer_upload_id uuid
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
  assignment_delivery_id uuid,
  image_paths jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_upload public.answer_uploads%rowtype;
  v_answer public.submission_answers%rowtype;
  v_submission public.submissions%rowtype;
  v_delivery public.assignment_deliveries%rowtype;
  v_question_number text;
  v_aq_question_text text;
  v_questions jsonb;
  v_q_elem jsonb;
  v_question_text text;
  v_question_max integer;
  v_mark_scheme text;
  v_images jsonb;
begin
  select * into v_upload
    from public.answer_uploads
   where public.answer_uploads.id = p_answer_upload_id;

  if not found
     or v_upload.is_current is distinct from true
     or v_upload.uploaded_at is null then
    actionable := false; return next; return;
  end if;

  select * into v_answer
    from public.submission_answers
   where public.submission_answers.id = v_upload.submission_answer_id;

  if not found or v_answer.status not in ('uploaded') then
    actionable := false; return next; return;
  end if;

  select * into v_submission
    from public.submissions
   where public.submissions.id = v_answer.submission_id;

  if not found then
    actionable := false; return next; return;
  end if;

  select * into v_delivery
    from public.assignment_deliveries
   where public.assignment_deliveries.id = v_submission.assignment_delivery_id;

  if not found or v_delivery.status <> 'published' then
    actionable := false; return next; return;
  end if;

  -- A run exists → the batch path owns this delivery's grading now.
  if exists (
    select 1 from public.batch_processing_runs r
     where r.assignment_delivery_id = v_delivery.id
  ) then
    actionable := false; return next; return;
  end if;

  select aq.question_number, aq.question_text
    into v_question_number, v_aq_question_text
    from public.assignment_questions as aq
   where aq.id = v_answer.assignment_question_id;

  select case
           when jsonb_typeof(v_delivery.questions_snapshot) = 'object'
             then v_delivery.questions_snapshot->'questions'
           else v_delivery.questions_snapshot
         end
    into v_questions;

  select q.value
    into v_q_elem
    from jsonb_array_elements(coalesce(v_questions, '[]'::jsonb)) as q(value)
   where q.value->>'question_number' = v_question_number
   limit 1;

  if v_q_elem is null then
    raise exception 'SNAPSHOT_QUESTION_NOT_FOUND' using errcode = 'P3701';
  end if;

  v_question_text := coalesce(nullif(v_q_elem->>'question_text', ''), v_aq_question_text, '');
  v_question_max := coalesce((v_q_elem->>'max_marks')::integer, v_answer.max_marks);

  select ms.value->>'mark_scheme_text'
    into v_mark_scheme
    from public.delivery_grading_snapshot as dgs
    cross join lateral jsonb_array_elements(dgs.per_question) as ms(value)
   where dgs.assignment_delivery_id = v_delivery.id
     and ms.value->>'question_number' = v_question_number
   limit 1;

  if v_mark_scheme is null then
    raise exception 'SNAPSHOT_QUESTION_NOT_FOUND' using errcode = 'P3701';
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
  assignment_delivery_id := v_delivery.id;
  image_paths := v_images;
  return next;
end;
$$;

revoke all on function public.load_live_grading_context(uuid) from public, anon, authenticated;
grant execute on function public.load_live_grading_context(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Atomic live completion. Serializes against start_batch_processing_run on the
-- per-delivery advisory lock; persists grade + flips the answer terminal so the
-- later batch run skips it. Spends 1 credit per 'graded' outcome.
-- ---------------------------------------------------------------------------

create or replace function public.complete_live_grading(
  p_answer_upload_id uuid,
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
  p_charge_credit boolean default true
)
returns table (
  outcome text,
  grade_results_written integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_upload public.answer_uploads%rowtype;
  v_answer public.submission_answers%rowtype;
  v_submission public.submissions%rowtype;
  v_delivery_id uuid;
  v_slot_max integer;
  v_awarded integer;
  v_now timestamptz := now();
  v_answer_status text;
  v_upload_outcome text;
  v_written integer := 0;
  v_spend record;
begin
  if p_outcome_type not in ('graded', 'blank', 'input_unreadable', 'system_failure') then
    raise exception 'INVALID_GRADE_OUTCOME' using errcode = 'P3702';
  end if;

  select * into v_upload
    from public.answer_uploads
   where public.answer_uploads.id = p_answer_upload_id
   for update;

  if not found then
    raise exception 'LIVE_UPLOAD_NOT_FOUND' using errcode = 'P3703';
  end if;

  select * into v_answer
    from public.submission_answers
   where public.submission_answers.id = v_upload.submission_answer_id
   for update;

  select * into v_submission
    from public.submissions
   where public.submissions.id = v_answer.submission_id;

  v_delivery_id := v_submission.assignment_delivery_id;

  -- Same advisory lock as start_batch_processing_run: exactly one of the two
  -- paths can be inside this critical section per delivery.
  perform private.lock_assignment_delivery(v_delivery_id);

  if exists (
    select 1 from public.batch_processing_runs r
     where r.assignment_delivery_id = v_delivery_id
  ) then
    outcome := 'superseded_by_run'; grade_results_written := 0; return next; return;
  end if;

  -- Stale job (re-scan replaced the upload, or already settled) → no-op.
  if v_upload.is_current is distinct from true
     or v_upload.uploaded_at is null
     or v_answer.status <> 'uploaded' then
    outcome := 'stale'; grade_results_written := 0; return next; return;
  end if;

  -- 1 credit per successful live grade; failure outcomes are free. No plan or
  -- no credits → abort untouched so the deadline run applies the normal
  -- hold-for-credits behavior.
  if p_outcome_type = 'graded' and p_charge_credit then
    select * into v_spend
      from private.spend_credits_with_reason(
        v_upload.teacher_id,
        1,
        'spend:live:' || p_answer_upload_id::text
      );
    if v_spend.success is distinct from true then
      outcome := 'insufficient_credits'; grade_results_written := 0; return next; return;
    end if;
  end if;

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

  outcome := case when v_written = 1 then 'graded_written' else 'failure_recorded' end;
  grade_results_written := v_written;
  return next;
end;
$$;

revoke all on function public.complete_live_grading(uuid, text, integer, text, text, jsonb, jsonb, jsonb, numeric, text, text, boolean) from public, anon, authenticated;
grant execute on function public.complete_live_grading(uuid, text, integer, text, text, jsonb, jsonb, jsonb, numeric, text, text, boolean) to service_role;

comment on function public.enqueue_live_grading_job(uuid) is
  'Live assignment grading: enqueues one finalized answer upload for immediate (pre-deadline) grading. Best-effort — the deadline batch run remains the safety net.';
comment on function public.load_live_grading_context(uuid) is
  'Live assignment grading: runless twin of load_grading_job_context; actionable=false once a batch run exists or the upload/answer/delivery moved on.';
comment on function public.complete_live_grading(uuid, text, integer, text, text, jsonb, jsonb, jsonb, numeric, text, text, boolean) is
  'Live assignment grading: atomically persists one live grade under the per-delivery advisory lock; spends 1 credit per graded outcome; no-ops once a batch run exists.';
comment on function private.spend_credits_with_reason(uuid, integer, text) is
  'spend_credits twin with a caller-supplied ledger reason (live grades have no run id).';
