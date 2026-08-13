-- 007_admin_and_notify.sql
-- Block 09: in-app notifications, admin audit, push tokens, request idempotency cache

create or replace function public.jsonb_has_only_keys(
  p_payload jsonb,
  p_allowed_keys text[]
)
returns boolean
language sql
immutable
as $$
  select coalesce(
    (
      select bool_and(key = any (p_allowed_keys))
      from jsonb_object_keys(coalesce(p_payload, '{}'::jsonb)) as key
    ),
    true
  );
$$;

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  user_type text not null,
  type text not null,
  title text not null,
  body text,
  entity_type text,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now(),

  constraint notifications_user_type_check
    check (user_type in ('teacher', 'student', 'admin')),
  constraint notifications_metadata_allowlist
    check (
      public.jsonb_has_only_keys(
        metadata,
        array['type', 'target_table', 'target_id', 'secondary_target_id']
      )
    )
);

create index idx_notifications_user_id_read_at_created_at
  on public.notifications (user_id, read_at, created_at desc);

create index idx_notifications_entity_type_entity_id
  on public.notifications (entity_type, entity_id);

create table public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  admin_user_id uuid references public.admin_users (id) on delete restrict,
  action_type text not null,
  target_entity_type text,
  target_entity_id uuid,
  notes text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index idx_admin_audit_logs_admin_user_id_created_at
  on public.admin_audit_logs (admin_user_id, created_at desc);

create index idx_admin_audit_logs_target_entity_type_target_entity_id
  on public.admin_audit_logs (target_entity_type, target_entity_id);

-- admin_audit_logs is append-only per 12-rls-design.md line 1964 and
-- block-09 mini-spec critical invariants. The trigger must block both
-- UPDATE and DELETE to keep the security audit trail tamper-evident.
create trigger prevent_admin_audit_logs_update_delete
  before update or delete on public.admin_audit_logs
  for each row execute function public.prevent_update_delete();

create table public.push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  expo_push_token text not null,
  platform text not null,
  app_version text not null,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint push_tokens_user_token_unique
    unique (user_id, expo_push_token),
  constraint push_tokens_platform_check
    check (platform in ('android', 'ios'))
);

create index idx_push_tokens_user_id_last_seen_at
  on public.push_tokens (user_id, last_seen_at desc);

create trigger set_updated_at
  before update on public.push_tokens
  for each row execute function public.set_updated_at();

create table public.idempotency_keys (
  scope text not null,
  idempotency_key text not null,
  request_hash text not null,
  response_status integer,
  response_body jsonb,
  resource_type text,
  resource_id uuid,
  status text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,

  constraint idempotency_keys_pkey
    primary key (scope, idempotency_key),
  constraint idempotency_keys_status_check
    check (status in ('in_flight', 'succeeded', 'failed')),
  constraint idempotency_keys_expires_after_created
    check (expires_at > created_at)
);

create index idx_idempotency_keys_expires_at
  on public.idempotency_keys (expires_at);
