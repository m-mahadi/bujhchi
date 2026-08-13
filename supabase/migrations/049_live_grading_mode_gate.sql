-- 049_live_grading_mode_gate.sql
-- Gradescope P0.2: manual and assist assignments never enter the auto-grade
-- queue. Existing assignments default to assignments.grading_mode = 'ai'.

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
  v_assignment public.assignments%rowtype;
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
  if exists (select 1 from public.answer_uploads prior where prior.submission_answer_id = v_answer.id and prior.outcome_type = 'graded') then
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

  select * into v_assignment
    from public.assignments
   where public.assignments.id = v_delivery.assignment_id;

  if not found then
    enqueued := false; reason := 'assignment_not_found'; return next; return;
  end if;

  if v_assignment.grading_mode <> 'ai' then
    -- ponytail: ai_assist gets no job until P1 adds a separate confirmable suggestion worker.
    enqueued := false; reason := v_assignment.grading_mode || '_mode'; return next; return;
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

comment on function public.enqueue_live_grading_job(uuid) is
  'Live assignment grading: enqueues only grading_mode=ai uploads. manual and ai_assist stay out of the auto-grade queue.';
