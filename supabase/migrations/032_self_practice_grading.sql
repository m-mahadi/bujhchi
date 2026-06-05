-- 032_self_practice_grading.sql
-- Block 43: self-practice capture + upload + grading.
--   1. Answer / upload / image tables for a self-practice session (the
--      assignment-side equivalents are submission_answers / answer_uploads /
--      answer_upload_images; self-practice gets its own so it never entangles
--      with the classroom RLS chain — there is no teacher/batch here).
--   2. self_practice_grade_results (+ _internal) — the student-visible grade and
--      the service-only raw model output, mirroring grade_results /
--      grade_results_internal.
--   3. Two pgmq queues (jobs + dead-letters) for the self-practice grading
--      worker.
--   4. RPCs:
--      - student_initiate_self_practice_answer_upload (mirror migration 021)
--      - student_finalize_self_practice_answer_upload  (mark uploaded + enqueue)
--      - load_self_practice_grading_context  (worker: question + mark scheme)
--      - complete_self_practice_grading_job  (worker: persist + release NOW)
--      - dead_letter_self_practice_grading_job (worker: poisoned job)
--      - enqueue_self_practice_grading_dead_letter (worker diagnostics)
--
-- KEY DIFFERENCE vs the classroom grading path (Block 28): a self-practice grade
-- is RELEASED IMMEDIATELY (results_released_at = now() at insert). There is no
-- batch hold, no run aggregation, no pending_count — each answer is graded and
-- released on its own. The result is visible only to the owning student until a
-- Block 44 share grants a teacher read.
--
-- Answer images reuse the existing private 'answer-images' bucket (migration
-- 021): JPEG/PNG, 2 MiB/object, no read policy so unauthenticated GET -> 403.
-- The storage path prefix (students/<id>/self-practice-answers/...) keeps
-- self-practice objects in their own namespace.
--
-- SQLSTATE namespace: self-practice grading uses P36xx (P35xx is taken by
-- migration 031 session setup; P28xx is the classroom grading worker).

-- ---------------------------------------------------------------------------
-- 1. self_practice_answers — one slot per (session, question_number). Created
-- lazily by the initiate RPC from the session's student-safe extracted_questions
-- (so max_marks is taken from the frozen student-safe projection, never the
-- mark scheme).
-- ---------------------------------------------------------------------------

create table public.self_practice_answers (
  id uuid primary key default gen_random_uuid(),
  self_practice_session_id uuid not null
    references public.self_practice_sessions (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete restrict,
  question_number text not null,
  max_marks integer not null,
  status text not null default 'not_started',
  awarded_marks integer,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint self_practice_answers_session_question_unique
    unique (self_practice_session_id, question_number),
  constraint self_practice_answers_status_check
    check (status in (
      'not_started',
      'uploaded',
      'blank',
      'graded',
      'input_unreadable',
      'system_failure'
    )),
  constraint self_practice_answers_max_marks_positive
    check (max_marks > 0),
  constraint self_practice_answers_awarded_marks_non_negative
    check (awarded_marks is null or awarded_marks >= 0)
);

create index idx_self_practice_answers_session_status
  on public.self_practice_answers (self_practice_session_id, status);

create index idx_self_practice_answers_student_created
  on public.self_practice_answers (student_id, created_at desc);

create trigger set_updated_at
  before update on public.self_practice_answers
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. self_practice_answer_uploads — one current upload per answer; older rows
-- are superseded (is_current = false). grading_enqueued_at gates the
-- enqueue-once behaviour of finalize.
-- ---------------------------------------------------------------------------

create table public.self_practice_answer_uploads (
  id uuid primary key default gen_random_uuid(),
  self_practice_answer_id uuid not null
    references public.self_practice_answers (id) on delete cascade,
  self_practice_session_id uuid not null
    references public.self_practice_sessions (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete restrict,
  is_current boolean not null default true,
  outcome_type text,
  outcome_message text,
  uploaded_at timestamptz,
  grading_enqueued_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint self_practice_answer_uploads_outcome_type_check
    check (
      outcome_type is null
      or outcome_type in ('graded', 'input_unreadable', 'system_failure')
    )
);

create unique index idx_self_practice_answer_uploads_current_unique
  on public.self_practice_answer_uploads (self_practice_answer_id)
  where is_current = true;

create index idx_self_practice_answer_uploads_answer_is_current
  on public.self_practice_answer_uploads (self_practice_answer_id, is_current);

create index idx_self_practice_answer_uploads_student_created
  on public.self_practice_answer_uploads (student_id, created_at desc);

create trigger set_updated_at
  before update on public.self_practice_answer_uploads
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. self_practice_answer_images — per-page storage paths for an upload.
-- ---------------------------------------------------------------------------

create table public.self_practice_answer_images (
  id uuid primary key default gen_random_uuid(),
  self_practice_answer_upload_id uuid not null
    references public.self_practice_answer_uploads (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete restrict,
  storage_path text not null,
  mime_type text,
  file_size_bytes integer,
  sha256 text,
  page_order integer not null default 1,
  created_at timestamptz not null default now(),

  constraint self_practice_answer_images_upload_page_order_unique
    unique (self_practice_answer_upload_id, page_order),
  constraint self_practice_answer_images_page_order_positive
    check (page_order > 0),
  constraint self_practice_answer_images_file_size_positive
    check (file_size_bytes is null or file_size_bytes > 0)
);

create index idx_self_practice_answer_images_student_created
  on public.self_practice_answer_images (student_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 4. self_practice_grade_results — student-visible grade, released immediately.
-- No release-invariant trigger (unlike grade_results): a self-practice grade is
-- owned by one student and released on write, so there is no batch gate.
-- ---------------------------------------------------------------------------

create table public.self_practice_grade_results (
  id uuid primary key default gen_random_uuid(),
  self_practice_answer_upload_id uuid not null unique
    references public.self_practice_answer_uploads (id) on delete restrict,
  self_practice_session_id uuid not null
    references public.self_practice_sessions (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete restrict,
  question_number text not null,
  awarded_marks integer not null,
  max_marks integer not null,
  student_feedback text not null,
  teacher_feedback text not null,
  tags jsonb not null default '[]'::jsonb,
  subpart_breakdown jsonb not null default '[]'::jsonb,
  results_released_at timestamptz,
  graded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint self_practice_grade_results_awarded_marks_non_negative
    check (awarded_marks >= 0),
  constraint self_practice_grade_results_max_marks_positive
    check (max_marks > 0),
  constraint self_practice_grade_results_awarded_lte_max
    check (awarded_marks <= max_marks)
);

create index idx_self_practice_grade_results_session_created
  on public.self_practice_grade_results (self_practice_session_id, created_at desc);

create index idx_self_practice_grade_results_student_released
  on public.self_practice_grade_results (student_id, results_released_at, created_at desc);

create trigger set_updated_at
  before update on public.self_practice_grade_results
  for each row execute function public.set_updated_at();

-- Service-only raw model output, mirroring grade_results_internal.
create table public.self_practice_grade_results_internal (
  self_practice_grade_result_id uuid primary key
    references public.self_practice_grade_results (id) on delete cascade,
  raw_model_output jsonb not null,
  confidence_score numeric(4, 3),
  prompt_version text not null,
  model_id text not null,
  created_at timestamptz not null default now(),

  constraint self_practice_grade_results_internal_confidence_range
    check (
      confidence_score is null
      or (confidence_score >= 0 and confidence_score <= 1)
    )
);

-- ---------------------------------------------------------------------------
-- 5. RLS. Student-own SELECT + admin SELECT on the four student-facing tables;
-- no client writes (every mutation goes through a security-definer RPC or the
-- service_role client). The _internal table has NO grant / NO policy.
-- ---------------------------------------------------------------------------

alter table public.self_practice_answers enable row level security;
alter table public.self_practice_answer_uploads enable row level security;
alter table public.self_practice_answer_images enable row level security;
alter table public.self_practice_grade_results enable row level security;
alter table public.self_practice_grade_results_internal enable row level security;

revoke all on public.self_practice_answers from anon, authenticated;
revoke all on public.self_practice_answer_uploads from anon, authenticated;
revoke all on public.self_practice_answer_images from anon, authenticated;
revoke all on public.self_practice_grade_results from anon, authenticated;
revoke all on public.self_practice_grade_results_internal from anon, authenticated;

grant select on public.self_practice_answers to authenticated;
grant select on public.self_practice_answer_uploads to authenticated;
grant select on public.self_practice_answer_images to authenticated;
grant select on public.self_practice_grade_results to authenticated;
-- No SELECT grant for self_practice_grade_results_internal: service_role only.

create policy "students select own self practice answers"
  on public.self_practice_answers
  for select to authenticated
  using (student_id = (select private.current_student_id()));
create policy "admins select self practice answers"
  on public.self_practice_answers
  for select to authenticated
  using ((select private.is_admin()));

create policy "students select own self practice answer uploads"
  on public.self_practice_answer_uploads
  for select to authenticated
  using (student_id = (select private.current_student_id()));
create policy "admins select self practice answer uploads"
  on public.self_practice_answer_uploads
  for select to authenticated
  using ((select private.is_admin()));

create policy "students select own self practice answer images"
  on public.self_practice_answer_images
  for select to authenticated
  using (student_id = (select private.current_student_id()));
create policy "admins select self practice answer images"
  on public.self_practice_answer_images
  for select to authenticated
  using ((select private.is_admin()));

-- Block 43: the owning student may read their own released grade. Block 44 adds
-- the shared-teacher read path as a separate policy; the mark scheme is never on
-- this table, so a teacher who gains a read here still cannot see it.
create policy "students select own self practice grade results"
  on public.self_practice_grade_results
  for select to authenticated
  using (
    student_id = (select private.current_student_id())
    and results_released_at is not null
  );
create policy "admins select self practice grade results"
  on public.self_practice_grade_results
  for select to authenticated
  using ((select private.is_admin()));

-- ---------------------------------------------------------------------------
-- 6. Grading queues.
-- ---------------------------------------------------------------------------

do $$
begin
  perform pgmq.create('self_practice_grading_jobs');
  perform pgmq.create('self_practice_grading_jobs_dead_letters');
end;
$$;

-- ---------------------------------------------------------------------------
-- 7a. student_initiate_self_practice_answer_upload — supersede the current
-- upload and create a fresh upload + per-page image rows for a question in an
-- owned, setup-complete session. Returns one row per page to sign. Mirrors
-- migration 021's student_initiate_answer_upload.
-- ---------------------------------------------------------------------------

create or replace function public.student_initiate_self_practice_answer_upload(
  p_session_id uuid,
  p_question_number text,
  p_page_count integer
)
returns table (
  self_practice_answer_id uuid,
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
  v_session public.self_practice_sessions%rowtype;
  v_question jsonb;
  v_max_marks integer;
  v_answer_id uuid;
  v_upload_id uuid;
  v_image_id uuid;
  v_path text;
  i integer;
begin
  v_student_id := private.current_student_id();
  if v_student_id is null then
    raise exception 'student is not authorized'
      using errcode = '42501';
  end if;

  if p_page_count is null or p_page_count < 1 or p_page_count > 10 then
    raise exception 'page_count out of range'
      using errcode = '22023';
  end if;

  select sps.*
    into v_session
  from public.self_practice_sessions as sps
  where sps.id = p_session_id
    and sps.student_id = v_student_id
  for update;

  if not found then
    raise exception 'self practice session not found'
      using errcode = '42501';
  end if;

  if v_session.setup_status <> 'setup_complete' then
    raise exception 'SESSION_NOT_READY'
      using errcode = 'P3601';
  end if;

  if v_session.status <> 'active' then
    raise exception 'SESSION_NOT_ACTIVE'
      using errcode = 'P3602';
  end if;

  -- The question must be one the student can actually reach (present in the
  -- student-safe extracted_questions; for a trial that is the capped set).
  select q.value
    into v_question
  from jsonb_array_elements(coalesce(v_session.extracted_questions, '[]'::jsonb)) as q(value)
  where q.value->>'question_number' = p_question_number
  limit 1;

  if v_question is null then
    raise exception 'QUESTION_NOT_FOUND'
      using errcode = 'P3603';
  end if;

  v_max_marks := coalesce((v_question->>'max_marks')::integer, 0);
  if v_max_marks <= 0 then
    raise exception 'QUESTION_NOT_FOUND'
      using errcode = 'P3603';
  end if;

  -- Upsert the answer slot.
  insert into public.self_practice_answers (
    self_practice_session_id, student_id, question_number, max_marks, status
  )
  values (p_session_id, v_student_id, p_question_number, v_max_marks, 'not_started')
  on conflict (self_practice_session_id, question_number)
  do update set status = 'not_started', max_marks = excluded.max_marks, updated_at = now()
  returning id into v_answer_id;

  -- Serialize concurrent initiates for one answer so the single-current-upload
  -- partial unique index can never be violated by a race.
  perform pg_advisory_xact_lock(170742116, hashtext(v_answer_id::text));

  update public.self_practice_answer_uploads as u
     set is_current = false
   where u.self_practice_answer_id = v_answer_id
     and u.is_current = true;

  insert into public.self_practice_answer_uploads (
    self_practice_answer_id, self_practice_session_id, student_id, is_current
  )
  values (v_answer_id, p_session_id, v_student_id, true)
  returning id into v_upload_id;

  for i in 1..p_page_count loop
    v_path := 'students/' || v_student_id::text
           || '/self-practice-answers/' || v_answer_id::text
           || '/' || v_upload_id::text
           || '/' || i::text;

    insert into public.self_practice_answer_images (
      self_practice_answer_upload_id, student_id, storage_path, page_order
    )
    values (v_upload_id, v_student_id, v_path, i)
    returning id into v_image_id;

    self_practice_answer_id := v_answer_id;
    answer_upload_id := v_upload_id;
    answer_upload_image_id := v_image_id;
    page_order := i;
    storage_path := v_path;
    return next;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7b. student_finalize_self_practice_answer_upload — mark the owned current
-- upload uploaded, flip the answer to 'uploaded', and enqueue exactly one
-- grading job (the first time it transitions). Idempotent.
-- ---------------------------------------------------------------------------

create or replace function public.student_finalize_self_practice_answer_upload(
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
  v_upload public.self_practice_answer_uploads%rowtype;
  v_image_count integer;
  v_should_enqueue boolean := false;
begin
  v_student_id := private.current_student_id();
  if v_student_id is null then
    raise exception 'student is not authorized'
      using errcode = '42501';
  end if;

  select * into v_upload
    from public.self_practice_answer_uploads
   where id = p_answer_upload_id;

  if v_upload.id is null or v_upload.student_id <> v_student_id then
    raise exception 'answer upload not found'
      using errcode = 'P0002';
  end if;

  perform pg_advisory_xact_lock(170742116, hashtext(v_upload.self_practice_answer_id::text));

  select * into v_upload
    from public.self_practice_answer_uploads
   where id = p_answer_upload_id
   for update;

  if v_upload.id is null
     or v_upload.student_id <> v_student_id
     or v_upload.is_current is not true then
    raise exception 'answer upload not found'
      using errcode = 'P0002';
  end if;

  select count(*)
    into v_image_count
    from public.self_practice_answer_images
   where self_practice_answer_upload_id = p_answer_upload_id;

  if p_pages_uploaded is null or p_pages_uploaded < 1 or p_pages_uploaded > v_image_count then
    raise exception 'pages_uploaded out of range'
      using errcode = '22023';
  end if;

  -- Enqueue only on the first finalize for this upload (uploaded_at was null).
  if v_upload.uploaded_at is null then
    v_should_enqueue := true;
  end if;

  update public.self_practice_answer_uploads
     set uploaded_at = coalesce(uploaded_at, now())
   where id = p_answer_upload_id;

  update public.self_practice_answers
     set status = 'uploaded'
   where id = v_upload.self_practice_answer_id;

  if v_should_enqueue then
    perform pgmq.send(
      'self_practice_grading_jobs',
      jsonb_build_object(
        'job_type', 'grade_self_practice_answer_upload',
        'self_practice_session_id', v_upload.self_practice_session_id,
        'self_practice_answer_id', v_upload.self_practice_answer_id,
        'answer_upload_id', p_answer_upload_id,
        'student_id', v_student_id
      )
    );
    update public.self_practice_answer_uploads
       set grading_enqueued_at = now()
     where id = p_answer_upload_id;
  end if;

  answer_upload_id := p_answer_upload_id;
  status := 'uploaded';
  return next;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7c. load_self_practice_grading_context — worker-only. Returns the student-safe
-- question text + worker-only mark scheme (from self_practice_grading_snapshots)
-- + ordered image paths. actionable=false for stale / superseded jobs.
-- ---------------------------------------------------------------------------

create or replace function public.load_self_practice_grading_context(
  p_answer_upload_id uuid
)
returns table (
  actionable boolean,
  self_practice_session_id uuid,
  self_practice_answer_id uuid,
  student_id uuid,
  question_number text,
  question_text text,
  question_max_marks integer,
  mark_scheme_text text,
  image_paths jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_upload public.self_practice_answer_uploads%rowtype;
  v_answer public.self_practice_answers%rowtype;
  v_session public.self_practice_sessions%rowtype;
  v_q jsonb;
  v_mark_scheme text;
  v_images jsonb;
begin
  select * into v_upload
    from public.self_practice_answer_uploads
   where id = p_answer_upload_id;

  if not found
     or v_upload.is_current is distinct from true
     or v_upload.uploaded_at is null then
    actionable := false; return next; return;
  end if;

  select * into v_answer
    from public.self_practice_answers
   where id = v_upload.self_practice_answer_id;

  if not found or v_answer.status <> 'uploaded' then
    -- already graded / reset -> stale, drop.
    actionable := false; return next; return;
  end if;

  select * into v_session
    from public.self_practice_sessions
   where id = v_answer.self_practice_session_id;

  if not found then
    actionable := false; return next; return;
  end if;

  -- Student-safe question text + marks from the session's extracted_questions.
  select q.value
    into v_q
  from jsonb_array_elements(coalesce(v_session.extracted_questions, '[]'::jsonb)) as q(value)
  where q.value->>'question_number' = v_answer.question_number
  limit 1;

  if v_q is null then
    raise exception 'SELF_PRACTICE_QUESTION_NOT_FOUND' using errcode = 'P3604';
  end if;

  -- Worker-only mark scheme from the service-only grading snapshot.
  select ms.value->>'mark_scheme_text'
    into v_mark_scheme
    from public.self_practice_grading_snapshots as g
    cross join lateral jsonb_array_elements(g.per_question) as ms(value)
   where g.self_practice_session_id = v_answer.self_practice_session_id
     and ms.value->>'question_number' = v_answer.question_number
   limit 1;

  if v_mark_scheme is null then
    raise exception 'SELF_PRACTICE_QUESTION_NOT_FOUND' using errcode = 'P3604';
  end if;

  select coalesce(
           jsonb_agg(
             jsonb_build_object('page_order', img.page_order, 'storage_path', img.storage_path)
             order by img.page_order
           ),
           '[]'::jsonb
         )
    into v_images
    from public.self_practice_answer_images as img
   where img.self_practice_answer_upload_id = p_answer_upload_id;

  actionable := true;
  self_practice_session_id := v_answer.self_practice_session_id;
  self_practice_answer_id := v_answer.id;
  student_id := v_answer.student_id;
  question_number := v_answer.question_number;
  question_text := coalesce(nullif(v_q->>'question_text', ''), '');
  question_max_marks := coalesce((v_q->>'max_marks')::integer, v_answer.max_marks);
  mark_scheme_text := v_mark_scheme;
  image_paths := v_images;
  return next;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7d. complete_self_practice_grading_job — worker-only. Persists the grade and
-- releases it IMMEDIATELY (results_released_at = now()). Idempotent: a replay on
-- an already-graded upload is a no-op.
-- ---------------------------------------------------------------------------

create or replace function public.complete_self_practice_grading_job(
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
  p_model_id text
)
returns table (
  outcome text,
  answer_status text,
  released boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_upload public.self_practice_answer_uploads%rowtype;
  v_answer public.self_practice_answers%rowtype;
  v_now timestamptz := now();
  v_awarded integer;
  v_answer_status text;
  v_upload_outcome text;
  v_written boolean := false;
begin
  if p_outcome_type not in ('graded', 'blank', 'input_unreadable', 'system_failure') then
    raise exception 'INVALID_GRADE_OUTCOME' using errcode = 'P3605';
  end if;

  select * into v_upload
    from public.self_practice_answer_uploads
   where id = p_answer_upload_id
   for update;

  if not found then
    raise exception 'SELF_PRACTICE_UPLOAD_NOT_FOUND' using errcode = 'P3606';
  end if;

  select * into v_answer
    from public.self_practice_answers
   where id = v_upload.self_practice_answer_id;

  -- Idempotent replay: a settled answer is not re-graded.
  if v_answer.status in ('graded', 'blank', 'input_unreadable', 'system_failure') then
    outcome := 'already_completed';
    answer_status := v_answer.status;
    released := false;
    return next;
    return;
  end if;

  v_awarded := greatest(0, least(coalesce(p_marks_awarded, 0), v_answer.max_marks));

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
    insert into public.self_practice_grade_results (
      self_practice_answer_upload_id, self_practice_session_id, student_id,
      question_number, awarded_marks, max_marks, student_feedback, teacher_feedback,
      tags, subpart_breakdown, results_released_at, graded_at
    )
    values (
      p_answer_upload_id, v_answer.self_practice_session_id, v_answer.student_id,
      v_answer.question_number, v_awarded, v_answer.max_marks,
      left(coalesce(p_student_feedback, ''), 8000),
      left(coalesce(p_teacher_feedback, ''), 8000),
      coalesce(p_tags, '[]'::jsonb), coalesce(p_subpart_breakdown, '[]'::jsonb),
      v_now, v_now
    )
    on conflict (self_practice_answer_upload_id) do nothing;

    insert into public.self_practice_grade_results_internal (
      self_practice_grade_result_id, raw_model_output, confidence_score, prompt_version, model_id
    )
    select gr.id,
           coalesce(p_raw_model_output, '{}'::jsonb),
           p_confidence_score,
           coalesce(p_prompt_version, 'unknown'),
           coalesce(p_model_id, 'unknown')
      from public.self_practice_grade_results as gr
     where gr.self_practice_answer_upload_id = p_answer_upload_id
    on conflict (self_practice_grade_result_id) do nothing;

    v_written := true;
  end if;

  update public.self_practice_answers
     set status = v_answer_status,
         awarded_marks = case when p_outcome_type = 'system_failure' then null else v_awarded end,
         resolved_at = v_now
   where id = v_answer.id;

  update public.self_practice_answer_uploads
     set outcome_type = v_upload_outcome,
         outcome_message = case
           when p_outcome_type in ('input_unreadable', 'system_failure')
             then left(coalesce(p_teacher_feedback, ''), 500)
           else null
         end
   where id = p_answer_upload_id;

  outcome := case when v_written then 'graded_written' else 'failure_recorded' end;
  answer_status := v_answer_status;
  released := v_written;
  return next;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7e. dead_letter_self_practice_grading_job — worker-only terminal failure for a
-- poisoned job (records system_failure on the answer). Idempotent.
-- ---------------------------------------------------------------------------

create or replace function public.dead_letter_self_practice_grading_job(
  p_answer_upload_id uuid,
  p_reason text default null
)
returns table (
  outcome text,
  answer_status text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_upload public.self_practice_answer_uploads%rowtype;
  v_answer public.self_practice_answers%rowtype;
  v_now timestamptz := now();
begin
  select * into v_upload
    from public.self_practice_answer_uploads
   where id = p_answer_upload_id
   for update;

  if not found then
    raise exception 'SELF_PRACTICE_UPLOAD_NOT_FOUND' using errcode = 'P3606';
  end if;

  select * into v_answer
    from public.self_practice_answers
   where id = v_upload.self_practice_answer_id;

  if v_answer.status in ('graded', 'blank', 'input_unreadable', 'system_failure') then
    outcome := 'already_completed';
    answer_status := v_answer.status;
    return next;
    return;
  end if;

  update public.self_practice_answers
     set status = 'system_failure',
         awarded_marks = null,
         resolved_at = v_now
   where id = v_answer.id;

  update public.self_practice_answer_uploads
     set outcome_type = 'system_failure',
         outcome_message = left(coalesce(p_reason, 'grading dead-lettered'), 500)
   where id = p_answer_upload_id;

  outcome := 'dead_lettered';
  answer_status := 'system_failure';
  return next;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7f. enqueue_self_practice_grading_dead_letter — service-only diagnostic enqueue.
-- ---------------------------------------------------------------------------

create or replace function public.enqueue_self_practice_grading_dead_letter(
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
    from pgmq.send('self_practice_grading_jobs_dead_letters', coalesce(p_message, '{}'::jsonb));
  return v_message_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants. Student-callable RPCs: authenticated + service_role. Worker-only
-- RPCs: service_role only.
-- ---------------------------------------------------------------------------

revoke all on function public.student_initiate_self_practice_answer_upload(uuid, text, integer)
  from public, anon;
revoke all on function public.student_finalize_self_practice_answer_upload(uuid, integer)
  from public, anon;
revoke all on function public.load_self_practice_grading_context(uuid)
  from public, anon, authenticated;
revoke all on function public.complete_self_practice_grading_job(uuid, text, integer, text, text, jsonb, jsonb, jsonb, numeric, text, text)
  from public, anon, authenticated;
revoke all on function public.dead_letter_self_practice_grading_job(uuid, text)
  from public, anon, authenticated;
revoke all on function public.enqueue_self_practice_grading_dead_letter(jsonb)
  from public, anon, authenticated;

grant execute on function public.student_initiate_self_practice_answer_upload(uuid, text, integer)
  to authenticated, service_role;
grant execute on function public.student_finalize_self_practice_answer_upload(uuid, integer)
  to authenticated, service_role;
grant execute on function public.load_self_practice_grading_context(uuid)
  to service_role;
grant execute on function public.complete_self_practice_grading_job(uuid, text, integer, text, text, jsonb, jsonb, jsonb, numeric, text, text)
  to service_role;
grant execute on function public.dead_letter_self_practice_grading_job(uuid, text)
  to service_role;
grant execute on function public.enqueue_self_practice_grading_dead_letter(jsonb)
  to service_role;

comment on function public.student_initiate_self_practice_answer_upload(uuid, text, integer) is
  'Block 43: supersede current self-practice upload, create a new upload + per-page images for an owned setup-complete session question; returns rows to sign.';
comment on function public.student_finalize_self_practice_answer_upload(uuid, integer) is
  'Block 43: mark the owned current self-practice upload uploaded, flip the answer to uploaded, and enqueue exactly one grading job; idempotent.';
comment on function public.load_self_practice_grading_context(uuid) is
  'Block 43: worker-only; returns the student-safe question + worker-only mark scheme + answer image paths for one self-practice grading job; actionable=false when stale.';
comment on function public.complete_self_practice_grading_job(uuid, text, integer, text, text, jsonb, jsonb, jsonb, numeric, text, text) is
  'Block 43: worker-only; persists one self-practice grade and releases it immediately (results_released_at = now()); idempotent.';
comment on function public.dead_letter_self_practice_grading_job(uuid, text) is
  'Block 43: worker-only terminal dead-letter for a poisoned self-practice grading job; records system_failure on the answer.';
comment on function public.enqueue_self_practice_grading_dead_letter(jsonb) is
  'Block 43: service-only diagnostic enqueue to the self-practice grading dead-letter queue.';
