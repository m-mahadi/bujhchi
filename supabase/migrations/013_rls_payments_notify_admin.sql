-- 013_rls_payments_notify_admin.sql
-- Block 11: RLS and invariants for billing, notifications, idempotency, and audit rows.

create or replace function private.purchase_order_belongs_to_current_user(p_purchase_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.purchase_orders
    where public.purchase_orders.id = p_purchase_order_id
      and public.purchase_orders.beneficiary_auth_user_id = (select private.current_active_auth_uid())
  )
$$;

create or replace function private.enforce_notification_client_update()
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
     or new.user_id <> old.user_id
     or new.user_type <> old.user_type
     or new.type <> old.type
     or new.title <> old.title
     or new.body is distinct from old.body
     or new.entity_type is distinct from old.entity_type
     or new.entity_id is distinct from old.entity_id
     or new.metadata is distinct from old.metadata
     or new.created_at <> old.created_at then
    raise exception 'notification payload fields are service-only'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create or replace function private.enforce_push_token_client_update()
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
     or new.user_id <> old.user_id
     or new.created_at <> old.created_at
     or new.updated_at is distinct from old.updated_at then
    raise exception 'push token identity fields are service-only'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create or replace function private.enforce_fulfillment_paid_attempt_match()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_paid_payment_attempt_id uuid;
begin
  select public.purchase_orders.paid_payment_attempt_id
    into v_paid_payment_attempt_id
    from public.purchase_orders
   where public.purchase_orders.id = new.purchase_order_id;

  if v_paid_payment_attempt_id is null then
    raise exception 'fulfillment requires a paid purchase order'
      using errcode = '23514';
  end if;

  if new.source_payment_attempt_id <> v_paid_payment_attempt_id then
    raise exception 'fulfillment source payment attempt must match paid purchase order'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists a_enforce_notification_client_update on public.notifications;
create trigger a_enforce_notification_client_update
  before update on public.notifications
  for each row execute function private.enforce_notification_client_update();

drop trigger if exists a_enforce_push_token_client_update on public.push_tokens;
create trigger a_enforce_push_token_client_update
  before update on public.push_tokens
  for each row execute function private.enforce_push_token_client_update();

drop trigger if exists a_enforce_fulfillment_paid_attempt_match on public.fulfillments;
create trigger a_enforce_fulfillment_paid_attempt_match
  before insert or update of purchase_order_id, source_payment_attempt_id
  on public.fulfillments
  for each row execute function private.enforce_fulfillment_paid_attempt_match();

revoke all on function private.purchase_order_belongs_to_current_user(uuid) from public, anon;
revoke all on function private.enforce_notification_client_update() from public, anon;
revoke all on function private.enforce_push_token_client_update() from public, anon;
revoke all on function private.enforce_fulfillment_paid_attempt_match() from public, anon;

grant execute on function private.purchase_order_belongs_to_current_user(uuid) to authenticated, service_role;

alter table public.teacher_plan_periods enable row level security;
alter table public.credit_lots enable row level security;
alter table public.credit_transactions enable row level security;
alter table public.purchase_orders enable row level security;
alter table public.payment_attempts enable row level security;
alter table public.payment_webhook_events enable row level security;
alter table public.fulfillments enable row level security;
alter table public.payment_refunds enable row level security;
alter table public.notifications enable row level security;
alter table public.push_tokens enable row level security;
alter table public.idempotency_keys enable row level security;
alter table public.admin_audit_logs enable row level security;

revoke all on public.teacher_plan_periods from anon, authenticated;
revoke all on public.credit_lots from anon, authenticated;
revoke all on public.credit_transactions from anon, authenticated;
revoke all on public.purchase_orders from anon, authenticated;
revoke all on public.payment_attempts from anon, authenticated;
revoke all on public.payment_webhook_events from anon, authenticated;
revoke all on public.fulfillments from anon, authenticated;
revoke all on public.payment_refunds from anon, authenticated;
revoke all on public.notifications from anon, authenticated;
revoke all on public.push_tokens from anon, authenticated;
revoke all on public.idempotency_keys from anon, authenticated;
revoke all on public.admin_audit_logs from anon, authenticated;

grant select on public.teacher_plan_periods to authenticated;
grant select on public.credit_lots to authenticated;
grant select on public.credit_transactions to authenticated;
grant select on public.purchase_orders to authenticated;
grant select on public.payment_attempts to authenticated;
grant select on public.fulfillments to authenticated;
grant select on public.payment_refunds to authenticated;
grant select, update on public.notifications to authenticated;
grant select, insert, update, delete on public.push_tokens to authenticated;
grant select on public.admin_audit_logs to authenticated;

drop policy if exists "teachers select own plan periods" on public.teacher_plan_periods;
create policy "teachers select own plan periods"
  on public.teacher_plan_periods
  for select
  to authenticated
  using (teacher_id = (select private.current_teacher_id()));

drop policy if exists "admins select plan periods" on public.teacher_plan_periods;
create policy "admins select plan periods"
  on public.teacher_plan_periods
  for select
  to authenticated
  using ((select private.is_admin()));

drop policy if exists "teachers select own credit lots" on public.credit_lots;
create policy "teachers select own credit lots"
  on public.credit_lots
  for select
  to authenticated
  using (teacher_id = (select private.current_teacher_id()));

drop policy if exists "admins select credit lots" on public.credit_lots;
create policy "admins select credit lots"
  on public.credit_lots
  for select
  to authenticated
  using ((select private.is_admin()));

drop policy if exists "teachers select own credit transactions" on public.credit_transactions;
create policy "teachers select own credit transactions"
  on public.credit_transactions
  for select
  to authenticated
  using (teacher_id = (select private.current_teacher_id()));

drop policy if exists "admins select credit transactions" on public.credit_transactions;
create policy "admins select credit transactions"
  on public.credit_transactions
  for select
  to authenticated
  using ((select private.is_admin()));

drop policy if exists "admins select purchase orders" on public.purchase_orders;
create policy "admins select purchase orders"
  on public.purchase_orders
  for select
  to authenticated
  using ((select private.is_admin()));

drop policy if exists "admins select payment attempts" on public.payment_attempts;
create policy "admins select payment attempts"
  on public.payment_attempts
  for select
  to authenticated
  using ((select private.is_admin()));

drop policy if exists "admins select fulfillments" on public.fulfillments;
create policy "admins select fulfillments"
  on public.fulfillments
  for select
  to authenticated
  using ((select private.is_admin()));

drop policy if exists "admins select payment refunds" on public.payment_refunds;
create policy "admins select payment refunds"
  on public.payment_refunds
  for select
  to authenticated
  using ((select private.is_admin()));

drop policy if exists "active users select own notifications" on public.notifications;
drop policy if exists "active users select own notifications or admins select notifica" on public.notifications;
create policy "active users select own notifications"
  on public.notifications
  for select
  to authenticated
  using (
    user_id = (select private.current_active_auth_uid())
    or (select private.is_admin())
  );

drop policy if exists "active users update own notification read_at" on public.notifications;
create policy "active users update own notification read_at"
  on public.notifications
  for update
  to authenticated
  using (user_id = (select private.current_active_auth_uid()))
  with check (user_id = (select private.current_active_auth_uid()));

drop policy if exists "active users select own push tokens" on public.push_tokens;
drop policy if exists "active users select own push tokens or admins select push token" on public.push_tokens;
create policy "active users select own push tokens"
  on public.push_tokens
  for select
  to authenticated
  using (
    user_id = (select private.current_active_auth_uid())
    or (select private.is_admin())
  );

drop policy if exists "active users insert own push tokens" on public.push_tokens;
create policy "active users insert own push tokens"
  on public.push_tokens
  for insert
  to authenticated
  with check (user_id = (select private.current_active_auth_uid()));

drop policy if exists "active users update own push tokens" on public.push_tokens;
create policy "active users update own push tokens"
  on public.push_tokens
  for update
  to authenticated
  using (user_id = (select private.current_active_auth_uid()))
  with check (user_id = (select private.current_active_auth_uid()));

drop policy if exists "active users delete own push tokens" on public.push_tokens;
create policy "active users delete own push tokens"
  on public.push_tokens
  for delete
  to authenticated
  using (user_id = (select private.current_active_auth_uid()));

drop policy if exists "admins select audit logs" on public.admin_audit_logs;
create policy "admins select audit logs"
  on public.admin_audit_logs
  for select
  to authenticated
  using ((select private.is_admin()));

comment on table public.payment_webhook_events is
  'Service-role-only provider webhook ledger. Block 11 grants no anon or authenticated table access.';

comment on table public.idempotency_keys is
  'Service/API-controlled idempotency cache. Block 11 grants no anon or authenticated table access.';
