-- 026_credit_grant_spend.sql
-- Block 34: real credit primitives.
-- Adds two service-only RPCs over the existing (006) credit schema:
--   * grant_credit_lot  -- create one credit_lots row + its grant ledger row
--   * spend_credits      -- atomic multi-lot spend (included first, then
--                            earliest-expiring), one spend ledger row per lot
-- No tables are created here; credit_lots / credit_transactions /
-- teacher_plan_periods all exist since migration 006.

-- ---------------------------------------------------------------------------
-- grant_credit_lot
-- ---------------------------------------------------------------------------

create or replace function public.grant_credit_lot(
  p_teacher_id uuid,
  p_amount integer,
  p_origin text,
  p_purchase_order_id uuid default null,
  p_teacher_plan_period_id uuid default null,
  p_expires_at timestamptz default null
)
returns table (
  credit_lot_id uuid,
  remaining_amount integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lot_id uuid;
  v_expires_at timestamptz;
begin
  if p_amount <= 0 then
    raise exception 'grant amount must be positive' using errcode = 'P3401';
  end if;

  if p_origin = 'topup' and p_purchase_order_id is null then
    raise exception 'topup grant requires a purchase order' using errcode = 'P3402';
  end if;

  if p_origin = 'included' and p_teacher_plan_period_id is null then
    raise exception 'included grant requires a teacher plan period' using errcode = 'P3402';
  end if;

  v_expires_at := coalesce(p_expires_at, now() + interval '90 days');

  insert into public.credit_lots (
    teacher_id,
    origin,
    granted_amount,
    remaining_amount,
    expires_at,
    teacher_plan_period_id,
    purchase_order_id,
    status
  )
  values (
    p_teacher_id,
    p_origin,
    p_amount,
    p_amount,
    v_expires_at,
    p_teacher_plan_period_id,
    p_purchase_order_id,
    'active'
  )
  returning id into v_lot_id;

  insert into public.credit_transactions (
    teacher_id,
    credit_lot_id,
    delta_amount,
    transaction_type,
    reason
  )
  values (
    p_teacher_id,
    v_lot_id,
    p_amount,
    'grant',
    'grant:' || p_origin
  );

  credit_lot_id := v_lot_id;
  remaining_amount := p_amount;
  return next;
end;
$$;

revoke all on function public.grant_credit_lot(uuid, integer, text, uuid, uuid, timestamptz)
  from public, anon, authenticated;
grant execute on function public.grant_credit_lot(uuid, integer, text, uuid, uuid, timestamptz)
  to service_role;

-- ---------------------------------------------------------------------------
-- spend_credits
-- ---------------------------------------------------------------------------
-- Atomic, all-or-nothing spend across a teacher's eligible lots. Never opens
-- its own transaction (the caller's transaction governs). Requires an active
-- plan period; without one, returns (false, <active balance>) and writes
-- nothing. Spends from 'included' lots first, then earliest-expiring lots
-- (then oldest created, then id) so beta admin_granted lots are spendable too.

create or replace function public.spend_credits(
  p_teacher_id uuid,
  p_amount integer,
  p_run_id uuid
)
returns table (
  success boolean,
  remaining_total integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total integer := 0;
  v_remaining integer;
  v_lot record;
  v_take integer;
begin
  if p_amount < 0 then
    raise exception 'spend amount must be non-negative' using errcode = 'P3403';
  end if;

  -- Require an active plan. Lock the plan row so the validity check and the
  -- credit mutation form one protected path inside the caller's transaction.
  perform 1
     from public.teacher_plan_periods
    where teacher_id = p_teacher_id
      and status = 'active'
      and started_at <= now()
      and expires_at > now()
    for update;

  if not found then
    -- No active plan: top-ups are unspendable. Return the current active,
    -- non-expired balance with success=false and write nothing.
    select coalesce(sum(cl.remaining_amount), 0)
      into v_total
      from public.credit_lots cl
     where cl.teacher_id = p_teacher_id
       and cl.status = 'active'
       and cl.expires_at > now();

    success := false;
    remaining_total := v_total;
    return next;
    return;
  end if;

  -- Lock the eligible (active, non-expired) lot rows. Postgres forbids
  -- combining FOR UPDATE with an aggregate, so lock the rows with a plain
  -- row-returning SELECT here, then total them with a separate non-locking
  -- sum() over the same predicate below.
  perform cl.id
     from public.credit_lots cl
    where cl.teacher_id = p_teacher_id
      and cl.status = 'active'
      and cl.expires_at > now()
    for update;

  -- Sum the now-locked eligible lots (no FOR UPDATE on the aggregate).
  select coalesce(sum(cl.remaining_amount), 0)
    into v_total
    from public.credit_lots cl
   where cl.teacher_id = p_teacher_id
     and cl.status = 'active'
     and cl.expires_at > now();

  if v_total < p_amount then
    success := false;
    remaining_total := v_total;
    return next;
    return;
  end if;

  if p_amount = 0 then
    success := true;
    remaining_total := v_total;
    return next;
    return;
  end if;

  v_remaining := p_amount;

  for v_lot in
    select cl.id, cl.remaining_amount
      from public.credit_lots cl
     where cl.teacher_id = p_teacher_id
       and cl.status = 'active'
       and cl.expires_at > now()
     order by
       case when cl.origin = 'included' then 0 else 1 end,
       cl.expires_at asc,
       cl.created_at asc,
       cl.id asc
     for update
  loop
    exit when v_remaining <= 0;

    v_take := least(v_lot.remaining_amount, v_remaining);

    if v_take <= 0 then
      continue;
    end if;

    update public.credit_lots
       set remaining_amount = remaining_amount - v_take,
           status = case
             when remaining_amount - v_take = 0 then 'exhausted'
             else status
           end,
           updated_at = now()
     where id = v_lot.id;

    insert into public.credit_transactions (
      teacher_id,
      credit_lot_id,
      batch_processing_run_id,
      delta_amount,
      transaction_type,
      reason
    )
    values (
      p_teacher_id,
      v_lot.id,
      null,
      -v_take,
      'spend',
      'spend:run:' || p_run_id
    );

    v_remaining := v_remaining - v_take;
  end loop;

  success := true;
  remaining_total := v_total - p_amount;
  return next;
end;
$$;

revoke all on function public.spend_credits(uuid, integer, uuid)
  from public, anon, authenticated;
grant execute on function public.spend_credits(uuid, integer, uuid)
  to service_role;
