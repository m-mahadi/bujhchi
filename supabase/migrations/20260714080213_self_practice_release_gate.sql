-- A single release switch for the student self-practice surface. It defaults
-- closed so beta students see an honest Coming Soon screen until an admin
-- explicitly opens it. Reads and writes stay server-side.

create table public.platform_settings (
  id uuid primary key default '00000000-0000-0000-0000-000000000001'::uuid,
  self_practice_enabled boolean not null default false,
  updated_by_admin_user_id uuid references public.admin_users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint platform_settings_singleton
    check (id = '00000000-0000-0000-0000-000000000001'::uuid)
);

create trigger set_updated_at
  before update on public.platform_settings
  for each row execute function public.set_updated_at();

alter table public.platform_settings enable row level security;
revoke all on table public.platform_settings from public, anon, authenticated;

insert into public.platform_settings (id, self_practice_enabled)
values ('00000000-0000-0000-0000-000000000001'::uuid, false);

create or replace function public.admin_set_self_practice_enabled(
  p_admin_user_id uuid,
  p_enabled boolean
)
returns table (
  setting_id uuid,
  self_practice_enabled boolean,
  audit_log_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_setting_id uuid;
  v_enabled boolean;
  v_audit_id uuid;
begin
  if not exists (
    select 1
    from public.admin_users a
    where a.id = p_admin_user_id
      and a.status = 'active'
  ) then
    raise exception 'ADMIN_NOT_ACTIVE' using errcode = 'P6001';
  end if;

  update public.platform_settings
  set self_practice_enabled = coalesce(p_enabled, false),
      updated_by_admin_user_id = p_admin_user_id
  where id = '00000000-0000-0000-0000-000000000001'::uuid
  returning id, platform_settings.self_practice_enabled
    into v_setting_id, v_enabled;

  insert into public.admin_audit_logs (
    admin_user_id,
    action_type,
    target_entity_type,
    target_entity_id,
    metadata
  )
  values (
    p_admin_user_id,
    'self_practice_release_set',
    'platform_settings',
    v_setting_id,
    jsonb_build_object('enabled', v_enabled)
  )
  returning id into v_audit_id;

  setting_id := v_setting_id;
  self_practice_enabled := v_enabled;
  audit_log_id := v_audit_id;
  return next;
end;
$$;

revoke all on function public.admin_set_self_practice_enabled(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.admin_set_self_practice_enabled(uuid, boolean)
  to service_role;

comment on table public.platform_settings is
  'Server-owned singleton release settings. Self-practice defaults closed for controlled beta rollout.';
comment on function public.admin_set_self_practice_enabled(uuid, boolean) is
  'Service-only admin mutation that changes the self-practice release gate and writes its audit row atomically.';
