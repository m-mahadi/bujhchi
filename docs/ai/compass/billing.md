# billing

owner: Monir
lifecycle: rls_complete
blast_radius_unit: plans, credits, purchases, refunds, and teacher entitlement state
last_verified: 2026-06-05 @ block-41 (validated, uncommitted)

## purpose

Owns plan state, credit lots, credit spend and restore rules, purchase fulfillment, and refund-side business decisions.

## schema_tables

All in `supabase/migrations/006_payments.sql`:

| Table | Purpose |
|-------|---------|
| `purchase_orders` | Immutable purchase intent. `item_snapshot` (JSONB) is frozen at creation time — fulfillment must use this snapshot, not live pricing. `status` (`pending`/`paid`/`expired`/`cancelled`/`refunded`). |
| `payment_attempts` | One concrete payment attempt. `provider` (`sslcommerz`/`apple_iap`/`admin_manual`). `provider_response` is service-only. |
| `teacher_plan_periods` | One paid 30-day plan period. Controls whether a teacher can spend credits. `status` (`active`/`expired`/`revoked`). |
| `credit_lots` | One bucket of credits. `origin` (`included`/`topup`/`admin_granted`). `remaining_amount` mutated only alongside a `credit_transactions` row. |
| `credit_transactions` | **Append-only** financial ledger. `transaction_type` (`grant`, `spend`, `restore`, `admin_adjustment`, `expiry`, `revoke`, `clawback`). UPDATE and DELETE both blocked by trigger. |
| `payment_webhook_events` | Raw inbound provider events. `UNIQUE (provider, idempotency_key)` deduplicates webhooks before any fulfillment logic runs. |
| `fulfillments` | Exactly-once benefit delivery. `UNIQUE (purchase_order_id)`. Exactly one of `teacher_plan_period_id`, `credit_lot_id`, or `paper_pack_id` is set per row. |
| `payment_refunds` | **Append-only** refund ledger. `admin_user_id NOT NULL`. UPDATE and DELETE blocked by trigger. |

Key constraints:
- `credit_lots.remaining_amount >= 0 AND remaining_amount <= granted_amount`
- `credit_lots`: `origin = 'included'` requires `teacher_plan_period_id IS NOT NULL`; `origin = 'topup'` requires `purchase_order_id IS NOT NULL`
- `credit_transactions`: UNIQUE partial index on `(batch_processing_run_id, answer_upload_id) WHERE transaction_type = 'spend' AND answer_upload_id IS NOT NULL` — prevents double-charging a single answer
- `purchase_orders`: `status = 'paid'` requires `paid_payment_attempt_id IS NOT NULL AND paid_at IS NOT NULL`

## public_surface

- `packages/domain/src/billing/index.ts` — no verified domain symbols yet (placeholder).
- DB tables in `006_payments.sql` are the stable surface for Block 27 (credit spend), Block 33 (fulfillment), Block 34 (real creditChecker).
- `enqueue_grading_job()` in `008_queue.sql` is the single transactional path for credit spend at grading time.
- Block 11 RLS lets teachers read only their own plan periods, credit lots, and credit transactions. Purchase orders, attempts, webhooks, fulfillments, refunds, and idempotency rows are admin/service controlled raw tables.
- **Block 32 (purchase + checkout init):**
  - `POST /api/v1/payments/orders` (teacher auth, `Idempotency-Key` required) — body is only `{ product_type }`; the server resolves price from the price book and writes `purchase_orders` (status `pending`, 30-min `expires_at`). Client cannot set the amount.
  - `POST /api/v1/payments/orders/:order_id/checkout-sessions` (teacher auth, no body) — creates a `payment_attempts` row and returns `{ payment_attempt_id, redirect_url }` (the gateway hosted page).
  - **Price book:** `packages/contracts/src/price-book/v1.ts` + `resolvePriceBookEntry()` / `ACTIVE_PRICE_BOOK_VERSION`. Every order snapshots the active version into `item_snapshot` (`price_book_version`, `granted_credits`, `validity_days`, `net_price_paisa`, `discount_amount_paisa`, `channel`). Fulfillment (Block 33) must read this snapshot, never live config.
  - **Provider adapter:** `packages/integrations/src/payments/` exposes `SslcommerzGateway` (interface mirrors the real v4 session API), `getSslcommerzGateway()` (returns the real env-gated adapter when `SSLCZ_STORE_ID`/`SSLCZ_STORE_PASSWD` are set, else the deterministic fake), `createFakeSslcommerzGateway()`, and `createSslcommerzGateway()`. The **live** subscription is not wired — beta runs on the fake + admin manual grant.
  - Routes use the service-role client + explicit `teacher_id` ownership (payment tables are select-only for `authenticated`). No order is ever marked `paid` here — Block 33's webhook owns the `paid` transition (and its guard trigger).
- **Block 33 (webhook + fulfillment):**
  - `POST /api/v1/webhooks/sslcommerz` (unauthenticated; security = IPN signature). Handler `apps/web/src/lib/payments/webhook.ts`.
  - **Signature verify:** `packages/integrations/src/payments/webhook.ts` — `verifySslcommerzIpnSignature(params, storePasswd)` (MD5 `verify_sign` per SSLCOMMERZ v4), `signSslcommerzIpnPayload()` (test/util), `isSslcommerzSuccessStatus()`, `parseSslcommerzIpnFormBody()`, `readSslcommerzWebhookStorePasswd()` (`SSLCZ_STORE_PASSWD`, never logged). Pure crypto — no network/subscription.
  - **Fulfillment RPC:** `public.fulfill_sslcommerz_webhook(uuid, uuid, text, text, integer, jsonb)` in `025_webhook_fulfillment.sql` (service-only). One atomic transaction: audit `payment_webhook_events`, order→`paid`, attempt→`succeeded`, insert `fulfillments`, grant (`teacher_plan`→`teacher_plan_periods` + `included` lot; `teacher_topup`→`topup` lot) + `credit_transactions` grant. Reads credits/validity from the order's frozen `item_snapshot`. Result codes: `order_not_found`|`order_not_fulfillable` (cancelled/refunded)|`attempt_mismatch`|`amount_mismatch`|`duplicate_delivery`|`already_fulfilled`|`fulfilled`. IPN signature compare is constant-time.
  - **Idempotency:** order-level via `fulfillments.purchase_order_id UNIQUE` (replay or retry-with-different-`tran_id` → `already_fulfilled` no-op). Anti-tamper: IPN amount must equal the order's snapshotted `amount_paisa`; IPN `value_b` (attempt) must belong to `value_a` (order). Any error → 500 full rollback → provider retries safely.
  - **Paid-guard trigger:** `private.enforce_paid_transition_is_service_only()` on `purchase_orders` (added here, deferred from Block 32) rejects a client-role `status → 'paid'` transition (defense-in-depth atop the 013 revoke-all).
  - **Live still deferred:** real IPN POST from SSLCOMMERZ servers + the `validationserverAPI` `val_id` callback — wire when the subscription exists (set `SSLCZ_STORE_PASSWD`, point the store IPN URL at the endpoint).
- **Block 34 (credit primitives + real checker):** `packages/credits/src/index.ts`.
  - `grantCredits({teacher_id, amount, origin: 'included'|'topup'|'admin_grant', purchase_order_id?, teacher_plan_period_id?, expires_at?})` → `{credit_lot_id, remaining_amount}`. Maps `admin_grant→admin_granted`; throws on `P3401` (amount≤0) / `P3402` (missing required reference). Over `public.grant_credit_lot(...)`.
  - `spendCredits({teacher_id, amount, run_id})` → `{success, remaining_total}`. Over `public.spend_credits(...)`: atomic, all-or-nothing, requires an active plan, spends `included` lots first then earliest-expiring (`expires_at`, `created_at`, `id`), one `spend` `credit_transactions` row per touched lot, lot→`exhausted` at 0. Insufficient/inactive → `{success:false}` with zero writes. Ledger linkage via `reason='spend:run:'||run_id`, `batch_processing_run_id` NULL.
  - `realCreditChecker` / `createRealCreditChecker(client)` — read-only `inactive_plan` (no active plan) / `insufficient` (active plan, Σ active non-expired lot remaining < required) / `ok`. `createCredits(client)` binds the writers to an injected client (hermetic tests).
  - Wired into `apps/worker` processing-worker default (`run-once.ts`): `deps.creditChecker ?? realCreditChecker`. The injectable seam is unchanged; `p_credit_spend_per_answer` stays 0.
  - **Deferred:** real run-level deduction during grading (calling `spend_credits` inside `start_batch_processing_run` with a non-zero per-answer cost). Built + tested, not yet adopted (would flip credit-less committed Block 27/28 tests to held).
  - Service-only: `grant_credit_lot` / `spend_credits` are revoked from anon/authenticated, granted to service_role. `grant_credit_lot` does **not** verify the passed plan-period/order belongs to the teacher (trusted service callers; FK ensures existence) — a Block 35 caller must pass correct references.
- **Block 35 (admin refund/grant + step-up):**
  - **Step-up auth:** `apps/web/src/lib/api/step-up.ts` — stateless HMAC token (`ADMIN_STEP_UP_SECRET`, 5-min TTL, constant-time verify), minted by `POST /api/v1/admin/step-up` after password re-auth. Required (`X-Step-Up-Token`) + `Idempotency-Key` on every admin mutation. `requireBearerAdminSession` resolves the active `admin_users.id`.
  - `POST /api/v1/admin/credit-grants` {teacher_id, amount, reason} → `public.admin_grant_credits` (migration 027): reuses `grant_credit_lot` (`admin_granted` lot) + one atomic `admin_audit_logs` row. Beta's **primary** credit path.
  - `POST /api/v1/admin/refunds` {purchase_order_id, reason} → `public.admin_refund_order`: atomic refund of a `paid` order — revoke benefit via **clawback** (never delete/zero a lot: set `status='revoked'` + a `clawback` `credit_transactions` row of `-granted_amount`; plan → `revoked_at`/`_reason` + revoke included lot), insert `payment_refunds` (`requested`), flip order to `refunded`, append audit.
  - **Two balances (load-bearing):** *spendable* (Block 34 `realCreditChecker`, active non-expired lots only — a revoked lot drops out, so refunded credits stop being spendable) vs *admin accounting* `private.admin_credit_balance` = Σ remaining over ALL lots + Σ `clawback`/`admin_adjustment` deltas (may go **negative**, surfaced for follow-up). Worked: unspent refund → both 0; partial (remaining 250, granted 500) refund → spendable 0, accounting −250.
  - Light teacher `/teacher/billing` page shows spendable balance + plan + a beta "contact us" CTA (no live checkout). **Deferred:** live SSLCOMMERZ refund (manual; `payment_refunds` stays `requested`), Expo top-up, iOS Apple-IAP gating.
  - The admin RPCs trust `p_admin_user_id` (service-only; the route authenticates the admin + step-up before calling). SQLSTATEs `P3501`–`P3503`.

- **Block 41 (paper pack purchase + fulfillment, migration `030`):**
  - `POST /api/v1/payments/orders` and `POST /api/v1/payments/orders/:id/checkout-sessions` are now **role-aware**: a price-book entry's `purchase_type` decides the required role — `teacher_plan`/`teacher_topup` → teacher, `student_paper_pack` → student. Cross-role create → `403 PRODUCT_ROLE_FORBIDDEN`; cross-role checkout → `403 ORDER_FORBIDDEN`. `create-order.ts` fails fast (500) if a paper-pack entry resolves without a positive `papers_total`/`validity_days` (so a misconfigured product can never be paid for and then fail fulfillment).
  - Student price book: `packages/contracts/src/price-book/v1.ts` `PRICE_BOOK_STUDENT_V1` (`paper_pack_3` 39900 / `paper_pack_5` 59900 / `paper_pack_10` 99900 paisa; `granted_credits` 0; `validity_days` 30; `papers_total` 3/5/10; `product_category 'paper_pack'`). `resolvePriceBookEntry` resolves teacher **or** student products. `OrderItemSnapshot` gains `papers_total`/`payer_type`.
  - `fulfill_sslcommerz_webhook` (now in `030`) adds a `student_paper_pack` branch: reads `papers_total`/`validity_days` from the frozen `item_snapshot`, inserts one `paper_packs` row + one `paper_pack` `fulfillments` row, and writes **no** `credit_lots`/`credit_transactions`/`teacher_plan_periods` (the "no-leak" rule). `teacher_plan`/`teacher_topup` branches are byte-identical to 025. Order-level idempotency unchanged (`fulfillments.purchase_order_id UNIQUE`) + a `paper_packs(purchase_order_id)` partial-unique belt.
  - `paper_packs` table is owned by the **self-practice** module (see its compass); billing only writes it via the fulfillment RPC. `payer_type:'external'` is recorded but the student is always the beneficiary (external/parent-payer share-link deferred). Contract: `docs/workflows/block-41-paper-pack-contract.md`.

## allowed_dependencies

- `@bujhchi/types`
- `@bujhchi/shared`

## forbidden_dependencies

- `@bujhchi/db` from pure domain code
- payment provider SDKs in domain logic
- app UI code

## key_files

- `supabase/migrations/006_payments.sql`
- `supabase/migrations/008_queue.sql` (`enqueue_grading_job()` — atomic credit spend + enqueue)
- `supabase/migrations/013_rls_payments_notify_admin.sql`
- `packages/db/tests/smoke-09.mjs` (proves plan/credit/fulfillment chain and append-only guards)
- `packages/db/tests/rls-11.mjs`
- `packages/domain/src/billing/index.ts`
- `design/11-database-schema.md` §7–8 Teacher billing and payments
- `design/07-state-machines-submission-and-payment.md`

## non_obvious_patterns

- **Credit spend order is canonical**: included lots first; then topup lots by earliest `expires_at`; then `created_at ASC`; then `id ASC` as final tie-breaker. No spend of topup lots while teacher plan is inactive.
- **`credit_transactions` is append-only** — both UPDATE and DELETE are blocked by a trigger. Admin refunds use a `clawback` transaction (negative `delta_amount`) rather than deleting or modifying existing rows.
- **`payment_refunds` is also append-only** — same trigger protection. Refund state evolves via `status` field; old rows are never mutated.
- **Block 11 blocks all client writes to raw payment tables.** No authenticated client, including admin JWT clients, can directly insert a paid purchase order. Payment creation/fulfillment remains service/API-owned.
- **Webhook idempotency key must be derived AFTER signature validation**, not before. Deriving the key before validation would allow forged webhooks to pollute the `payment_webhook_events` dedup table and potentially block real callbacks.
- **`enqueue_grading_job()` is the only correct path for credit spend at grading time.** It atomically: (1) inserts `worker_jobs` ledger row, (2) verifies plan active with `SELECT FOR UPDATE` on `teacher_plan_periods`, (3) decrements `credit_lots.remaining_amount`, (4) inserts `credit_transactions` spend row, (5) calls `pgmq.send()`. The idempotency key prevents double-spend on replay.
- **Block 27 uses the credit seam with zero spend.** ProcessingWorker calls an injected `CreditChecker` and passes `p_credit_spend_per_answer = 0`, `p_credit_lot_id = null` into `start_batch_processing_run()` in Stage 1. That RPC still routes job enqueue through `enqueue_grading_job()`, but no `credit_transactions` spend rows are created until Block 34 supplies real lot/spend semantics.
- **`fulfillments.paper_pack_id` now has an FK** to `public.paper_packs(id)` ON DELETE RESTRICT (added in migration `030`, Block 41). The check constraint enforces non-null when `fulfillment_type = 'paper_pack'`.
- **Admin-granted plan periods do not require `purchase_order_id`** (nullable on `teacher_plan_periods`). But they still need a matching `credit_lot` with `origin = 'admin_granted'`.

## common_modification_recipes

- Read payment, credit, and refund design sections before changing billing rules.
- Keep provider-specific behavior in `packages/integrations`, not in domain exports.
- Update the consumer registry before changing any stable billing surface.
- Any new `transaction_type` value needs to be added to the CHECK constraint on `credit_transactions`.

## what_breaks_if_wrong

Teachers can be charged incorrectly, credits can drift, or fulfillment and refund state can become unrecoverable.
