-- 035_live_grading_no_regrade.sql
-- One paid grade per assignment question (Monir, 2026-06-10): re-grading a
-- question that already produced a successful 'graded' outcome would bill the
-- teacher again on every student re-scan, so it is blocked server-side. Failure
-- outcomes (blank / input_unreadable / system_failure) never charged, so those
-- scans stay freely retryable. History is read from answer_uploads: any upload
-- of the submission_answer with outcome_type = 'graded' means the question has
-- had its one successful grade.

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

  -- One successful grade per question: a prior 'graded' upload makes any
  -- further live grading (and its credit charge) ineligible.
  if exists (
    select 1
      from public.answer_uploads prior
     where prior.submission_answer_id = v_answer.id
       and prior.outcome_type = 'graded'
  ) then
    enqueued := false; reason := 'already_graded'; return next; return;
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

  perform private.lock_assignment_delivery(v_delivery_id);

  if exists (
    select 1 from public.batch_processing_runs r
     where r.assignment_delivery_id = v_delivery_id
  ) then
    outcome := 'superseded_by_run'; grade_results_written := 0; return next; return;
  end if;

  if v_upload.is_current is distinct from true
     or v_upload.uploaded_at is null
     or v_answer.status <> 'uploaded' then
    outcome := 'stale'; grade_results_written := 0; return next; return;
  end if;

  -- One successful grade per question (035): never bill or overwrite after a
  -- prior 'graded' upload, even if a stray job slipped through the enqueue.
  if exists (
    select 1
      from public.answer_uploads prior
     where prior.submission_answer_id = v_answer.id
       and prior.id <> p_answer_upload_id
       and prior.outcome_type = 'graded'
  ) then
    outcome := 'already_graded'; grade_results_written := 0; return next; return;
  end if;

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
    v_upload_outcome := null;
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

comment on function public.enqueue_live_grading_job(uuid) is
  'Live assignment grading: enqueues one finalized answer upload for immediate grading. 035: a question with a prior successful grade is never live-graded again (one credit max per question).';
comment on function public.complete_live_grading(uuid, text, integer, text, text, jsonb, jsonb, jsonb, numeric, text, text, boolean) is
  'Live assignment grading: atomic persist under the per-delivery advisory lock; 1 credit per graded outcome; 035: refuses to grade a question that already has a graded upload.';
