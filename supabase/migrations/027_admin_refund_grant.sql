-- 027_admin_refund_grant.sql
-- Block 35: admin money-control surface (credit grant + order refund).
--
-- Adds three service-only RPCs over the existing (006/007) payment + admin
-- schema, plus two columns on teacher_plan_periods so a plan-period refund can
-- record when/why it was revoked. No new tables are created here.
--
--   * private.admin_credit_balance  -- admin accounting balance (may go negative)
--   * public.admin_grant_credits    -- grant a credit lot + atomic audit row
--   * public.admin_refund_order     -- refund a paid order (clawback) + atomic audit
--
-- Invariants (see contract C2): a refund NEVER deletes or zeroes a credit_lots
-- row or its remaining_amount. It sets status='revoked' (so spendable excludes
-- it) and inserts a compensating clawback credit_transactions row. The
-- credit_transactions / payment_refunds / admin_audit_logs ledgers are
-- append-only — these RPCs only INSERT into them.

-- ---------------------------------------------------------------------------
-- teacher_plan_periods: record revoke reason/time on a plan refund
-- ---------------------------------------------------------------------------

alter table public.teacher_plan_periods
  add column revoked_at timestamptz,
  add column revoked_reason text;

-- ---------------------------------------------------------------------------
-- private.admin_credit_balance
-- ---------------------------------------------------------------------------
-- Admin accounting balance (the dashboard figure that may go negative after a
-- refund): sum of remaining_amount over ALL lots (any status) plus the sum of
-- clawback / admin_adjustment deltas in the ledger. Distinct from the spendable
-- balance, which only counts active non-expired lots.

create or replace function private.admin_credit_balance(p_teacher_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce(
      (
        select sum(cl.remaining_amount)
          from public.credit_lots cl
         where cl.teacher_id = p_teacher_id
      ),
      0
    )
    +
    coalesce(
      (
        select sum(ct.delta_amount)
          from public.credit_transactions ct
         where ct.teacher_id = p_teacher_id
           and ct.transaction_type in ('clawback', 'admin_adjustment')
      ),
      0
    );
$$;

revoke all on function private.admin_credit_balance(uuid)
  from public, anon, authenticated;
grant execute on function private.admin_credit_balance(uuid)
  to service_role;

-- ---------------------------------------------------------------------------
-- public.admin_grant_credits
-- ---------------------------------------------------------------------------
-- Grants a credit lot to a teacher (origin 'admin_granted', the beta primary
-- credit path) by reusing grant_credit_lot, then appends one admin_audit_logs
-- row in the same transaction. Raises P3501 if the teacher does not exist; lets
-- grant_credit_lot's P3401 (amount<=0) propagate.

create or replace function public.admin_grant_credits(
  p_admin_user_id uuid,
  p_teacher_id uuid,
  p_amount integer,
  p_reason text,
  p_expires_at timestamptz default null
)
returns table (
  credit_lot_id uuid,
  granted_amount integer,
  admin_audit_log_id uuid,
  balance_after integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lot_id uuid;
  v_balance_after integer;
  v_audit_id uuid;
begin
  if not exists (
    select 1 from public.teachers t where t.id = p_teacher_id
  ) then
    raise exception 'teacher not found' using errcode = 'P3501';
  end if;

  -- Reuses the Block 34 primitive (creates the lot + its grant ledger row).
  -- Propagates P3401 on amount <= 0.
  select g.credit_lot_id
    into v_lot_id
    from public.grant_credit_lot(
      p_teacher_id,
      p_amount,
      'admin_granted',
      null,
      null,
      p_expires_at
    ) as g;

  v_balance_after := private.admin_credit_balance(p_teacher_id);

  insert into public.admin_audit_logs (
    admin_user_id,
    action_type,
    target_entity_type,
    target_entity_id,
    notes,
    metadata
  )
  values (
    p_admin_user_id,
    'credit_grant',
    'teacher',
    p_teacher_id,
    p_reason,
    jsonb_build_object(
      'amount', p_amount,
      'credit_lot_id', v_lot_id,
      'balance_after', v_balance_after
    )
  )
  returning id into v_audit_id;

  credit_lot_id := v_lot_id;
  granted_amount := p_amount;
  admin_audit_log_id := v_audit_id;
  balance_after := v_balance_after;
  return next;
end;
$$;

revoke all on function public.admin_grant_credits(uuid, uuid, integer, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.admin_grant_credits(uuid, uuid, integer, text, timestamptz)
  to service_role;

-- ---------------------------------------------------------------------------
-- public.admin_refund_order
-- ---------------------------------------------------------------------------
-- Atomically refunds a paid order: revoke the benefit via a clawback (never
-- delete/zero history), record a payment_refunds row, flip the order to
-- 'refunded', and append an admin_audit_logs row. Raises P3502 if the order is
-- missing, P3503 if it is not refundable (not paid, or no fulfillment / unknown
-- fulfillment type).

create or replace function public.admin_refund_order(
  p_admin_user_id uuid,
  p_purchase_order_id uuid,
  p_reason text
)
returns table (
  refund_id uuid,
  clawback_amount integer,
  admin_audit_log_id uuid,
  balance_before integer,
  balance_after integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.purchase_orders%rowtype;
  v_fulfillment public.fulfillments%rowtype;
  v_lot_id uuid;
  v_clawback integer := 0;
  v_balance_before integer;
  v_balance_after integer;
  v_provider text;
  v_refund_id uuid;
  v_audit_id uuid;
begin
  select *
    into v_order
    from public.purchase_orders po
   where po.id = p_purchase_order_id
   for update;

  if not found then
    raise exception 'order not found' using errcode = 'P3502';
  end if;

  if v_order.status <> 'paid' then
    raise exception 'order not refundable' using errcode = 'P3503';
  end if;

  select *
    into v_fulfillment
    from public.fulfillments f
   where f.purchase_order_id = v_order.id;

  if not found then
    raise exception 'order not refundable' using errcode = 'P3503';
  end if;

  v_balance_before := private.admin_credit_balance(v_order.teacher_id);

  if v_fulfillment.fulfillment_type = 'credit_lot' then
    v_lot_id := v_fulfillment.credit_lot_id;

    select cl.granted_amount
      into v_clawback
      from public.credit_lots cl
     where cl.id = v_lot_id;

    update public.credit_lots
       set status = 'revoked',
           updated_at = now()
     where id = v_lot_id;

    insert into public.credit_transactions (
      teacher_id,
      credit_lot_id,
      delta_amount,
      transaction_type,
      reason
    )
    values (
      v_order.teacher_id,
      v_lot_id,
      -v_clawback,
      'clawback',
      p_reason
    );

  elsif v_fulfillment.fulfillment_type = 'teacher_plan' then
    update public.teacher_plan_periods
       set status = 'revoked',
           revoked_at = now(),
           revoked_reason = p_reason,
           updated_at = now()
     where id = v_fulfillment.teacher_plan_period_id;

    select cl.id, cl.granted_amount
      into v_lot_id, v_clawback
      from public.credit_lots cl
     where cl.teacher_id = v_order.teacher_id
       and cl.teacher_plan_period_id = v_fulfillment.teacher_plan_period_id
     limit 1;

    if v_lot_id is not null then
      update public.credit_lots
         set status = 'revoked',
             updated_at = now()
       where id = v_lot_id;

      insert into public.credit_transactions (
        teacher_id,
        credit_lot_id,
        delta_amount,
        transaction_type,
        reason
      )
      values (
        v_order.teacher_id,
        v_lot_id,
        -v_clawback,
        'clawback',
        p_reason
      );
    else
      v_clawback := 0;
    end if;

  else
    raise exception 'order not refundable' using errcode = 'P3503';
  end if;

  select pa.provider
    into v_provider
    from public.payment_attempts pa
   where pa.id = v_order.paid_payment_attempt_id;

  insert into public.payment_refunds (
    purchase_order_id,
    payment_attempt_id,
    provider,
    amount_paisa,
    currency,
    status,
    reason,
    eligibility_snapshot,
    admin_user_id
  )
  values (
    v_order.id,
    v_order.paid_payment_attempt_id,
    v_provider,
    v_order.amount_paisa,
    v_order.currency,
    'requested',
    p_reason,
    jsonb_build_object('balance_before', v_balance_before),
    p_admin_user_id
  )
  returning id into v_refund_id;

  update public.purchase_orders
     set status = 'refunded',
         refunded_at = now()
   where id = v_order.id;

  v_balance_after := private.admin_credit_balance(v_order.teacher_id);

  insert into public.admin_audit_logs (
    admin_user_id,
    action_type,
    target_entity_type,
    target_entity_id,
    notes,
    metadata
  )
  values (
    p_admin_user_id,
    'refund',
    'purchase_order',
    v_order.id,
    p_reason,
    jsonb_build_object(
      'reason', p_reason,
      'clawback_amount', v_clawback,
      'balance_before', v_balance_before,
      'balance_after', v_balance_after,
      'credit_lot_id', v_lot_id,
      'teacher_plan_period_id', case
        when v_fulfillment.fulfillment_type = 'teacher_plan'
          then v_fulfillment.teacher_plan_period_id
        else null
      end
    )
  )
  returning id into v_audit_id;

  refund_id := v_refund_id;
  clawback_amount := v_clawback;
  admin_audit_log_id := v_audit_id;
  balance_before := v_balance_before;
  balance_after := v_balance_after;
  return next;
end;
$$;

revoke all on function public.admin_refund_order(uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.admin_refund_order(uuid, uuid, text)
  to service_role;
