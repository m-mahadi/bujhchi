-- 043_provider_neutral_fulfillment.sql
-- Provider-neutral payment fulfillment seam. No tables.
--   1. Widen provider CHECK constraints for hosted PGW providers.
--   2. public.fulfill_verified_payment(...) carries the latest fulfillment body
--      from migration 030 with provider injected.
--   3. public.fulfill_sslcommerz_webhook(...) remains as the compatibility wrapper.
--
-- SQLSTATEs:
--   P3301 retained from earlier fulfillment snapshot/product invariant failures.
--   P3302 unsupported payment provider passed to fulfill_verified_payment().

alter table public.payment_attempts
  drop constraint if exists payment_attempts_provider_check;
alter table public.payment_attempts
  add constraint payment_attempts_provider_check
  check (provider in ('sslcommerz', 'bkash_pgw', 'nagad_pgw', 'dbbl_ipg', 'apple_iap', 'admin_manual'));

alter table public.payment_webhook_events
  drop constraint if exists payment_webhook_events_provider_check;
alter table public.payment_webhook_events
  add constraint payment_webhook_events_provider_check
  check (provider in ('sslcommerz', 'bkash_pgw', 'nagad_pgw', 'dbbl_ipg', 'apple_iap', 'admin_manual'));

alter table public.payment_refunds
  drop constraint if exists payment_refunds_provider_check;
alter table public.payment_refunds
  add constraint payment_refunds_provider_check
  check (provider in ('sslcommerz', 'bkash_pgw', 'nagad_pgw', 'dbbl_ipg', 'apple_iap', 'admin_manual'));

create or replace function public.fulfill_verified_payment(
  p_provider text,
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
  v_papers_total integer;
  v_event_id uuid;
  v_plan_period_id uuid;
  v_credit_lot_id uuid;
  v_paper_pack_id uuid;
  v_fulfillment_id uuid;
  v_existing_fulfillment uuid;
begin
  if p_provider is null or p_provider not in ('sslcommerz', 'bkash_pgw', 'nagad_pgw', 'dbbl_ipg', 'apple_iap', 'admin_manual') then
    raise exception 'UNSUPPORTED_PAYMENT_PROVIDER %', p_provider
      using errcode = 'P3302';
  end if;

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
      p_provider, p_provider_transaction_id, p_idempotency_key,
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
  -- real, signed, late payment should not be silently dropped - no order-expiry
  -- cron exists, so this is defensive).
  if v_order.status in ('cancelled', 'refunded') then
    return query select 'order_not_fulfillable'::text, null::uuid, false;
    return;
  end if;

  -- Integrity: the payment attempt must belong to this order.
  if not exists (
    select 1
    from public.payment_attempts
    where id = p_payment_attempt_id
      and purchase_order_id = p_order_id
  ) then
    return query select 'attempt_mismatch'::text, null::uuid, false;
    return;
  end if;

  -- Anti-tamper: the signed provider amount must match the order's snapshotted price.
  if p_amount_paisa is not null and p_amount_paisa <> v_order.amount_paisa then
    return query select 'amount_mismatch'::text, null::uuid, false;
    return;
  end if;

  v_snapshot := v_order.item_snapshot;
  v_granted_credits := nullif(v_snapshot ->> 'granted_credits', '')::integer;
  v_validity_days := nullif(v_snapshot ->> 'validity_days', '')::integer;

  -- Audit the verified delivery. An exact duplicate (same provider idempotency
  -- key) conflicts -> treat as a duplicate delivery and stop without fulfilling.
  insert into public.payment_webhook_events (
    provider, provider_transaction_id, idempotency_key,
    payment_attempt_id, payload, processing_status, processed_at
  )
  values (
    p_provider, p_provider_transaction_id, p_idempotency_key,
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

  elsif v_order.purchase_type = 'student_paper_pack' then
    -- Student paper pack: create ONE paper_packs row + ONE paper_pack
    -- fulfillment. No credit ledger / plan-period rows; v_order.teacher_id is
    -- null for a student order and is never referenced here.
    v_papers_total := nullif(v_snapshot ->> 'papers_total', '')::integer;
    if v_papers_total is null or v_papers_total <= 0 then
      -- Never half-fulfill: roll the whole transaction back so the handler
      -- returns 500 and the order stays unpaid.
      raise exception 'INVALID_PAPER_PACK_SNAPSHOT'
        using errcode = 'P3301';
    end if;

    insert into public.paper_packs (
      student_id, purchase_order_id, papers_purchased, papers_remaining,
      purchased_at, expires_at, status
    )
    values (
      v_order.student_id, p_order_id, v_papers_total, v_papers_total,
      now(), now() + make_interval(days => v_validity_days), 'active'
    )
    returning id into v_paper_pack_id;

    insert into public.fulfillments (
      purchase_order_id, source_payment_attempt_id, fulfillment_type,
      paper_pack_id, status, fulfilled_at
    )
    values (
      p_order_id, p_payment_attempt_id, 'paper_pack',
      v_paper_pack_id, 'fulfilled', now()
    )
    returning id into v_fulfillment_id;

  else
    -- Unhandled product. Never half-fulfill - raise so the whole transaction
    -- rolls back and the handler returns 500.
    raise exception 'UNSUPPORTED_PURCHASE_TYPE %', v_order.purchase_type
      using errcode = 'P3301';
  end if;

  return query select 'fulfilled'::text, v_fulfillment_id, true;
end;
$$;

revoke all on function public.fulfill_verified_payment(text, uuid, uuid, text, text, integer, jsonb)
  from public, anon, authenticated;
grant execute on function public.fulfill_verified_payment(text, uuid, uuid, text, text, integer, jsonb)
  to service_role;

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
begin
  return query select * from public.fulfill_verified_payment('sslcommerz', p_order_id, p_payment_attempt_id, p_provider_transaction_id, p_idempotency_key, p_amount_paisa, p_payload);
end;
$$;

revoke all on function public.fulfill_sslcommerz_webhook(uuid, uuid, text, text, integer, jsonb)
  from public, anon, authenticated;
grant execute on function public.fulfill_sslcommerz_webhook(uuid, uuid, text, text, integer, jsonb)
  to service_role;
