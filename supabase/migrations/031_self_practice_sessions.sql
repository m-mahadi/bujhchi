-- 031_self_practice_sessions.sql
-- Block 42: student self-practice session setup + PDF upload + parse.
--   1. public.self_practice_sessions table (design/11 §10). The answers /
--      answer-image tables are Block 43 (grading), not here.
--   2. Two private storage buckets for student-uploaded QP / MS PDFs.
--   3. RLS: student-own SELECT + admin SELECT; no client writes (RPC / service).
--   4. self_practice_setup pgmq queue (async extraction worker).
--   5. RPCs:
--      - create_trial_self_practice_session  (atomic one-lifetime trial)
--      - create_paid_self_practice_session   (validate + link a paper pack)
--      - student_record_self_practice_material (record an uploaded path)
--      - student_start_self_practice_setup    (enqueue extraction)
--      - complete_self_practice_setup         (worker: consume pack + persist)
--      - fail_self_practice_setup             (worker: mark failed)
--
-- Paper consumption: per design/11 §10 a paid pack paper is consumed when
-- setup SUCCEEDS (complete_self_practice_setup decrements FOR UPDATE), not at
-- create time. create_paid only validates a usable pack and links it.
--
-- SQLSTATE namespace P35xx is reserved for self-practice (P3301 fulfillment,
-- P34xx credit are taken).

-- ---------------------------------------------------------------------------
-- 1. self_practice_sessions table.
--
-- qp_storage_path / ms_storage_path are NULLABLE here even though design/11 §10
-- lists them NOT NULL: a session is created first and the PDFs are uploaded
-- afterwards (same create-then-upload flow Block 19 established for assignments,
-- migration 018). They are non-null only once the student has uploaded; setup
-- cannot start until both are present.
-- ---------------------------------------------------------------------------

create table public.self_practice_sessions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete restrict,
  paper_pack_id uuid references public.paper_packs (id) on delete restrict,
  funding_type text not null,
  qp_storage_path text,
  ms_storage_path text,
  qp_file_size_bytes integer,
  ms_file_size_bytes integer,
  qp_sha256 text,
  ms_sha256 text,
  setup_status text not null default 'pending',
  setup_error jsonb,
  extracted_questions jsonb not null default '[]'::jsonb,
  subject text,
  board text,
  paper_code text,
  paper_session text,
  status text not null default 'active',
  setup_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint self_practice_sessions_funding_type_check
    check (funding_type in ('trial', 'paid_pack', 'admin_granted')),
  constraint self_practice_sessions_setup_status_check
    check (setup_status in ('pending', 'setup_complete', 'setup_failed')),
  constraint self_practice_sessions_status_check
    check (status in ('active', 'archived', 'trial_archived')),
  -- A paid session must reference the pack it draws from; trial / admin_granted
  -- sessions must not.
  constraint self_practice_sessions_paid_pack_link_check
    check (
      (funding_type = 'paid_pack' and paper_pack_id is not null)
      or (funding_type <> 'paid_pack' and paper_pack_id is null)
    ),
  constraint self_practice_sessions_qp_file_size_positive
    check (qp_file_size_bytes is null or qp_file_size_bytes > 0),
  constraint self_practice_sessions_ms_file_size_positive
    check (ms_file_size_bytes is null or ms_file_size_bytes > 0)
);

create index idx_self_practice_sessions_student_status_created
  on public.self_practice_sessions (student_id, status, created_at desc);

create index idx_self_practice_sessions_student_subject_created
  on public.self_practice_sessions (student_id, subject, created_at desc);

create trigger set_updated_at
  before update on public.self_practice_sessions
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 1b. self_practice_grading_snapshots — service-only per-question mark schemes.
--
-- SECURITY: self_practice_sessions.extracted_questions is student-readable
-- (own-row RLS) and therefore holds ONLY student-safe fields (question text,
-- marks, derived QP context path) — never mark schemes. The mark-scheme text
-- that extraction produces lives here, with NO student/teacher SELECT grant and
-- NO RLS policy, so only the service_role grading path (Block 43) can read it.
-- Mirrors the questions_snapshot (student-safe) vs delivery_grading_snapshot
-- (grading-only) split already used for assignments.
-- ---------------------------------------------------------------------------

create table public.self_practice_grading_snapshots (
  self_practice_session_id uuid primary key
    references public.self_practice_sessions (id) on delete cascade,
  per_question jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.self_practice_grading_snapshots enable row level security;
revoke all on public.self_practice_grading_snapshots from anon, authenticated;
-- No SELECT grant and no policy: unreachable by students/teachers; service_role
-- (which bypasses RLS) is the only reader/writer.

-- ---------------------------------------------------------------------------
-- 2. Private storage buckets for student-uploaded QP / MS PDFs. Mirrors the
-- assignment-material buckets (migration 018): private, 20 MiB, PDF-only.
-- Derived per-question mini PDFs are written under the QP bucket by the setup
-- worker (Block 20 §5 convention). No public read policy -> signed URLs only.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'self-practice-question-papers',
    'self-practice-question-papers',
    false,
    20971520,
    array['application/pdf']::text[]
  ),
  (
    'self-practice-mark-schemes',
    'self-practice-mark-schemes',
    false,
    20971520,
    array['application/pdf']::text[]
  )
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------------
-- 3. RLS: student may SELECT only their own sessions; admins may SELECT all.
-- No client INSERT/UPDATE/DELETE policy — every write goes through a
-- security-definer RPC or the service_role client (which bypasses RLS).
-- Mirrors paper_packs (migration 030).
-- ---------------------------------------------------------------------------

alter table public.self_practice_sessions enable row level security;

revoke all on public.self_practice_sessions from anon, authenticated;
grant select on public.self_practice_sessions to authenticated;

drop policy if exists "students select own self practice sessions"
  on public.self_practice_sessions;
create policy "students select own self practice sessions"
  on public.self_practice_sessions
  for select
  to authenticated
  using (student_id = (select private.current_student_id()));

drop policy if exists "admins select self practice sessions"
  on public.self_practice_sessions;
create policy "admins select self practice sessions"
  on public.self_practice_sessions
  for select
  to authenticated
  using ((select private.is_admin()));

-- ---------------------------------------------------------------------------
-- 4. Async setup queue.
-- ---------------------------------------------------------------------------

do $$
begin
  perform pgmq.create('self_practice_setup');
end;
$$;

-- ---------------------------------------------------------------------------
-- 5a. create_trial_self_practice_session — atomic one-lifetime trial.
--
-- Per design/11 §10 "Trial atomicity": lock the students row, verify
-- has_used_trial = false, insert the trial session, set has_used_trial = true,
-- all in one transaction. has_used_trial is set only after the insert (so a
-- failed insert does not burn the trial) and inside the same transaction (so a
-- parallel request cannot start a second trial). A later setup_failed does NOT
-- reset has_used_trial — the student must contact admin support.
-- ---------------------------------------------------------------------------

create or replace function public.create_trial_self_practice_session(
  p_student_id uuid,
  p_subject text,
  p_board text,
  p_paper_type text
)
returns table (
  session_id uuid,
  funding_type text,
  papers_remaining_after integer,
  setup_status text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_id uuid := p_student_id;
  v_has_used_trial boolean;
  v_session public.self_practice_sessions%rowtype;
begin
  -- Service-role only (called by the web handler with a JWT-verified student id).
  -- Runs as service_role so the has_used_trial write clears the
  -- enforce_student_profile_client_update guard (migration 009).
  if v_student_id is null then
    raise exception 'student is not authorized'
      using errcode = '42501';
  end if;

  -- Lock the student row for the duration of the transaction.
  select s.has_used_trial
    into v_has_used_trial
  from public.students as s
  where s.id = v_student_id
  for update;

  if not found then
    raise exception 'student is not authorized'
      using errcode = '42501';
  end if;

  if v_has_used_trial then
    raise exception 'TRIAL_ALREADY_USED'
      using errcode = 'P3501';
  end if;

  insert into public.self_practice_sessions (
    student_id, paper_pack_id, funding_type, setup_status, status,
    subject, board, paper_code
  )
  values (
    v_student_id, null, 'trial', 'pending', 'active',
    p_subject, p_board, p_paper_type
  )
  returning * into v_session;

  update public.students as s
  set has_used_trial = true
  where s.id = v_student_id;

  return query
  select v_session.id, v_session.funding_type, null::integer, v_session.setup_status;
end;
$$;

comment on function public.create_trial_self_practice_session(uuid, text, text, text) is
  'Atomically starts a student''s one-lifetime trial self-practice session (design/11 §10). Service-role only; the caller passes a JWT-verified student id.';

-- ---------------------------------------------------------------------------
-- 5b. create_paid_self_practice_session — validate + link a usable paper pack.
-- Does NOT decrement papers_remaining (that happens on setup success). Locks
-- the chosen pack FOR UPDATE so a concurrent create sees the same row; the
-- actual consume + re-check happens in complete_self_practice_setup.
-- papers_remaining_after is the projected post-setup value (papers_remaining-1).
-- ---------------------------------------------------------------------------

create or replace function public.create_paid_self_practice_session(
  p_student_id uuid,
  p_subject text,
  p_board text,
  p_paper_type text
)
returns table (
  session_id uuid,
  funding_type text,
  papers_remaining_after integer,
  setup_status text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_id uuid := p_student_id;
  v_pack public.paper_packs%rowtype;
  v_session public.self_practice_sessions%rowtype;
begin
  -- Service-role only; the caller passes a JWT-verified student id. Kept
  -- symmetric with the trial RPC so both creates use one web-handler path.
  if v_student_id is null then
    raise exception 'student is not authorized'
      using errcode = '42501';
  end if;

  select p.*
    into v_pack
  from public.paper_packs as p
  where p.student_id = v_student_id
    and p.status = 'active'
    and p.expires_at > now()
    and p.papers_remaining > 0
  order by p.expires_at asc
  limit 1
  for update;

  if not found then
    raise exception 'NO_PAPERS_REMAINING'
      using errcode = 'P3502';
  end if;

  insert into public.self_practice_sessions (
    student_id, paper_pack_id, funding_type, setup_status, status,
    subject, board, paper_code
  )
  values (
    v_student_id, v_pack.id, 'paid_pack', 'pending', 'active',
    p_subject, p_board, p_paper_type
  )
  returning * into v_session;

  return query
  select v_session.id, v_session.funding_type,
         (v_pack.papers_remaining - 1)::integer, v_session.setup_status;
end;
$$;

comment on function public.create_paid_self_practice_session(uuid, text, text, text) is
  'Starts a paid self-practice session linked to a usable paper pack; consumption happens on setup success (design/11 §10). Service-role only; the caller passes a JWT-verified student id.';

-- ---------------------------------------------------------------------------
-- 5c. student_record_self_practice_material — record an uploaded PDF path.
-- Mirrors teacher_record_assignment_material (migration 018): ownership +
-- pending-state + server-derived prefix check, FOR UPDATE, set qp/ms path.
-- ---------------------------------------------------------------------------

create or replace function public.student_record_self_practice_material(
  p_session_id uuid,
  p_file_kind text,
  p_storage_path text
)
returns table (
  session_id uuid,
  file_kind text,
  storage_path text,
  status text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_id uuid;
  v_session public.self_practice_sessions%rowtype;
  v_expected_prefix text;
begin
  v_student_id := private.current_student_id();
  if v_student_id is null then
    raise exception 'student is not authorized'
      using errcode = '42501';
  end if;

  if p_file_kind not in ('question_paper', 'mark_scheme') then
    raise exception 'invalid file_kind'
      using errcode = '22023';
  end if;

  v_expected_prefix :=
    'students/' || v_student_id::text || '/self-practice/' || p_session_id::text || '/';

  if p_storage_path is null
     or left(p_storage_path, length(v_expected_prefix)) <> v_expected_prefix then
    raise exception 'storage path prefix mismatch'
      using errcode = '42501';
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

  if v_session.setup_status <> 'pending' then
    raise exception 'SESSION_NOT_PENDING'
      using errcode = 'P3503';
  end if;

  if p_file_kind = 'question_paper' then
    update public.self_practice_sessions as sps
    set qp_storage_path = p_storage_path,
        updated_at = now()
    where sps.id = p_session_id;
  else
    update public.self_practice_sessions as sps
    set ms_storage_path = p_storage_path,
        updated_at = now()
    where sps.id = p_session_id;
  end if;

  return query
  select p_session_id, p_file_kind, p_storage_path, 'uploaded'::text;
end;
$$;

comment on function public.student_record_self_practice_material(uuid, text, text) is
  'Records a server-derived storage path on an owned pending self-practice session before signed upload.';

-- ---------------------------------------------------------------------------
-- 5d. student_start_self_practice_setup — enqueue the extraction job.
-- Requires both materials recorded and the session still pending. The presence
-- of uploaded bytes is verified by the caller (web handler) before enqueue.
-- ---------------------------------------------------------------------------

create or replace function public.student_start_self_practice_setup(
  p_session_id uuid
)
returns table (
  session_id uuid,
  setup_status text,
  pgmq_msg_id bigint
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_id uuid;
  v_session public.self_practice_sessions%rowtype;
  v_msg_id bigint;
begin
  v_student_id := private.current_student_id();
  if v_student_id is null then
    raise exception 'student is not authorized'
      using errcode = '42501';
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

  if v_session.qp_storage_path is null or v_session.ms_storage_path is null then
    raise exception 'MATERIALS_INCOMPLETE'
      using errcode = 'P3507';
  end if;

  if v_session.setup_status <> 'pending' then
    raise exception 'SESSION_NOT_PENDING'
      using errcode = 'P3503';
  end if;

  select *
    into v_msg_id
  from pgmq.send(
    'self_practice_setup',
    jsonb_build_object(
      'session_id', p_session_id,
      'student_id', v_student_id,
      'funding_type', v_session.funding_type
    )
  );

  return query
  select p_session_id, v_session.setup_status, v_msg_id;
end;
$$;

comment on function public.student_start_self_practice_setup(uuid) is
  'Enqueues the self-practice extraction job for an owned, fully-uploaded, pending session.';

-- ---------------------------------------------------------------------------
-- 5e. complete_self_practice_setup — worker success path (service-only).
-- Consumes one pack paper FOR UPDATE (paid only), persists extracted questions
-- + file metadata, marks setup_complete. Idempotent: a re-run on an already
-- completed session is a no-op (does NOT double-consume). A paid session whose
-- pack is exhausted (concurrent oversell) raises P3506 so the worker fails it.
-- ---------------------------------------------------------------------------

create or replace function public.complete_self_practice_setup(
  p_session_id uuid,
  p_extracted_questions jsonb,
  p_grading_snapshot jsonb,
  p_qp_meta jsonb default '{}'::jsonb,
  p_ms_meta jsonb default '{}'::jsonb
)
returns table (
  session_id uuid,
  setup_status text,
  papers_remaining_after integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.self_practice_sessions%rowtype;
  v_pack public.paper_packs%rowtype;
  v_remaining_after integer;
begin
  select sps.*
    into v_session
  from public.self_practice_sessions as sps
  where sps.id = p_session_id
  for update;

  if not found then
    raise exception 'SELF_PRACTICE_SESSION_NOT_FOUND'
      using errcode = 'P3504';
  end if;

  -- Idempotent replay: already completed -> no-op, no double consume.
  if v_session.setup_status = 'setup_complete' then
    return query
    select v_session.id, v_session.setup_status, null::integer;
    return;
  end if;

  if v_session.setup_status <> 'pending' then
    raise exception 'SESSION_NOT_PENDING'
      using errcode = 'P3503';
  end if;

  if v_session.funding_type = 'paid_pack' then
    select p.*
      into v_pack
    from public.paper_packs as p
    where p.id = v_session.paper_pack_id
    for update;

    if not found then
      raise exception 'SELF_PRACTICE_SESSION_NOT_FOUND'
        using errcode = 'P3504';
    end if;

    if v_pack.papers_remaining <= 0 then
      raise exception 'PACK_EXHAUSTED'
        using errcode = 'P3506';
    end if;

    v_remaining_after := v_pack.papers_remaining - 1;

    update public.paper_packs as p
    set papers_remaining = v_remaining_after,
        status = case when v_remaining_after = 0 then 'exhausted' else p.status end,
        updated_at = now()
    where p.id = v_pack.id;
  end if;

  update public.self_practice_sessions as sps
  set extracted_questions = coalesce(p_extracted_questions, '[]'::jsonb),
      qp_file_size_bytes = nullif(p_qp_meta ->> 'file_size_bytes', '')::integer,
      qp_sha256 = nullif(p_qp_meta ->> 'sha256', ''),
      ms_file_size_bytes = nullif(p_ms_meta ->> 'file_size_bytes', '')::integer,
      ms_sha256 = nullif(p_ms_meta ->> 'sha256', ''),
      setup_status = 'setup_complete',
      setup_error = null,
      setup_completed_at = now(),
      updated_at = now()
  where sps.id = p_session_id;

  -- Service-only grading snapshot (mark schemes). Upsert so a retried complete
  -- on a still-pending session refreshes rather than conflicting.
  insert into public.self_practice_grading_snapshots (
    self_practice_session_id, per_question
  )
  values (p_session_id, coalesce(p_grading_snapshot, '[]'::jsonb))
  on conflict (self_practice_session_id)
  do update set per_question = excluded.per_question;

  return query
  select p_session_id, 'setup_complete'::text, v_remaining_after;
end;
$$;

comment on function public.complete_self_practice_setup(uuid, jsonb, jsonb, jsonb, jsonb) is
  'Worker success path: consumes one paper pack paper (paid), persists student-safe extracted questions + a service-only grading snapshot; idempotent on replay.';

-- ---------------------------------------------------------------------------
-- 5f. fail_self_practice_setup — worker failure path (service-only).
-- Marks setup_failed from pending. No pack decrement, no has_used_trial reset
-- (a failed trial is not refunded — admin restoration only, design/11 §10).
-- ---------------------------------------------------------------------------

create or replace function public.fail_self_practice_setup(
  p_session_id uuid,
  p_error jsonb default '{}'::jsonb
)
returns table (
  session_id uuid,
  setup_status text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.self_practice_sessions%rowtype;
begin
  select sps.*
    into v_session
  from public.self_practice_sessions as sps
  where sps.id = p_session_id
  for update;

  if not found then
    raise exception 'SELF_PRACTICE_SESSION_NOT_FOUND'
      using errcode = 'P3504';
  end if;

  -- Only a pending session transitions to failed; a completed session is left
  -- untouched (idempotent against a late failure after a successful retry).
  if v_session.setup_status = 'pending' then
    update public.self_practice_sessions as sps
    set setup_status = 'setup_failed',
        setup_error = coalesce(p_error, '{}'::jsonb),
        updated_at = now()
    where sps.id = p_session_id;
  end if;

  return query
  select p_session_id,
         (case when v_session.setup_status = 'pending' then 'setup_failed'
               else v_session.setup_status end)::text;
end;
$$;

comment on function public.fail_self_practice_setup(uuid, jsonb) is
  'Worker failure path: marks a pending self-practice session setup_failed without consuming a pack or resetting has_used_trial.';

-- ---------------------------------------------------------------------------
-- Grants. Student-callable RPCs: authenticated + service_role. Worker-only
-- RPCs (complete / fail): service_role only.
-- ---------------------------------------------------------------------------

revoke all on function public.create_trial_self_practice_session(uuid, text, text, text)
  from public, anon, authenticated;
revoke all on function public.create_paid_self_practice_session(uuid, text, text, text)
  from public, anon, authenticated;
revoke all on function public.student_record_self_practice_material(uuid, text, text)
  from public, anon;
revoke all on function public.student_start_self_practice_setup(uuid)
  from public, anon;
revoke all on function public.complete_self_practice_setup(uuid, jsonb, jsonb, jsonb, jsonb)
  from public, anon, authenticated;
revoke all on function public.fail_self_practice_setup(uuid, jsonb)
  from public, anon, authenticated;

grant execute on function public.create_trial_self_practice_session(uuid, text, text, text)
  to service_role;
grant execute on function public.create_paid_self_practice_session(uuid, text, text, text)
  to service_role;
grant execute on function public.student_record_self_practice_material(uuid, text, text)
  to authenticated, service_role;
grant execute on function public.student_start_self_practice_setup(uuid)
  to authenticated, service_role;
grant execute on function public.complete_self_practice_setup(uuid, jsonb, jsonb, jsonb, jsonb)
  to service_role;
grant execute on function public.fail_self_practice_setup(uuid, jsonb)
  to service_role;
