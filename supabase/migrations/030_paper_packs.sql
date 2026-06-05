-- 030_paper_packs.sql
-- Block 41: student paper packs.
--   1. public.paper_packs table (the only new table; design/11 §9).
--   2. Deferred FK fulfillments.paper_pack_id -> paper_packs(id).
--   3. RLS: student-own SELECT only; service-role writes (fulfillment path).
--   4. CREATE OR REPLACE public.fulfill_sslcommerz_webhook(...) — adds the
--      student_paper_pack branch; teacher_plan / teacher_topup branches are
--      byte-identical to migration 025.
--
-- A paper pack is a student commercial entitlement (3/5/10 papers, 30-day
-- expiry). Consumption / papers_remaining decrement is Block 42, not here.

-- ---------------------------------------------------------------------------
-- 1. paper_packs table.
-- ---------------------------------------------------------------------------

create table public.paper_packs (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete restrict,
  purchase_order_id uuid references public.purchase_orders (id) on delete restrict,
  papers_purchased integer not null,
  papers_remaining integer not null,
  purchased_at timestamptz not null default now(),
  expires_at timestamptz not null,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint paper_packs_papers_purchased_positive
    check (papers_purchased > 0),
  constraint paper_packs_papers_remaining_bounds
    check (papers_remaining >= 0 and papers_remaining <= papers_purchased),
  constraint paper_packs_status_check
    check (status in ('active', 'exhausted', 'expired', 'revoked'))
);

create index idx_paper_packs_student_id_status_expires_at
  on public.paper_packs (student_id, status, expires_at);

-- Defense-in-depth idempotency atop fulfillments.purchase_order_id UNIQUE: a
-- paid order can produce at most one paper pack.
create unique index idx_paper_packs_purchase_order_id_unique
  on public.paper_packs (purchase_order_id)
  where purchase_order_id is not null;

create trigger set_updated_at
  before update on public.paper_packs
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. Deferred FK: fulfillments.paper_pack_id -> paper_packs(id).
-- The column + target CHECK constraint already exist (migration 006); the FK
-- was deferred until paper_packs existed. ON DELETE RESTRICT, consistent with
-- the table's other target FKs.
-- ---------------------------------------------------------------------------

alter table public.fulfillments
  add constraint fulfillments_paper_pack_id_fkey
  foreign key (paper_pack_id)
  references public.paper_packs (id)
  on delete restrict;

-- ---------------------------------------------------------------------------
-- 3. RLS: a student may SELECT only their own packs. No client INSERT/UPDATE/
-- DELETE policy — fulfillment writes go through the service_role client, which
-- bypasses RLS. Mirrors the own-read / service-write pattern of migration 013.
-- ---------------------------------------------------------------------------

alter table public.paper_packs enable row level security;

revoke all on public.paper_packs from anon, authenticated;
grant select on public.paper_packs to authenticated;

drop policy if exists "students select own paper packs" on public.paper_packs;
create policy "students select own paper packs"
  on public.paper_packs
  for select
  to authenticated
  using (student_id = (select private.current_student_id()));

drop policy if exists "admins select paper packs" on public.paper_packs;
create policy "admins select paper packs"
  on public.paper_packs
  for select
  to authenticated
  using ((select private.is_admin()));

-- ---------------------------------------------------------------------------
-- 4. Fulfillment RPC — adds the student_paper_pack branch.
--
-- Everything before the purchase_type dispatch, plus the teacher_plan and
-- teacher_topup branches, is byte-identical to migration 025. The new branch
-- inserts ONLY a paper_packs row + a paper_pack fulfillments row: no
-- credit_lots / credit_transactions / teacher_plan_periods, and it never
-- references v_order.teacher_id (null for a student order). The final else
-- still raises P3301 for genuinely unknown purchase types.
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
  v_papers_total integer;
  v_event_id uuid;
  v_plan_period_id uuid;
  v_credit_lot_id uuid;
  v_paper_pack_id uuid;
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
    -- Unhandled product. Never half-fulfill — raise so the whole transaction
    -- rolls back and the handler returns 500.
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
