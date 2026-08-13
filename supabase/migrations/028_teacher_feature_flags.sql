-- 028_teacher_feature_flags.sql
-- Block 36: per-teacher feature flags (canary rollout gate for the real grader).
-- One row per (teacher_id, flag_key). Block 36 uses flag_key = 'real_grading';
-- the worker reads it through isRealGradingEnabledFor(). An admin write path can
-- come later (Block 39). Service/worker read this table; no authenticated/anon
-- access (service_role bypasses RLS), so RLS is enabled with no policies.

create table public.teacher_feature_flags (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teachers (id) on delete restrict,
  flag_key text not null,
  enabled boolean not null default false,
  updated_by_admin_user_id uuid references public.admin_users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint teacher_feature_flags_unique unique (teacher_id, flag_key)
);

comment on table public.teacher_feature_flags is
  'Block 36: per-teacher feature flags (e.g. real_grading canary). Service-only; read by the grading worker. The (teacher_id, flag_key) unique constraint also serves the worker lookup index.';
comment on column public.teacher_feature_flags.flag_key is
  'Feature key, e.g. real_grading. One row per (teacher_id, flag_key).';

create trigger set_updated_at
  before update on public.teacher_feature_flags
  for each row execute function public.set_updated_at();

-- Service-only: service_role bypasses RLS, so enabling RLS with NO authenticated
-- or anon policies denies all client-side access while keeping the worker read.
alter table public.teacher_feature_flags enable row level security;
