-- 014_signup_identity_rpc.sql
-- Block 13: service-role-only atomic identity/profile creation for signup APIs.

create or replace function public.create_signup_identity(
  p_auth_user_id uuid,
  p_role text,
  p_full_name text,
  p_email text
)
returns table(profile_id uuid, role text, email text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_role text := lower(trim(p_role));
  v_full_name text := trim(p_full_name);
  v_email text := lower(trim(p_email));
begin
  if v_role not in ('teacher', 'student') then
    raise exception 'unsupported signup role'
      using errcode = '22023';
  end if;

  if v_full_name = '' or v_email = '' then
    raise exception 'signup identity requires full name and email'
      using errcode = '22023';
  end if;

  if not exists (
    select 1
    from auth.users
    where auth.users.id = p_auth_user_id
  ) then
    raise exception 'auth user does not exist'
      using errcode = '23503';
  end if;

  if exists (
    select 1
    from public.auth_user_roles
    where public.auth_user_roles.auth_user_id = p_auth_user_id
  ) then
    raise exception 'auth user already has a role'
      using errcode = '23505';
  end if;

  if exists (
    select 1
    from public.teachers
    where lower(public.teachers.email) = v_email
  )
  or exists (
    select 1
    from public.students
    where lower(public.students.email) = v_email
  )
  or exists (
    select 1
    from public.admin_users
    where lower(public.admin_users.email) = v_email
  ) then
    raise exception 'email already registered'
      using errcode = '23505';
  end if;

  insert into public.auth_user_roles (auth_user_id, role)
  values (p_auth_user_id, v_role);

  if v_role = 'teacher' then
    insert into public.teachers (
      auth_user_id,
      full_name,
      email,
      account_status
    )
    values (
      p_auth_user_id,
      v_full_name,
      v_email,
      'active'
    )
    returning public.teachers.id into v_profile_id;
  else
    insert into public.students (
      auth_user_id,
      full_name,
      email,
      account_status,
      has_used_trial
    )
    values (
      p_auth_user_id,
      v_full_name,
      v_email,
      'active',
      false
    )
    returning public.students.id into v_profile_id;
  end if;

  return query select v_profile_id, v_role, v_email;
end;
$$;

comment on function public.create_signup_identity(uuid, text, text, text) is
  'Block 13 signup RPC: service-role-only atomic auth_user_roles plus teacher/student profile creation.';

revoke all on function public.create_signup_identity(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.create_signup_identity(uuid, text, text, text) to service_role;
