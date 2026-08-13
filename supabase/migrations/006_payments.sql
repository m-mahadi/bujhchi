-- 006_payments.sql
-- Block 09: teacher billing, credit ledger, payment attempts, webhooks, fulfillments, refunds

create or replace function public.prevent_update_delete()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Table % is append-only.', tg_table_name;
end;
$$;

create table public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  beneficiary_auth_user_id uuid not null references auth.users (id) on delete restrict,
  beneficiary_type text not null,
  teacher_id uuid references public.teachers (id) on delete restrict,
  student_id uuid references public.students (id) on delete restrict,
  payer_email text,
  payer_name text,
  purchase_type text not null,
  item_snapshot jsonb not null,
  amount_paisa integer not null,
  currency text not null default 'BDT',
  paid_payment_attempt_id uuid,
  share_token text,
  share_token_expires_at timestamptz,
  status text not null default 'pending',
  expires_at timestamptz,
  paid_at timestamptz,
  refunded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint purchase_orders_beneficiary_type_check
    check (beneficiary_type in ('teacher', 'student')),
  constraint purchase_orders_purchase_type_check
    check (purchase_type in ('teacher_plan', 'teacher_topup', 'student_paper_pack')),
  constraint purchase_orders_status_check
    check (status in ('pending', 'paid', 'expired', 'cancelled', 'refunded')),
  constraint purchase_orders_teacher_beneficiary_check
    check (
      beneficiary_type <> 'teacher'
      or (teacher_id is not null and student_id is null)
    ),
  constraint purchase_orders_student_beneficiary_check
    check (
      beneficiary_type <> 'student'
      or (student_id is not null and teacher_id is null)
    ),
  constraint purchase_orders_teacher_purchase_type_check
    check (
      purchase_type not in ('teacher_plan', 'teacher_topup')
      or beneficiary_type = 'teacher'
    ),
  constraint purchase_orders_student_purchase_type_check
    check (
      purchase_type <> 'student_paper_pack'
      or beneficiary_type = 'student'
    ),
  constraint purchase_orders_amount_positive
    check (amount_paisa > 0),
  constraint purchase_orders_paid_requires_fields
    check (
      status <> 'paid'
      or (paid_payment_attempt_id is not null and paid_at is not null)
    ),
  constraint purchase_orders_refunded_requires_refunded_at
    check (
      status <> 'refunded'
      or refunded_at is not null
    )
);

create index idx_purchase_orders_teacher_id_created_at
  on public.purchase_orders (teacher_id, created_at desc);

create index idx_purchase_orders_student_id_created_at
  on public.purchase_orders (student_id, created_at desc);

create index idx_purchase_orders_status_created_at
  on public.purchase_orders (status, created_at desc);

create unique index idx_purchase_orders_share_token_unique
  on public.purchase_orders (share_token)
  where share_token is not null;

create trigger set_updated_at
  before update on public.purchase_orders
  for each row execute function public.set_updated_at();

create table public.payment_attempts (
  id uuid primary key default gen_random_uuid(),
  purchase_order_id uuid not null references public.purchase_orders (id) on delete restrict,
  provider text not null,
  provider_transaction_id text,
  status text not null default 'initiated',
  amount_paisa integer not null,
  provider_response jsonb,
  verified_at timestamptz,
  initiated_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint payment_attempts_provider_check
    check (provider in ('sslcommerz', 'apple_iap', 'admin_manual')),
  constraint payment_attempts_status_check
    check (status in (
      'initiated',
      'pending_gateway',
      'succeeded',
      'failed',
      'cancelled',
      'expired',
      'superseded'
    )),
  constraint payment_attempts_amount_positive
    check (amount_paisa > 0)
);

create unique index idx_payment_attempts_provider_transaction_unique
  on public.payment_attempts (provider, provider_transaction_id)
  where provider_transaction_id is not null;

create index idx_payment_attempts_purchase_order_id_created_at
  on public.payment_attempts (purchase_order_id, created_at desc);

create index idx_payment_attempts_status_created_at
  on public.payment_attempts (status, created_at desc);

create trigger set_updated_at
  before update on public.payment_attempts
  for each row execute function public.set_updated_at();

alter table public.purchase_orders
  add constraint purchase_orders_paid_payment_attempt_id_fkey
  foreign key (paid_payment_attempt_id)
  references public.payment_attempts (id)
  on delete restrict;

create table public.teacher_plan_periods (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teachers (id) on delete restrict,
  started_at timestamptz not null,
  expires_at timestamptz not null,
  status text not null default 'active',
  included_credits_granted integer not null default 500,
  purchase_order_id uuid references public.purchase_orders (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint teacher_plan_periods_status_check
    check (status in ('active', 'expired', 'revoked')),
  constraint teacher_plan_periods_included_credits_non_negative
    check (included_credits_granted >= 0),
  constraint teacher_plan_periods_expires_after_start
    check (expires_at > started_at)
);

create index idx_teacher_plan_periods_teacher_id_status_expires_at
  on public.teacher_plan_periods (teacher_id, status, expires_at desc);

create trigger set_updated_at
  before update on public.teacher_plan_periods
  for each row execute function public.set_updated_at();

create table public.credit_lots (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teachers (id) on delete restrict,
  origin text not null,
  granted_amount integer not null,
  remaining_amount integer not null,
  granted_at timestamptz not null default now(),
  expires_at timestamptz not null,
  teacher_plan_period_id uuid references public.teacher_plan_periods (id) on delete restrict,
  purchase_order_id uuid references public.purchase_orders (id) on delete restrict,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint credit_lots_origin_check
    check (origin in ('included', 'topup', 'admin_granted')),
  constraint credit_lots_status_check
    check (status in ('active', 'exhausted', 'expired', 'revoked')),
  constraint credit_lots_granted_amount_positive
    check (granted_amount > 0),
  constraint credit_lots_remaining_amount_bounds
    check (remaining_amount >= 0 and remaining_amount <= granted_amount),
  constraint credit_lots_included_requires_plan_period
    check (
      origin <> 'included'
      or teacher_plan_period_id is not null
    ),
  constraint credit_lots_topup_requires_purchase_order
    check (
      origin <> 'topup'
      or purchase_order_id is not null
    )
);

create index idx_credit_lots_teacher_id_status_origin_expires_at
  on public.credit_lots (teacher_id, status, origin, expires_at);

create trigger set_updated_at
  before update on public.credit_lots
  for each row execute function public.set_updated_at();

create table public.credit_transactions (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teachers (id) on delete restrict,
  credit_lot_id uuid not null references public.credit_lots (id) on delete restrict,
  batch_processing_run_id uuid references public.batch_processing_runs (id) on delete restrict,
  answer_upload_id uuid references public.answer_uploads (id) on delete restrict,
  delta_amount integer not null,
  transaction_type text not null,
  reason text,
  created_by_admin_user_id uuid references public.admin_users (id) on delete restrict,
  created_at timestamptz not null default now(),

  constraint credit_transactions_transaction_type_check
    check (transaction_type in (
      'grant',
      'spend',
      'restore',
      'admin_adjustment',
      'expiry',
      'revoke',
      'clawback'
    )),
  constraint credit_transactions_delta_non_zero
    check (delta_amount <> 0)
);

create index idx_credit_transactions_teacher_id_created_at
  on public.credit_transactions (teacher_id, created_at desc);

create index idx_credit_transactions_credit_lot_id_created_at
  on public.credit_transactions (credit_lot_id, created_at desc);

create index idx_credit_transactions_batch_processing_run_id
  on public.credit_transactions (batch_processing_run_id);

create unique index idx_credit_transactions_spend_unique
  on public.credit_transactions (batch_processing_run_id, answer_upload_id)
  where transaction_type = 'spend' and answer_upload_id is not null;

-- credit_transactions is append-only per 11-database-schema.md line 889.
-- The trigger must block both UPDATE and DELETE to keep the financial ledger immutable;
-- the prevent_update_delete function's name was intended for both operations.
create trigger prevent_credit_transactions_update_delete
  before update or delete on public.credit_transactions
  for each row execute function public.prevent_update_delete();

create table public.payment_webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  provider_event_id text,
  provider_transaction_id text,
  idempotency_key text not null,
  payment_attempt_id uuid references public.payment_attempts (id) on delete set null,
  payload jsonb not null,
  processing_status text not null default 'received',
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  updated_at timestamptz not null default now(),
  error_message text,

  constraint payment_webhook_events_provider_check
    check (provider in ('sslcommerz', 'apple_iap', 'admin_manual')),
  constraint payment_webhook_events_processing_status_check
    check (processing_status in ('received', 'processed', 'ignored_duplicate', 'failed'))
);

create unique index idx_payment_webhook_events_provider_idempotency_unique
  on public.payment_webhook_events (provider, idempotency_key);

create index idx_payment_webhook_events_provider_transaction_id
  on public.payment_webhook_events (provider_transaction_id);

create index idx_payment_webhook_events_processing_status_received_at
  on public.payment_webhook_events (processing_status, received_at);

create trigger set_updated_at
  before update on public.payment_webhook_events
  for each row execute function public.set_updated_at();

create table public.fulfillments (
  id uuid primary key default gen_random_uuid(),
  purchase_order_id uuid not null unique references public.purchase_orders (id) on delete restrict,
  source_payment_attempt_id uuid not null references public.payment_attempts (id) on delete restrict,
  fulfillment_type text not null,
  teacher_plan_period_id uuid references public.teacher_plan_periods (id) on delete restrict,
  credit_lot_id uuid references public.credit_lots (id) on delete restrict,
  paper_pack_id uuid,
  status text not null default 'pending_fulfillment',
  fulfilled_at timestamptz,
  admin_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint fulfillments_type_check
    check (fulfillment_type in ('teacher_plan', 'credit_lot', 'paper_pack')),
  constraint fulfillments_status_check
    check (status in ('pending_fulfillment', 'fulfilled', 'failed_needs_admin', 'revoked')),
  constraint fulfillments_teacher_plan_target_check
    check (
      fulfillment_type <> 'teacher_plan'
      or (
        teacher_plan_period_id is not null
        and credit_lot_id is null
        and paper_pack_id is null
      )
    ),
  constraint fulfillments_credit_lot_target_check
    check (
      fulfillment_type <> 'credit_lot'
      or (
        credit_lot_id is not null
        and teacher_plan_period_id is null
        and paper_pack_id is null
      )
    ),
  constraint fulfillments_paper_pack_target_check
    check (
      fulfillment_type <> 'paper_pack'
      or (
        paper_pack_id is not null
        and teacher_plan_period_id is null
        and credit_lot_id is null
      )
    )
);

create index idx_fulfillments_teacher_plan_period_id
  on public.fulfillments (teacher_plan_period_id)
  where teacher_plan_period_id is not null;

create index idx_fulfillments_credit_lot_id
  on public.fulfillments (credit_lot_id)
  where credit_lot_id is not null;

create index idx_fulfillments_paper_pack_id
  on public.fulfillments (paper_pack_id)
  where paper_pack_id is not null;

create trigger set_updated_at
  before update on public.fulfillments
  for each row execute function public.set_updated_at();

create table public.payment_refunds (
  id uuid primary key default gen_random_uuid(),
  purchase_order_id uuid not null references public.purchase_orders (id) on delete restrict,
  payment_attempt_id uuid not null references public.payment_attempts (id) on delete restrict,
  provider text not null,
  provider_refund_id text,
  amount_paisa integer not null,
  currency text not null default 'BDT',
  status text not null default 'requested',
  reason text not null,
  eligibility_snapshot jsonb not null default '{}'::jsonb,
  admin_user_id uuid not null references public.admin_users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,

  constraint payment_refunds_provider_check
    check (provider in ('sslcommerz', 'apple_iap', 'admin_manual')),
  constraint payment_refunds_status_check
    check (status in ('requested', 'succeeded', 'failed', 'cancelled')),
  constraint payment_refunds_amount_positive
    check (amount_paisa > 0)
);

create unique index idx_payment_refunds_provider_refund_unique
  on public.payment_refunds (provider, provider_refund_id)
  where provider_refund_id is not null;

create index idx_payment_refunds_purchase_order_id_created_at
  on public.payment_refunds (purchase_order_id, created_at desc);

create index idx_payment_refunds_status_created_at
  on public.payment_refunds (status, created_at desc);

-- payment_refunds is append-only per the Block 09 mini-spec critical invariants.
-- Refund state transitions must be represented by new audit/ledger rows, not by
-- mutating historical refund records.
create trigger prevent_payment_refunds_update_delete
  before update or delete on public.payment_refunds
  for each row execute function public.prevent_update_delete();
