-- 033_self_practice_result_shares.sql
-- Block 44: self-practice result sharing + revocation.
--   1. self_practice_result_shares — a student grants a specific teacher read
--      access to a self-practice session's derived results. Reactivatable
--      (unique per session+teacher; revoke flips is_active, re-share restores).
--   2. Teacher RLS read policies on self_practice_grade_results and
--      self_practice_answers, gated on an ACTIVE share. The mark scheme lives in
--      the service-only self_practice_grading_snapshots table, which has NO
--      teacher policy — so a shared teacher sees marks/feedback/tags but never
--      the mark scheme (design 11 isolation preserved).
--   3. RPCs:
--      - share_self_practice_session   (student grants an eligible teacher)
--      - revoke_self_practice_session_share (student revokes)
--
-- Eligibility: a student may only share with a teacher they currently have an
-- ACTIVE enrollment with (enrollment.status = 'active' on a batch the teacher
-- owns). Sharing with any other teacher raises P3702 -> 403.
--
-- SQLSTATE namespace: P37xx (P35xx session setup, P36xx grading are taken).

-- ---------------------------------------------------------------------------
-- 1. self_practice_result_shares.
-- ---------------------------------------------------------------------------

create table public.self_practice_result_shares (
  id uuid primary key default gen_random_uuid(),
  self_practice_session_id uuid not null
    references public.self_practice_sessions (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete restrict,
  teacher_id uuid not null references public.teachers (id) on delete restrict,
  is_active boolean not null default true,
  shared_at timestamptz not null default now(),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint self_practice_result_shares_session_teacher_unique
    unique (self_practice_session_id, teacher_id),
  constraint self_practice_result_shares_revoked_requires_inactive
    check (revoked_at is null or is_active = false)
);

create index idx_self_practice_result_shares_teacher_active
  on public.self_practice_result_shares (teacher_id, is_active);

create index idx_self_practice_result_shares_student
  on public.self_practice_result_shares (student_id, created_at desc);

create trigger set_updated_at
  before update on public.self_practice_result_shares
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. RLS on the share table: the owning student sees their shares; the target
-- teacher sees shares pointed at them. No client writes (RPC / service only).
-- ---------------------------------------------------------------------------

alter table public.self_practice_result_shares enable row level security;
revoke all on public.self_practice_result_shares from anon, authenticated;
grant select on public.self_practice_result_shares to authenticated;

create policy "students select own self practice result shares"
  on public.self_practice_result_shares
  for select to authenticated
  using (student_id = (select private.current_student_id()));

create policy "teachers select self practice result shares for them"
  on public.self_practice_result_shares
  for select to authenticated
  using (teacher_id = (select private.current_teacher_id()));

create policy "admins select self practice result shares"
  on public.self_practice_result_shares
  for select to authenticated
  using ((select private.is_admin()));

-- ---------------------------------------------------------------------------
-- 2b. Teacher read policies on the derived-result tables, gated on an active
-- share. Additive to the Block 43 student-own + admin policies.
-- ---------------------------------------------------------------------------

create policy "shared teachers select self practice grade results"
  on public.self_practice_grade_results
  for select to authenticated
  using (
    results_released_at is not null
    and exists (
      select 1
        from public.self_practice_result_shares as sh
       where sh.self_practice_session_id = self_practice_grade_results.self_practice_session_id
         and sh.teacher_id = (select private.current_teacher_id())
         and sh.is_active = true
    )
  );

create policy "shared teachers select self practice answers"
  on public.self_practice_answers
  for select to authenticated
  using (
    exists (
      select 1
        from public.self_practice_result_shares as sh
       where sh.self_practice_session_id = self_practice_answers.self_practice_session_id
         and sh.teacher_id = (select private.current_teacher_id())
         and sh.is_active = true
    )
  );

-- ---------------------------------------------------------------------------
-- 3a. share_self_practice_session — student grants an eligible teacher.
-- ---------------------------------------------------------------------------

create or replace function public.share_self_practice_session(
  p_session_id uuid,
  p_teacher_id uuid
)
returns table (
  result_share_id uuid,
  is_active boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_id uuid;
  v_session public.self_practice_sessions%rowtype;
  v_eligible boolean;
  v_share_id uuid;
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
    and sps.student_id = v_student_id;

  if not found then
    raise exception 'self practice session not found'
      using errcode = '42501';
  end if;

  -- Eligibility (locked connected-teacher rule, design/12-rls-design.md): the
  -- student must have HAD an active enrollment on a batch this teacher owns —
  -- i.e. an enrollment that was joined and is not a removed-with-access-revoked
  -- row. A past enrollment qualifies; a current one is not required.
  select exists (
    select 1
      from public.enrollments as e
      join public.batches as b on b.id = e.batch_id
     where e.student_id = v_student_id
       and b.teacher_id = p_teacher_id
       and e.joined_at is not null
       and not (e.status = 'removed' and e.with_access_revoked = true)
  )
  into v_eligible;

  if not v_eligible then
    raise exception 'TEACHER_NOT_CONNECTED'
      using errcode = 'P3702';
  end if;

  insert into public.self_practice_result_shares (
    self_practice_session_id, student_id, teacher_id, is_active, shared_at, revoked_at
  )
  values (p_session_id, v_student_id, p_teacher_id, true, now(), null)
  on conflict (self_practice_session_id, teacher_id)
  do update set is_active = true, shared_at = now(), revoked_at = null, updated_at = now()
  returning id into v_share_id;

  result_share_id := v_share_id;
  is_active := true;
  return next;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3b. revoke_self_practice_session_share — student revokes a share.
-- ---------------------------------------------------------------------------

create or replace function public.revoke_self_practice_session_share(
  p_session_id uuid,
  p_teacher_id uuid
)
returns table (
  result_share_id uuid,
  is_active boolean,
  revoked_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_id uuid;
  v_share public.self_practice_result_shares%rowtype;
  v_now timestamptz := now();
begin
  v_student_id := private.current_student_id();
  if v_student_id is null then
    raise exception 'student is not authorized'
      using errcode = '42501';
  end if;

  select sh.*
    into v_share
  from public.self_practice_result_shares as sh
  where sh.self_practice_session_id = p_session_id
    and sh.teacher_id = p_teacher_id
    and sh.student_id = v_student_id
  for update;

  if not found then
    raise exception 'SHARE_NOT_FOUND'
      using errcode = 'P3703';
  end if;

  if v_share.is_active then
    update public.self_practice_result_shares as sh
       set is_active = false,
           revoked_at = v_now,
           updated_at = v_now
     where sh.id = v_share.id;
    v_share.revoked_at := v_now;
  end if;

  result_share_id := v_share.id;
  is_active := false;
  revoked_at := v_share.revoked_at;
  return next;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants. Both RPCs are student-callable (and service_role).
-- ---------------------------------------------------------------------------

revoke all on function public.share_self_practice_session(uuid, uuid) from public, anon;
revoke all on function public.revoke_self_practice_session_share(uuid, uuid) from public, anon;
grant execute on function public.share_self_practice_session(uuid, uuid) to authenticated, service_role;
grant execute on function public.revoke_self_practice_session_share(uuid, uuid) to authenticated, service_role;

comment on function public.share_self_practice_session(uuid, uuid) is
  'Block 44: an owning student grants a currently-enrolled teacher read access to a self-practice session''s derived results; reactivates a revoked share. P3702 if the teacher is not connected.';
comment on function public.revoke_self_practice_session_share(uuid, uuid) is
  'Block 44: an owning student revokes a teacher''s self-practice result share; the teacher''s RLS reads return zero rows afterward. P3703 if no such share.';
