-- 025_webhook_fulfillment.sql
-- Block 33: SSLCOMMERZ webhook fulfillment.
--   1. Paid-guard trigger on purchase_orders (deferred here from Block 32, D3).
--   2. public.fulfill_sslcommerz_webhook(...) — the single atomic fulfillment path.
-- No tables are created here; all target tables exist since migration 006.

-- ---------------------------------------------------------------------------
-- 1. Paid-guard trigger (defense-in-depth).
--
-- Only the payment service may transition an order to 'paid'. The fulfillment
-- RPC below is security definer (runs as its postgres owner) and the webhook
-- handler uses the service_role client, so both legitimate paths are allowed.
-- A direct write from a client role (anon/authenticated) is rejected. RLS
-- migration 013 already revokes all writes on purchase_orders from those roles,
-- so under PostgREST this trigger never sees a client row — it guarantees the
-- value transition stays service-only even if a future migration grants a write.
-- ---------------------------------------------------------------------------

create or replace function private.enforce_paid_transition_is_service_only()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'paid'
     and (tg_op = 'INSERT' or old.status is distinct from 'paid')
     and current_user in ('anon', 'authenticated')
  then
    raise exception 'purchase_orders may only be marked paid by the payment service'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists a_enforce_paid_transition_is_service_only on public.purchase_orders;
create trigger a_enforce_paid_transition_is_service_only
  before insert or update on public.purchase_orders
  for each row execute function private.enforce_paid_transition_is_service_only();

revoke all on function private.enforce_paid_transition_is_service_only() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Fulfillment RPC.
--
-- Verified-success webhook path, ALL in one transaction (this function body):
--   * audit the raw payload into payment_webhook_events
--   * purchase_orders.status -> 'paid'
--   * payment_attempts.status -> 'succeeded'
--   * fulfillments row (status 'fulfilled')
--   * teacher_plan  -> teacher_plan_periods + included credit_lots + grant txn
--     teacher_topup -> topup credit_lots + grant txn
--
-- Idempotency is at the ORDER level (fulfillments.purchase_order_id UNIQUE):
-- SSLCOMMERZ may retry with a different tran_id for the same order, so a replay
-- is detected by an existing fulfillment, not by the transaction id.
--
-- Credit/validity numbers are read from the order's item_snapshot (frozen at
-- creation in Block 32), never from live price config.
--
-- result_code: order_not_found | order_not_fulfillable | attempt_mismatch
--            | amount_mismatch | duplicate_delivery | already_fulfilled | fulfilled
-- ---------------------------------------------------------------------------

create or replace function public.fulfill_sslcommerz_webhook(
  p_order_id uuid,
  p_payment_attempt_id uuid,
  p_provider_transaction_id text,
  p_idempotency_key text,
  p_amount_paisa integer,
  p_payload jsonb
)
returns table (result_code text, fulfillment_id uuid, fulfilled_now boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.purchase_orders%rowtype;
  v_snapshot jsonb;
  v_granted_credits integer;
  v_validity_days integer;
  v_event_id uuid;
  v_plan_period_id uuid;
  v_credit_lot_id uuid;
  v_fulfillment_id uuid;
  v_existing_fulfillment uuid;
begin
  -- Lock the order for the duration of the transaction.
  select * into v_order
  from public.purchase_orders
  where id = p_order_id
  for update;

  if not found then
    return query select 'order_not_found'::text, null::uuid, false;
    return;
  end if;

  -- Order-level idempotency: a fulfillment already exists -> no-op (replay,
  -- possibly with a different tran_id). Audit the delivery and return.
  select id into v_existing_fulfillment
  from public.fulfillments
  where purchase_order_id = p_order_id;

  if v_existing_fulfillment is not null then
    insert into public.payment_webhook_events (
      provider, provider_transaction_id, idempotency_key,
      payment_attempt_id, payload, processing_status, processed_at
    )
    values (
      'sslcommerz', p_provider_transaction_id, p_idempotency_key,
      p_payment_attempt_id, p_payload, 'ignored_duplicate', now()
    )
    on conflict (provider, idempotency_key) do nothing;
    return query select 'already_fulfilled'::text, v_existing_fulfillment, false;
    return;
  end if;

  -- Order-state guard: never grant a benefit on an order that was explicitly
  -- killed. 'refunded' is already covered by the fulfillment-exists check above
  -- (a refund presupposes a fulfillment); 'cancelled' is not, so guard it here.
  -- 'pending' is the normal path; 'expired' is intentionally still honoured (a
  -- real, signed, late payment should not be silently dropped — no order-expiry
  -- cron exists, so this is defensive).
  if v_order.status in ('cancelled', 'refunded') then
    return query select 'order_not_fulfillable'::text, null::uuid, false;
    return;
  end if;

  -- Integrity: the payment attempt (value_b) must belong to this order (value_a).
  -- A real IPN may not include value_a in the signed key set, so binding the
  -- attempt to the order here defeats a value_a swap that would otherwise
  -- redirect a captured payment's fulfillment to a different same-priced order.
  if not exists (
    select 1
    from public.payment_attempts
    where id = p_payment_attempt_id
      and purchase_order_id = p_order_id
  ) then
    return query select 'attempt_mismatch'::text, null::uuid, false;
    return;
  end if;

  -- Anti-tamper: the signed IPN amount must match the order's snapshotted price.
  if p_amount_paisa is not null and p_amount_paisa <> v_order.amount_paisa then
    return query select 'amount_mismatch'::text, null::uuid, false;
    return;
  end if;

  v_snapshot := v_order.item_snapshot;
  v_granted_credits := nullif(v_snapshot ->> 'granted_credits', '')::integer;
  v_validity_days := nullif(v_snapshot ->> 'validity_days', '')::integer;

  -- Audit the verified delivery. An exact duplicate (same val_id) conflicts ->
  -- treat as a duplicate delivery and stop without fulfilling.
  insert into public.payment_webhook_events (
    provider, provider_transaction_id, idempotency_key,
    payment_attempt_id, payload, processing_status, processed_at
  )
  values (
    'sslcommerz', p_provider_transaction_id, p_idempotency_key,
    p_payment_attempt_id, p_payload, 'processed', now()
  )
  on conflict (provider, idempotency_key) do nothing
  returning id into v_event_id;

  if v_event_id is null then
    return query select 'duplicate_delivery'::text, null::uuid, false;
    return;
  end if;

  -- Mark the order paid (allowed: this function runs as its postgres owner).
  update public.purchase_orders
  set status = 'paid',
      paid_at = now(),
      paid_payment_attempt_id = p_payment_attempt_id
  where id = p_order_id;

  -- Mark the attempt succeeded.
  update public.payment_attempts
  set status = 'succeeded',
      completed_at = now(),
      verified_at = now(),
      provider_transaction_id = coalesce(provider_transaction_id, p_provider_transaction_id)
  where id = p_payment_attempt_id;

  if v_order.purchase_type = 'teacher_plan' then
    insert into public.teacher_plan_periods (
      teacher_id, started_at, expires_at, status,
      included_credits_granted, purchase_order_id
    )
    values (
      v_order.teacher_id, now(), now() + make_interval(days => v_validity_days),
      'active', coalesce(v_granted_credits, 0), p_order_id
    )
    returning id into v_plan_period_id;

    -- Included credits are bundled with the plan. Only create the lot when the
    -- plan actually bundles credits (>0): credit_lots.granted_amount and
    -- credit_transactions.delta_amount both require non-zero, so a future
    -- credit-free plan must not attempt a 0-amount lot.
    if coalesce(v_granted_credits, 0) > 0 then
      insert into public.credit_lots (
        teacher_id, origin, granted_amount, remaining_amount,
        granted_at, expires_at, teacher_plan_period_id, status
      )
      values (
        v_order.teacher_id, 'included', v_granted_credits, v_granted_credits,
        now(), now() + make_interval(days => v_validity_days), v_plan_period_id, 'active'
      )
      returning id into v_credit_lot_id;

      insert into public.credit_transactions (
        teacher_id, credit_lot_id, delta_amount, transaction_type, reason
      )
      values (
        v_order.teacher_id, v_credit_lot_id, v_granted_credits, 'grant',
        'plan_monthly fulfillment'
      );
    end if;

    insert into public.fulfillments (
      purchase_order_id, source_payment_attempt_id, fulfillment_type,
      teacher_plan_period_id, status, fulfilled_at
    )
    values (
      p_order_id, p_payment_attempt_id, 'teacher_plan',
      v_plan_period_id, 'fulfilled', now()
    )
    returning id into v_fulfillment_id;

  elsif v_order.purchase_type = 'teacher_topup' then
    insert into public.credit_lots (
      teacher_id, origin, granted_amount, remaining_amount,
      granted_at, expires_at, purchase_order_id, status
    )
    values (
      v_order.teacher_id, 'topup', v_granted_credits, v_granted_credits,
      now(), now() + make_interval(days => v_validity_days), p_order_id, 'active'
    )
    returning id into v_credit_lot_id;

    insert into public.credit_transactions (
      teacher_id, credit_lot_id, delta_amount, transaction_type, reason
    )
    values (
      v_order.teacher_id, v_credit_lot_id, v_granted_credits, 'grant',
      'topup fulfillment'
    );

    insert into public.fulfillments (
      purchase_order_id, source_payment_attempt_id, fulfillment_type,
      credit_lot_id, status, fulfilled_at
    )
    values (
      p_order_id, p_payment_attempt_id, 'credit_lot',
      v_credit_lot_id, 'fulfilled', now()
    )
    returning id into v_fulfillment_id;

  else
    -- Unhandled product (e.g. paper packs, Block 41). Never half-fulfill — raise
    -- so the whole transaction rolls back and the handler returns 500.
    raise exception 'UNSUPPORTED_PURCHASE_TYPE %', v_order.purchase_type
      using errcode = 'P3301';
  end if;

  return query select 'fulfilled'::text, v_fulfillment_id, true;
end;
$$;

revoke all on function public.fulfill_sslcommerz_webhook(uuid, uuid, text, text, integer, jsonb)
  from public, anon, authenticated;
grant execute on function public.fulfill_sslcommerz_webhook(uuid, uuid, text, text, integer, jsonb)
  to service_role;
