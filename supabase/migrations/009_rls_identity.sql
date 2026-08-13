-- 009_rls_identity.sql
-- Block 10: RLS helpers and policies for identity tables.

create schema if not exists private;

revoke all on schema private from public;
revoke all on schema private from anon;
grant usage on schema private to authenticated;
grant usage on schema private to service_role;

create or replace function private.current_teacher_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select public.teachers.id
  from public.teachers
  where public.teachers.auth_user_id = auth.uid()
    and public.teachers.account_status = 'active'
    and exists (
      select 1
      from public.auth_user_roles
      where public.auth_user_roles.auth_user_id = auth.uid()
        and public.auth_user_roles.role = 'teacher'
    )
  limit 1
$$;

comment on function private.current_teacher_id() is
  'Returns the active teacher profile id for auth.uid(); suspended/non-teacher callers get NULL.';

create or replace function private.current_student_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select public.students.id
  from public.students
  where public.students.auth_user_id = auth.uid()
    and public.students.account_status = 'active'
    and exists (
      select 1
      from public.auth_user_roles
      where public.auth_user_roles.auth_user_id = auth.uid()
        and public.auth_user_roles.role = 'student'
    )
  limit 1
$$;

comment on function private.current_student_id() is
  'Returns the active student profile id for auth.uid(); suspended/non-student callers get NULL.';

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.admin_users
    where public.admin_users.auth_user_id = auth.uid()
      and public.admin_users.status = 'active'
      and public.admin_users.revoked_at is null
      and exists (
        select 1
        from public.auth_user_roles
        where public.auth_user_roles.auth_user_id = auth.uid()
          and public.auth_user_roles.role = 'admin'
      )
  )
$$;

comment on function private.is_admin() is
  'Returns true only for active admin users. Do not call from admin_users policies.';

create or replace function private.current_active_auth_uid()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid()
  where exists (
    select 1
    from public.teachers
    where public.teachers.auth_user_id = auth.uid()
      and public.teachers.account_status = 'active'
      and exists (
        select 1
        from public.auth_user_roles
        where public.auth_user_roles.auth_user_id = auth.uid()
          and public.auth_user_roles.role = 'teacher'
      )
  )
  or exists (
    select 1
    from public.students
    where public.students.auth_user_id = auth.uid()
      and public.students.account_status = 'active'
      and exists (
        select 1
        from public.auth_user_roles
        where public.auth_user_roles.auth_user_id = auth.uid()
          and public.auth_user_roles.role = 'student'
      )
  )
  or exists (
    select 1
    from public.admin_users
    where public.admin_users.auth_user_id = auth.uid()
      and public.admin_users.status = 'active'
      and public.admin_users.revoked_at is null
      and exists (
        select 1
        from public.auth_user_roles
        where public.auth_user_roles.auth_user_id = auth.uid()
          and public.auth_user_roles.role = 'admin'
      )
  )
$$;

comment on function private.current_active_auth_uid() is
  'Returns auth.uid() only when the caller maps to an active teacher, student, or admin profile.';

create or replace function private.auth_user_has_role(p_role text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.auth_user_roles
    where public.auth_user_roles.auth_user_id = auth.uid()
      and public.auth_user_roles.role = p_role
  )
$$;

comment on function private.auth_user_has_role(text) is
  'Returns true when auth.uid() has the requested role row. Used by profile INSERT policies before an active profile exists.';

create or replace function private.teacher_has_active_plan(p_teacher_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.teacher_plan_periods
    where public.teacher_plan_periods.teacher_id = p_teacher_id
      and public.teacher_plan_periods.status = 'active'
      and public.teacher_plan_periods.started_at <= now()
      and public.teacher_plan_periods.expires_at > now()
  )
$$;

comment on function private.teacher_has_active_plan(uuid) is
  'True only when the teacher has a current active plan period. Used for owner-scoped classroom writes.';

create or replace function private.require_matching_auth_user_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  expected_role text;
begin
  expected_role := case tg_table_name
    when 'teachers' then 'teacher'
    when 'students' then 'student'
    when 'admin_users' then 'admin'
    else null
  end;

  if expected_role is null then
    raise exception 'unsupported profile table for role check: %', tg_table_name
      using errcode = '23514';
  end if;

  if not exists (
    select 1
    from public.auth_user_roles
    where public.auth_user_roles.auth_user_id = new.auth_user_id
      and public.auth_user_roles.role = expected_role
  ) then
    raise exception 'matching auth_user_roles row is required for %', tg_table_name
      using errcode = '23514';
  end if;

  return new;
end;
$$;

comment on function private.require_matching_auth_user_role() is
  'Profile-table invariant: every teacher/student/admin profile must have a matching auth_user_roles row.';

create or replace function private.enforce_teacher_profile_client_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() = 'service_role' then
    return new;
  end if;

  if new.id <> old.id
    or new.auth_user_id <> old.auth_user_id
    or new.email <> old.email
    or new.account_status <> old.account_status
    or new.created_at <> old.created_at
    or new.updated_at is distinct from old.updated_at
  then
    raise exception 'teacher system fields are service-only'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create or replace function private.enforce_student_profile_client_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() = 'service_role' then
    return new;
  end if;

  if new.id <> old.id
    or new.auth_user_id <> old.auth_user_id
    or new.email <> old.email
    or new.account_status <> old.account_status
    or new.has_used_trial <> old.has_used_trial
    or new.created_at <> old.created_at
    or new.updated_at is distinct from old.updated_at
  then
    raise exception 'student system fields are service-only'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create or replace function private.enforce_admin_profile_client_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() = 'service_role' then
    return new;
  end if;

  if new.id <> old.id
    or new.auth_user_id <> old.auth_user_id
    or new.email <> old.email
    or new.status <> old.status
    or new.revoked_at is distinct from old.revoked_at
    or new.created_at <> old.created_at
    or new.updated_at is distinct from old.updated_at
  then
    raise exception 'admin system fields are service-only'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists require_matching_auth_user_role on public.teachers;
create trigger require_matching_auth_user_role
  before insert or update of auth_user_id on public.teachers
  for each row execute function private.require_matching_auth_user_role();

drop trigger if exists require_matching_auth_user_role on public.students;
create trigger require_matching_auth_user_role
  before insert or update of auth_user_id on public.students
  for each row execute function private.require_matching_auth_user_role();

drop trigger if exists require_matching_auth_user_role on public.admin_users;
create trigger require_matching_auth_user_role
  before insert or update of auth_user_id on public.admin_users
  for each row execute function private.require_matching_auth_user_role();

drop trigger if exists a_enforce_teacher_profile_client_update on public.teachers;
create trigger a_enforce_teacher_profile_client_update
  before update on public.teachers
  for each row execute function private.enforce_teacher_profile_client_update();

drop trigger if exists a_enforce_student_profile_client_update on public.students;
create trigger a_enforce_student_profile_client_update
  before update on public.students
  for each row execute function private.enforce_student_profile_client_update();

drop trigger if exists a_enforce_admin_profile_client_update on public.admin_users;
create trigger a_enforce_admin_profile_client_update
  before update on public.admin_users
  for each row execute function private.enforce_admin_profile_client_update();

revoke all on function private.current_teacher_id() from public, anon;
revoke all on function private.current_student_id() from public, anon;
revoke all on function private.is_admin() from public, anon;
revoke all on function private.current_active_auth_uid() from public, anon;
revoke all on function private.auth_user_has_role(text) from public, anon;
revoke all on function private.teacher_has_active_plan(uuid) from public, anon;
revoke all on function private.require_matching_auth_user_role() from public, anon;
revoke all on function private.enforce_teacher_profile_client_update() from public, anon;
revoke all on function private.enforce_student_profile_client_update() from public, anon;
revoke all on function private.enforce_admin_profile_client_update() from public, anon;

grant execute on function private.current_teacher_id() to authenticated, service_role;
grant execute on function private.current_student_id() to authenticated, service_role;
grant execute on function private.is_admin() to authenticated, service_role;
grant execute on function private.current_active_auth_uid() to authenticated, service_role;
grant execute on function private.auth_user_has_role(text) to authenticated, service_role;
grant execute on function private.teacher_has_active_plan(uuid) to authenticated, service_role;

alter table public.auth_user_roles enable row level security;
alter table public.teachers enable row level security;
alter table public.students enable row level security;
alter table public.admin_users enable row level security;

revoke all on public.auth_user_roles from anon, authenticated;
revoke all on public.teachers from anon, authenticated;
revoke all on public.students from anon, authenticated;
revoke all on public.admin_users from anon, authenticated;

grant select on public.auth_user_roles to authenticated;
grant select, insert, update on public.teachers to authenticated;
grant select, insert, update on public.students to authenticated;
grant select on public.admin_users to authenticated;

drop policy if exists "active users select own role or admins select roles" on public.auth_user_roles;
create policy "active users select own role or admins select roles"
  on public.auth_user_roles
  for select
  to authenticated
  using (
    auth_user_id = (select private.current_active_auth_uid())
    or (select private.is_admin())
  );

drop policy if exists "active teachers select own row or admins select teachers" on public.teachers;
create policy "active teachers select own row or admins select teachers"
  on public.teachers
  for select
  to authenticated
  using (
    (
      auth_user_id = auth.uid()
      and account_status = 'active'
      and (select private.auth_user_has_role('teacher'))
    )
    or (select private.is_admin())
  );

drop policy if exists "authenticated users insert own teacher profile" on public.teachers;
create policy "authenticated users insert own teacher profile"
  on public.teachers
  for insert
  to authenticated
  with check (
    auth_user_id = auth.uid()
    and account_status = 'active'
    and (select private.auth_user_has_role('teacher'))
  );

drop policy if exists "active teachers update own safe profile" on public.teachers;
create policy "active teachers update own safe profile"
  on public.teachers
  for update
  to authenticated
  using (
    auth_user_id = auth.uid()
    and account_status = 'active'
    and (select private.auth_user_has_role('teacher'))
  )
  with check (
    auth_user_id = auth.uid()
    and account_status = 'active'
    and (select private.auth_user_has_role('teacher'))
  );

drop policy if exists "active students select own row or admins select students" on public.students;
create policy "active students select own row or admins select students"
  on public.students
  for select
  to authenticated
  using (
    (
      auth_user_id = auth.uid()
      and account_status = 'active'
      and (select private.auth_user_has_role('student'))
    )
    or (select private.is_admin())
  );

drop policy if exists "authenticated users insert own student profile" on public.students;
create policy "authenticated users insert own student profile"
  on public.students
  for insert
  to authenticated
  with check (
    auth_user_id = auth.uid()
    and account_status = 'active'
    and has_used_trial = false
    and (select private.auth_user_has_role('student'))
  );

drop policy if exists "active students update own safe profile" on public.students;
create policy "active students update own safe profile"
  on public.students
  for update
  to authenticated
  using (
    auth_user_id = auth.uid()
    and account_status = 'active'
    and (select private.auth_user_has_role('student'))
  )
  with check (
    auth_user_id = auth.uid()
    and account_status = 'active'
    and (select private.auth_user_has_role('student'))
  );

drop policy if exists "active admins select own admin row" on public.admin_users;
create policy "active admins select own admin row"
  on public.admin_users
  for select
  to authenticated
  using (
    auth_user_id = auth.uid()
    and status = 'active'
    and revoked_at is null
    and (select private.auth_user_has_role('admin'))
  );
