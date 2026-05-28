-- 001_identity.sql
-- Block 08: Identity tables - auth_user_roles, teachers, students, admin_users
-- Depends on: Supabase Auth (auth.users must exist)

-- Reusable updated_at trigger function.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

comment on function public.set_updated_at() is
  'Trigger function: sets updated_at to now() on every UPDATE.';

create table public.auth_user_roles (
  auth_user_id uuid primary key references auth.users (id) on delete restrict,
  role text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint auth_user_roles_role_check
    check (role in ('teacher', 'student', 'admin'))
);

comment on table public.auth_user_roles is
  'Role registry: one row per auth.users identity. V1 service flows must preserve the single-role-per-identity rule.';
comment on column public.auth_user_roles.role is
  'Allowed values: teacher, student, admin. One row per auth.users identity.';

create trigger set_updated_at
  before update on public.auth_user_roles
  for each row execute function public.set_updated_at();

create table public.teachers (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique not null references auth.users (id) on delete restrict,
  full_name text not null,
  email text not null,
  phone text,
  account_status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint teachers_account_status_check
    check (account_status in ('active', 'suspended')),
  constraint teachers_email_unique
    unique (email)
);

comment on table public.teachers is
  'Teacher/tutor account. July 2026 buyer and primary operator.';
comment on column public.teachers.email is
  'Denormalized from auth.users for display and search. Must stay in sync.';
comment on column public.teachers.account_status is
  'active or suspended. Suspended teachers lose app access without deleting data.';

create trigger set_updated_at
  before update on public.teachers
  for each row execute function public.set_updated_at();

create table public.students (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique not null references auth.users (id) on delete restrict,
  full_name text not null,
  email text not null,
  phone text,
  account_status text not null default 'active',
  has_used_trial boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint students_account_status_check
    check (account_status in ('active', 'suspended')),
  constraint students_email_unique
    unique (email)
);

comment on table public.students is
  'Global student account. A student can join many teachers batches.';
comment on column public.students.has_used_trial is
  '[AUG-15] One lifetime two-question self-practice trial.';

create trigger set_updated_at
  before update on public.students
  for each row execute function public.set_updated_at();

create table public.admin_users (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique not null references auth.users (id) on delete restrict,
  full_name text not null,
  email text not null,
  status text not null default 'active',
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint admin_users_status_check
    check (status in ('active', 'revoked')),
  constraint admin_users_revoked_requires_revoked_at
    check (
      status <> 'revoked'
      or revoked_at is not null
    ),
  constraint admin_users_email_unique
    unique (email)
);

comment on table public.admin_users is
  'Internal operator accounts. Rows must not be deleted (admin_audit_logs FK is RESTRICT). Revoke by setting status to revoked.';

create trigger set_updated_at
  before update on public.admin_users
  for each row execute function public.set_updated_at();
