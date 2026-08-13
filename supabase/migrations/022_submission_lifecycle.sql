-- 022_submission_lifecycle.sql
-- Block 26: student submit/reopen, deadline auto-close (pg_cron), and the
-- finalize deadline-grace window. Extends the Block 25 finalize RPC.

-- Audit flag for an upload that landed in the 60s grace window after auto-close.
alter table public.answer_uploads
  add column if not exists late_arrival boolean not null default false;

comment on column public.answer_uploads.late_arrival is
  'Block 26: true when finalize landed within the 60s grace window after the delivery auto-closed.';

-- ── Student submit ─────────────────────────────────────────────────────────
-- Block 26 tightens the generic editability helper so upload replacement cannot
-- mint new signed upload URLs after the delivery window closes. The finalize RPC
-- below uses its own window check so the 60s grace path can still work.
create or replace function private.student_can_mutate_submission_answer(p_submission_answer_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.submission_answers
    join public.submissions
      on public.submissions.id = public.submission_answers.submission_id
    join public.assignment_deliveries
      on public.assignment_deliveries.id = public.submissions.assignment_delivery_id
    where public.submission_answers.id = p_submission_answer_id
      and public.submission_answers.student_id = (select private.current_student_id())
      and public.submissions.student_id = (select private.current_student_id())
      and public.submissions.locked_at is null
      and public.submissions.status in ('not_started', 'in_progress', 'submitted')
      and public.assignment_deliveries.status = 'published'
      and public.assignment_deliveries.deadline > now()
  )
$$;

-- Replaces Block 25 initiate with the same behavior plus deadline gating and
-- the shared delivery lock, so replacement upload cannot race auto-close.
create or replace function public.student_initiate_answer_upload(
  p_submission_answer_id uuid,
  p_page_count integer
)
returns table (
  answer_upload_id uuid,
  answer_upload_image_id uuid,
  page_order integer,
  storage_path text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_id uuid;
  v_answer public.submission_answers%rowtype;
  v_submission public.submissions%rowtype;
  v_delivery public.assignment_deliveries%rowtype;
  v_upload_id uuid;
  v_image_id uuid;
  v_path text;
  i integer;
begin
  v_student_id := private.current_student_id();
  if v_student_id is null then
    raise exception 'student is not authorized' using errcode = '42501';
  end if;

  if p_page_count is null or p_page_count < 1 or p_page_count > 10 then
    raise exception 'page_count out of range' using errcode = '22023';
  end if;

  select *
    into v_answer
    from public.submission_answers
   where public.submission_answers.id = p_submission_answer_id;

  if v_answer.id is null or v_answer.student_id <> v_student_id then
    raise exception 'submission answer not found' using errcode = 'P0002';
  end if;

  select *
    into v_submission
    from public.submissions
   where public.submissions.id = v_answer.submission_id;

  if v_submission.id is null or v_submission.student_id <> v_student_id then
    raise exception 'submission answer not found' using errcode = 'P0002';
  end if;

  perform private.lock_assignment_delivery(v_submission.assignment_delivery_id);
  perform pg_advisory_xact_lock(170742115, hashtext(p_submission_answer_id::text));

  select *
    into v_answer
    from public.submission_answers
   where public.submission_answers.id = p_submission_answer_id
   for update;

  select *
    into v_submission
    from public.submissions
   where public.submissions.id = v_answer.submission_id
   for update;

  select *
    into v_delivery
    from public.assignment_deliveries
   where public.assignment_deliveries.id = v_submission.assignment_delivery_id
   for update;

  if v_answer.id is null
     or v_answer.student_id <> v_student_id
     or v_submission.id is null
     or v_submission.student_id <> v_student_id
     or v_submission.locked_at is not null
     or v_submission.status not in ('not_started', 'in_progress', 'submitted') then
    raise exception 'submission answer not found' using errcode = 'P0002';
  end if;

  if v_delivery.status <> 'published' or v_delivery.deadline <= now() then
    raise exception 'upload window closed' using errcode = 'P0001';
  end if;

  update public.answer_uploads
     set is_current = false
   where public.answer_uploads.submission_answer_id = p_submission_answer_id
     and public.answer_uploads.is_current = true;

  insert into public.answer_uploads (
    submission_answer_id,
    student_id,
    teacher_id,
    batch_id,
    is_current
  )
  values (
    p_submission_answer_id,
    v_answer.student_id,
    v_answer.teacher_id,
    v_answer.batch_id,
    true
  )
  returning id into v_upload_id;

  update public.submission_answers
     set status = 'not_started'
   where public.submission_answers.id = p_submission_answer_id;

  for i in 1..p_page_count loop
    v_path := 'students/' || v_answer.student_id::text
           || '/answers/' || p_submission_answer_id::text
           || '/' || v_upload_id::text
           || '/' || i::text;

    insert into public.answer_upload_images (
      answer_upload_id,
      student_id,
      teacher_id,
      batch_id,
      storage_path,
      page_order
    )
    values (
      v_upload_id,
      v_answer.student_id,
      v_answer.teacher_id,
      v_answer.batch_id,
      v_path,
      i
    )
    returning id into v_image_id;

    answer_upload_id := v_upload_id;
    answer_upload_image_id := v_image_id;
    page_order := i;
    storage_path := v_path;
    return next;
  end loop;
end;
$$;

create or replace function public.student_submit_submission(p_submission_id uuid)
returns table (
  submission_id uuid,
  status text,
  submitted_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_id uuid;
  v_submission public.submissions%rowtype;
  v_delivery public.assignment_deliveries%rowtype;
begin
  v_student_id := private.current_student_id();
  if v_student_id is null then
    raise exception 'student is not authorized' using errcode = '42501';
  end if;

  select * into v_submission
    from public.submissions
   where public.submissions.id = p_submission_id;

  if v_submission.id is null or v_submission.student_id <> v_student_id then
    raise exception 'submission not found' using errcode = 'P0002';
  end if;

  perform private.lock_assignment_delivery(v_submission.assignment_delivery_id);

  select * into v_submission
    from public.submissions
   where public.submissions.id = p_submission_id
   for update;

  if v_submission.id is null or v_submission.student_id <> v_student_id then
    raise exception 'submission not found' using errcode = 'P0002';
  end if;

  select * into v_delivery
    from public.assignment_deliveries
   where public.assignment_deliveries.id = v_submission.assignment_delivery_id
   for update;

  -- Idempotent: already submitted is a no-op success.
  if v_submission.status = 'submitted' then
    submission_id := v_submission.id;
    status := 'submitted';
    submitted_at := v_submission.submitted_at;
    return next;
    return;
  end if;

  if v_delivery.status <> 'published'
     or v_delivery.deadline <= now()
     or v_submission.status not in ('not_started', 'in_progress') then
    raise exception 'delivery closed' using errcode = 'P0001';
  end if;

  update public.submissions
     set status = 'submitted',
         submitted_at = now()
   where public.submissions.id = p_submission_id
   returning public.submissions.submitted_at into submitted_at;

  submission_id := p_submission_id;
  status := 'submitted';
  return next;
end;
$$;

-- ── Student reopen ─────────────────────────────────────────────────────────
create or replace function public.student_reopen_submission(p_submission_id uuid)
returns table (
  submission_id uuid,
  status text,
  reopen_count integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_id uuid;
  v_submission public.submissions%rowtype;
  v_delivery public.assignment_deliveries%rowtype;
begin
  v_student_id := private.current_student_id();
  if v_student_id is null then
    raise exception 'student is not authorized' using errcode = '42501';
  end if;

  select * into v_submission
    from public.submissions
   where public.submissions.id = p_submission_id;

  if v_submission.id is null or v_submission.student_id <> v_student_id then
    raise exception 'submission not found' using errcode = 'P0002';
  end if;

  perform private.lock_assignment_delivery(v_submission.assignment_delivery_id);

  select * into v_submission
    from public.submissions
   where public.submissions.id = p_submission_id
   for update;

  if v_submission.id is null or v_submission.student_id <> v_student_id then
    raise exception 'submission not found' using errcode = 'P0002';
  end if;

  select * into v_delivery
    from public.assignment_deliveries
   where public.assignment_deliveries.id = v_submission.assignment_delivery_id
   for update;

  if v_submission.status <> 'submitted'
     or v_delivery.status <> 'published'
     or v_delivery.deadline <= now() then
    raise exception 'reopen not allowed' using errcode = 'P0001';
  end if;

  update public.submissions
     set status = 'in_progress',
         reopen_count = public.submissions.reopen_count + 1,
         last_reopened_at = now(),
         submitted_at = null
   where public.submissions.id = p_submission_id
   returning public.submissions.reopen_count into reopen_count;

  submission_id := p_submission_id;
  status := 'in_progress';
  return next;
end;
$$;

-- ── Deadline auto-close (pg_cron, every minute) ─────────────────────────────
create or replace function public.auto_close_overdue_deliveries()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_candidate record;
  v_delivery public.assignment_deliveries%rowtype;
  v_closed_at timestamptz;
  v_count integer := 0;
begin
  for v_candidate in
    select public.assignment_deliveries.id
      from public.assignment_deliveries
     where public.assignment_deliveries.status = 'published'
       and public.assignment_deliveries.deadline < now()
     order by public.assignment_deliveries.id asc
  loop
    perform private.lock_assignment_delivery(v_candidate.id);

    select *
      into v_delivery
      from public.assignment_deliveries
     where public.assignment_deliveries.id = v_candidate.id
     for update;

    if v_delivery.id is null
       or v_delivery.status <> 'published'
       or v_delivery.deadline >= now() then
      continue;
    end if;

    v_closed_at := now();

    update public.submissions
       set status = 'submitted',
           auto_submitted_at = v_closed_at
     where public.submissions.assignment_delivery_id = v_delivery.id
       and public.submissions.status = 'in_progress';

    update public.submissions
       set status = 'missed_not_submitted'
     where public.submissions.assignment_delivery_id = v_delivery.id
       and public.submissions.status = 'not_started';

    update public.assignment_deliveries
       set status = 'closed',
           closed_at = v_closed_at
     where public.assignment_deliveries.id = v_delivery.id;

    perform pgmq.send(
      'delivery_events',
      jsonb_build_object(
        'event_type', 'delivery_closed',
        'delivery_id', v_delivery.id,
        'teacher_id', v_delivery.teacher_id,
        'closed_at', v_closed_at
      )
    );

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

-- ── Finalize, extended with the deadline-grace window + in_progress bump ─────
create or replace function public.student_finalize_answer_upload(
  p_answer_upload_id uuid,
  p_pages_uploaded integer
)
returns table (
  answer_upload_id uuid,
  status text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_id uuid;
  v_upload public.answer_uploads%rowtype;
  v_image_count integer;
  v_submission_id uuid;
  v_sub_status text;
  v_auto_submitted_at timestamptz;
  v_locked_at timestamptz;
  v_delivery_id uuid;
  v_delivery_status text;
  v_deadline timestamptz;
  v_closed_at timestamptz;
  v_late boolean := false;
begin
  v_student_id := private.current_student_id();
  if v_student_id is null then
    raise exception 'student is not authorized' using errcode = '42501';
  end if;

  select * into v_upload
    from public.answer_uploads
   where public.answer_uploads.id = p_answer_upload_id;

  if v_upload.id is null or v_upload.student_id <> v_student_id then
    raise exception 'answer upload not found' using errcode = 'P0002';
  end if;

  select s.id, s.assignment_delivery_id
    into v_submission_id, v_delivery_id
    from public.submission_answers sa
    join public.submissions s on s.id = sa.submission_id
   where sa.id = v_upload.submission_answer_id
     and sa.student_id = v_student_id
     and s.student_id = v_student_id;

  if v_submission_id is null or v_delivery_id is null then
    raise exception 'answer upload not found' using errcode = 'P0002';
  end if;

  perform private.lock_assignment_delivery(v_delivery_id);
  perform pg_advisory_xact_lock(170742115, hashtext(v_upload.submission_answer_id::text));

  select * into v_upload
    from public.answer_uploads
   where public.answer_uploads.id = p_answer_upload_id
   for update;

  if v_upload.id is null
     or v_upload.student_id <> v_student_id
     or v_upload.is_current is not true then
    raise exception 'answer upload not found' using errcode = 'P0002';
  end if;

  select count(*) into v_image_count
    from public.answer_upload_images
   where public.answer_upload_images.answer_upload_id = p_answer_upload_id;

  if p_pages_uploaded is null or p_pages_uploaded < 1 or p_pages_uploaded > v_image_count then
    raise exception 'pages_uploaded out of range' using errcode = '22023';
  end if;

  -- Resolve the parent submission + delivery state for the window decision.
  select s.id, s.status, s.auto_submitted_at, s.locked_at, d.id, d.status, d.deadline, d.closed_at
    into v_submission_id, v_sub_status, v_auto_submitted_at, v_locked_at, v_delivery_id, v_delivery_status, v_deadline, v_closed_at
    from public.submission_answers sa
    join public.submissions s on s.id = sa.submission_id
    join public.assignment_deliveries d on d.id = s.assignment_delivery_id
   where sa.id = v_upload.submission_answer_id
     and sa.student_id = v_student_id
     and s.student_id = v_student_id
   for update of sa, s, d;

  if v_submission_id is null or v_locked_at is not null then
    raise exception 'answer upload not found' using errcode = 'P0002';
  end if;

  if v_delivery_status = 'published' and v_deadline > now() then
    v_late := false;
  elsif v_delivery_status = 'closed'
     and v_closed_at is not null
     and now() <= v_closed_at + interval '60 seconds'
     and v_sub_status = 'submitted'
     and v_auto_submitted_at is not null then
    v_late := true;
  else
    raise exception 'upload window closed' using errcode = 'P0001';
  end if;

  update public.answer_uploads
     set uploaded_at = coalesce(public.answer_uploads.uploaded_at, now()),
         late_arrival = v_late
   where public.answer_uploads.id = p_answer_upload_id;

  update public.submission_answers
     set status = 'uploaded'
   where public.submission_answers.id = v_upload.submission_answer_id;

  -- A student who has uploaded work is in_progress (so auto-close submits them,
  -- not marks them missed). Only on the open path, only from not_started.
  if not v_late and v_sub_status = 'not_started' then
    update public.submissions
       set status = 'in_progress'
     where public.submissions.id = v_submission_id
       and public.submissions.status = 'not_started';
  end if;

  answer_upload_id := p_answer_upload_id;
  status := 'uploaded';
  return next;
end;
$$;

revoke all on function public.student_submit_submission(uuid) from public, anon;
revoke all on function public.student_reopen_submission(uuid) from public, anon;
revoke all on function public.auto_close_overdue_deliveries() from public, anon, authenticated;
revoke all on function public.student_initiate_answer_upload(uuid, integer) from public, anon;
grant execute on function public.student_submit_submission(uuid) to authenticated, service_role;
grant execute on function public.student_reopen_submission(uuid) to authenticated, service_role;
grant execute on function public.auto_close_overdue_deliveries() to service_role;
grant execute on function public.student_initiate_answer_upload(uuid, integer) to authenticated, service_role;

comment on function private.student_can_mutate_submission_answer(uuid) is
  'Block 26: true only for owned, unlocked submission answers while the parent delivery is still open.';
comment on function public.student_initiate_answer_upload(uuid, integer) is
  'Block 26: supersede current upload and create answer upload rows only while the parent delivery is open, using the shared delivery lock.';
comment on function public.student_submit_submission(uuid) is
  'Block 26: owner submits an open-delivery submission (not_started/in_progress -> submitted). Idempotent.';
comment on function public.student_reopen_submission(uuid) is
  'Block 26: owner reopens a submitted submission while the delivery is open (-> in_progress, reopen_count += 1).';
comment on function public.auto_close_overdue_deliveries() is
  'Block 26: pg_cron job. Closes published deliveries past deadline, auto-submits in_progress, marks not_started missed, enqueues DeliveryClosedEvent.';

-- Schedule the auto-close job every minute (idempotent across re-runs/resets).
do $$
begin
  perform cron.unschedule('auto-close-overdue-deliveries');
exception
  when others then null;
end;
$$;

select cron.schedule(
  'auto-close-overdue-deliveries',
  '* * * * *',
  $$select public.auto_close_overdue_deliveries();$$
);
