# Block 41 — Paper pack purchase + fulfillment — Interface Contract & Spec Pack

- **Block:** 41 · **Mode:** 🔴 Rigorous · **Type:** api · **Stage:** 4 (student self-practice) · **Depends on:** 33, 13
- **owner:** Monir (final authority). **Planner/contract:** Claude Opus. **Implementer:** Codex (blind to hidden tests). **Reviewer:** OpenCode Kimi. **Test runner:** terminal/CI.
- **last_verified (schema reads):** 2026-06-04 @ `27a70e3`

> Role separation: Opus authored this contract; Opus does **not** implement and does **not** approve. Hidden behavioral tests are authored separately and the implementer never sees them.

---

## 1. Purpose

Let a **student** buy a paper pack (3/5/10 papers) through the **same** SSLCOMMERZ order/checkout endpoints teachers already use (Block 32), and have the Block 33 webhook fulfillment create a `paper_packs` row instead of a credit lot — exactly once per paid order.

## 2. Scope

**Adds:**
- A `paper_packs` table (the only new table; design/11 §9).
- Student product types `paper_pack_3 | paper_pack_5 | paper_pack_10` in the price book + contracts.
- Role-aware order creation + checkout: students buy paper packs; teachers buy plan/top-ups; neither can buy the other's products.
- A `student_paper_pack` branch in the existing `fulfill_sslcommerz_webhook` RPC that creates the `paper_packs` row + a `paper_pack` fulfillment.
- The deferred `fulfillments.paper_pack_id → paper_packs.id` foreign key.

**Does not add** (see §9 Non-goals): paper-pack *consumption* (Block 42), self-practice tables, external-payer share-link/token mechanics, a student GET paper-packs endpoint, Apple IAP, live SSLCOMMERZ.

## 3. Pre-existing surfaces this builds on (verified)

- `purchase_orders` already allows `purchase_type = 'student_paper_pack'` and constrains `student_paper_pack ⇒ beneficiary_type = 'student'` (migration 006, lines 37–60). Columns `student_id`, `payer_email`, `payer_name` already exist.
- `fulfillments` already allows `fulfillment_type = 'paper_pack'` with `paper_pack_id NOT NULL` and a partial index (006, lines 288–345). The FK to `paper_packs` is **not yet present** (table didn't exist) — this block adds it.
- `fulfill_sslcommerz_webhook` (025) handles `teacher_plan` / `teacher_topup` and raises `P3301` for any other `purchase_type` (the `else` branch). This block adds the `student_paper_pack` branch and otherwise leaves the function byte-identical.
- `private.current_student_id()` (009) resolves the calling student. `requireBearerStudentSession` / `requireBearerTeacherSession` / `resolveAppRole` exist (`apps/web/src/lib/api/require-bearer-session.ts`).
- Pricing (design/04 §"Student paper packs"): **3 → Tk 399**, **5 → Tk 599**, **10 → Tk 999**; unused-pack expiry **30 days**.

---

## 4. Public surface

### 4.1 `POST /api/v1/payments/orders` (MODIFIED — now role-aware)

Auth: an **active teacher OR active student** bearer session. `Idempotency-Key` required (unchanged).

Request (extends Block 32):
```ts
interface CreateOrderRequest {
  product_type:
    | 'plan_monthly' | 'topup_500' | 'topup_1500' | 'topup_3000' | 'topup_5000'  // teacher
    | 'paper_pack_3' | 'paper_pack_5' | 'paper_pack_10';                          // student
  payer_type?: 'self' | 'external';   // paper_pack only; default 'self'; see §9
}
```

Behavior:
- Resolve the caller's active app role (teacher | student).
- Resolve `product_type` against the active price book. Unknown → `INVALID_PRODUCT_TYPE` (400).
- **Role gate:** `teacher_plan`/`teacher_topup` require role `teacher`; `student_paper_pack` requires role `student`. Mismatch → `PRODUCT_ROLE_FORBIDDEN` (403). (Teachers cannot buy paper packs; students cannot buy top-ups.)
- `payer_type` is accepted only meaningfully for paper packs; invalid enum value → `VALIDATION_FAILED` (400). For teacher products it is ignored.
- Server snapshots price into `purchase_orders.item_snapshot` (client can never set amount). For a paper pack the order is written with `beneficiary_type='student'`, `student_id`, `purchase_type='student_paper_pack'`, `amount_paisa = list price`, `payer_email/name` from the student profile (for `self`).
- Per-user idempotency scope (teacher id or student id), `expires_at = now()+30min`, `status='pending'`.

Response (`201`, extends Block 32 — `granted_credits` is `0` and `papers_total` is set for packs):
```ts
interface CreateOrderResponse {
  order_id: string;
  product_type: ProductType;
  amount_paisa: number;
  currency: 'BDT';
  price_book_version: string;
  granted_credits: number;       // 0 for paper packs
  papers_total: number | null;   // N for paper packs, null for teacher products
  validity_days: number;         // 30 for paper packs
  validity_window_days: number | null;
  discount_code: string | null;
  discount_amount_paisa: number; // 0
  channel: 'web';
  status: 'pending';
  expires_at: string;
}
```
Stability class: `beta`. Idempotency: per-user `(scope, Idempotency-Key)` → identical replay returns the same `order_id`, no new order.

### 4.2 `POST /api/v1/payments/orders/:order_id/checkout-sessions` (MODIFIED — now role-aware)

Auth: active teacher OR active student. No body. Ownership: the order's `teacher_id` (teacher caller) or `student_id` (student caller) must equal the caller. Non-owner → `ORDER_FORBIDDEN` (403). Unknown order → `ORDER_NOT_FOUND` (404). Non-pending/expired → `ORDER_NOT_CHECKOUTABLE` (409). Customer fields (`cus_name/email/phone`) are taken from the caller's teacher/student profile. Returns `{ payment_attempt_id, redirect_url }` from the (fake, env-gated real) gateway. Behavior otherwise identical to Block 32.

### 4.3 `fulfill_sslcommerz_webhook(...)` (MODIFIED — adds the paper_pack branch)

When `purchase_orders.purchase_type = 'student_paper_pack'`, in the same atomic transaction that marks the order paid + the attempt succeeded:
- read `papers_total` and `validity_days` from `item_snapshot`;
- insert one `paper_packs` row: `student_id = order.student_id`, `purchase_order_id = order.id`, `papers_purchased = papers_total`, `papers_remaining = papers_total`, `purchased_at = now()`, `expires_at = now() + validity_days days`, `status = 'active'`;
- insert one `fulfillments` row: `fulfillment_type = 'paper_pack'`, `paper_pack_id = <new>`, `status = 'fulfilled'`.

Idempotency is unchanged and **order-level**: a replay (even with a different `tran_id`) finds the existing fulfillment first and returns `already_fulfilled` with **no** second `paper_packs` row. A snapshot missing/`≤0` `papers_total` raises (rolls back → handler 500) — never a half-fulfilled pack. The `else` (genuinely unknown `purchase_type`) still raises `P3301`. All `teacher_plan`/`teacher_topup` behavior is byte-identical to migration 025.

**No-leak rule (load-bearing — resolves spec-audit #5):** the `student_paper_pack` branch must insert **only** the `paper_packs` row + the `paper_pack` `fulfillments` row. It must **not** insert any `credit_lots`, `credit_transactions`, or `teacher_plan_periods` row, and must not reference `v_order.teacher_id` (null for a student order). A blind copy-paste from the teacher branch is a contract violation.

### 4.4 `paper_packs` table (NEW — design/11 §9)

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `student_id` | uuid NOT NULL → students(id) ON DELETE RESTRICT | |
| `purchase_order_id` | uuid → purchase_orders(id) ON DELETE RESTRICT | nullable (admin-granted packs later) |
| `papers_purchased` | integer NOT NULL | `CHECK > 0` |
| `papers_remaining` | integer NOT NULL | `CHECK >= 0 AND <= papers_purchased` |
| `purchased_at` | timestamptz NOT NULL DEFAULT now() | |
| `expires_at` | timestamptz NOT NULL | 30 days from purchase |
| `status` | text NOT NULL DEFAULT 'active' | `CHECK in ('active','exhausted','expired','revoked')` |
| `created_at`/`updated_at` | timestamptz NOT NULL DEFAULT now() | `set_updated_at` trigger |

Indexes: `(student_id, status, expires_at)`; **unique partial** `(purchase_order_id) WHERE purchase_order_id IS NOT NULL` (defense-in-depth idempotency atop `fulfillments` UNIQUE). FK added: `fulfillments.paper_pack_id → paper_packs(id)`.

**RLS:** enable RLS; a student may `SELECT` only their own packs (`student_id = private.current_student_id()`); **no** client INSERT/UPDATE/DELETE (service-role only — fulfillment writes). Mirrors the admin-only/own-read pattern of the other payment tables.

Data class: `confidential` (student commercial entitlement). Auth: student-own read; service write. The `fulfillments.paper_pack_id` FK is added with `ON DELETE RESTRICT` (consistent with the table's other target FKs — resolves spec-audit #10).

## 4.5 Snapshot & price-book write-shape + spec-audit resolutions (Kimi, 2026-06-04)

The spec freeze raised 12 points; all are resolved here authoritatively.

- **(#1, #4) Price-book + snapshot shape (CRITICAL).** `PriceBookEntry` gains an optional `papers_total?: number`; paper-pack entries set `granted_credits: 0`, `validity_days: 30`, `papers_total: 3|5|10`, `purchase_type: 'student_paper_pack'`, `product_category: 'paper_pack'`. `OrderItemSnapshot` gains `papers_total?: number` and `payer_type?: 'self'|'external'`. The create-order handler **must** freeze this exact JSON for a pack: `{ price_book_version, product_type, purchase_type:'student_paper_pack', list_price_paisa, discount_amount_paisa:0, net_price_paisa, granted_credits:0, validity_days:30, papers_total:N, payer_type, channel:'web' }`. Fulfillment reads `papers_total` and `validity_days` from it.
- **(#2) `payer_type` validation.** The enum is **always validated when present** — a value outside `{self,external}` → `VALIDATION_FAILED` (400) for any product. It is only *behaviorally meaningful* for paper packs; for teacher products a present-and-valid value is accepted and ignored. (No contradiction: validate always, act only for packs.)
- **(#3, #6) Payer + customer fields.** `purchase_orders.payer_email/payer_name` are nullable; for **both** `self` and `external` in Block 41 they are set from the **student** profile (`students.email`/`full_name`) — the student is always the beneficiary; `external` carries no separate identity yet. Checkout `cus_name = students.full_name`, `cus_email = students.email`, `cus_phone = students.phone ?? '01700000000'` (same placeholder the teacher path already uses; `students.phone` is nullable).
- **(#9) `validity_window_days`.** For packs the response sets `validity_window_days = validity_days = 30` (mirrors the teacher handler, which sets it from `entry.validity_days`).
- **(#11) Discounts.** Block 41 supports **no** discounts for packs: `discount_amount_paisa = 0`, `net_price_paisa = list_price_paisa`; any client-sent `discount_code` is ignored (Block 32 has no discount logic either). `discount_code` in the response is `null`.
- **(#7) Admin refund of paper packs is OUT OF SCOPE.** Block 35's `admin_refund_order` is **not** extended here; it remains a teacher plan/credit-lot path. Refund/revocation of a `paper_packs` entitlement is deferred (a later block) — see §9. The implementer must not touch `admin_refund_order` or migration 027.

---

## 5. Invariants

1. Exactly one `paper_packs` row and one `fulfillments` row per **paid** paper-pack order (idempotent under webhook replay).
2. A `paper_packs` row's `papers_remaining` starts equal to `papers_purchased` and never exceeds it (CHECK).
3. A teacher can never obtain a `paper_packs` row; a student can never obtain a `credit_lots`/`teacher_plan_periods` row (role gate + beneficiary constraints).
4. No order is marked `paid` by any client role — only the service fulfillment path (025 guard trigger, unchanged).
5. Pricing/quantity come from the frozen `item_snapshot`, never live config.
6. All existing teacher plan/top-up order, checkout, and fulfillment behavior is unchanged (byte-identical RPC branches; additive contract/handler changes).

## 6. Allowed / forbidden dependencies

- **allowed:** `@bujhchi/contracts` (price book), `@bujhchi/db` types, the service-role Supabase client, existing `api/*` helpers (idempotency, rate-limit, bearer session), `@bujhchi/integrations` gateway (checkout only).
- **forbidden:** any `self_practice_*` table or module (Block 42+); Apple IAP SDK; live provider credentials in code; touching grading/RLS for non-payment tables; mutating existing migrations 006/025 in place (extend via new migration only).

## 7. `codex_scope` (exact files the implementer may create/modify)

```
supabase/migrations/030_paper_packs.sql                 (new)
packages/contracts/src/payments.ts                      (modify)
packages/contracts/src/price-book/v1.ts                 (modify)
packages/contracts/src/price-book/index.ts              (modify)
packages/contracts/src/index.ts                         (modify — only if new exports need re-export)
apps/web/src/lib/api/errors.ts                          (modify — add PRODUCT_ROLE_FORBIDDEN to the ApiErrorCode union)
apps/web/src/lib/payments/create-order.ts               (modify)
apps/web/src/lib/payments/checkout.ts                   (modify — student-aware ownership + load student cus_* fields for student orders)
```

> **Codex review folded in (2026-06-04, grounded pass):** `apps/web/src/lib/api/errors.ts` added to scope — `errorResponse`'s `code` param is the typed `ApiErrorCode` union, so the new `PRODUCT_ROLE_FORBIDDEN` must be registered there or the build fails. Checkout must source `cus_name/email/phone` from the **student** profile for student orders (else null/teacher-leaking gateway payload). The order/route files (`app/api/v1/payments/.../route.ts`) need **no** change — role logic lives in the handlers they already call. Idempotency ordering confirmed sound: 025 locks the order `FOR UPDATE` then checks fulfillment-exists and returns `already_fulfilled` before any insert, so replay is a clean no-op, not a constraint-exception retry.
Out of scope (NOT Codex): `packages/db/src/types.ts` (regenerated by `pnpm db:types`), every file under `apps/web/tests/**` and any other test file (**hidden tests are authored separately; the implementer must not create or read them**), docs/compass/registry (updated post-acceptance by the librarian step).

## 8. Behavioral Test Spec (chains — public surface only; ≥2 causally linked observables each)

```
chain: student-buys-3-pack-then-fulfilled
  given: an active student
  steps:
    - action: POST /api/v1/payments/orders {product_type:'paper_pack_3'} + Idempotency-Key
      observable: 201, product_type='paper_pack_3', papers_total=3, amount_paisa=39900, status='pending'
    - action: POST /api/v1/payments/orders/:id/checkout-sessions
      observable: 201, response has redirect_url + payment_attempt_id
    - action: deliver a valid signed SSLCOMMERZ IPN for that order/attempt (test harness)
      observable: webhook 200; the order is now paid and a single paper pack with papers_remaining=3 exists for the student (observed via the student's own read path / service assertion in the harness)

chain: paper-pack-webhook-replay-idempotent
  given: a paid paper-pack order that already fulfilled
  steps:
    - action: re-deliver the same IPN
      observable: webhook 200, result 'already_fulfilled'
    - action: re-deliver the IPN with a different tran_id, same order
      observable: webhook 200, still exactly one paper pack for that order (no second row)

chain: order-create-idempotent-per-key
  given: an active student
  steps:
    - action: POST orders {paper_pack_5} with Idempotency-Key K
      observable: 201, capture order_id O, papers_total=5
    - action: POST orders {paper_pack_5} with the same Idempotency-Key K
      observable: 201, identical order_id O (no second order)

chain: teacher-cannot-buy-paper-pack
  given: an active teacher
  steps:
    - action: POST orders {product_type:'paper_pack_3'} + Idempotency-Key
      observable: 403 PRODUCT_ROLE_FORBIDDEN
    - action: (control) POST orders {product_type:'topup_500'} + Idempotency-Key
      observable: 201 (teacher product still works)

chain: student-cannot-buy-topup
  given: an active student
  steps:
    - action: POST orders {product_type:'topup_500'} + Idempotency-Key
      observable: 403 PRODUCT_ROLE_FORBIDDEN
    - action: (control) POST orders {product_type:'paper_pack_10'} + Idempotency-Key
      observable: 201, papers_total=10, amount_paisa=99900

chain: unknown-product-type
  given: an active student
  steps:
    - action: POST orders {product_type:'paper_pack_7'} + Idempotency-Key
      observable: 400 INVALID_PRODUCT_TYPE
    - action: POST orders {product_type:'paper_pack_5'} + Idempotency-Key
      observable: 201

chain: external-payer-does-not-change-beneficiary
  given: an active student
  steps:
    - action: POST orders {product_type:'paper_pack_3', payer_type:'external'} + Idempotency-Key
      observable: 201, papers_total=3, status='pending' (order accepted)
    - action: deliver a valid signed IPN for that order/attempt (harness), then read the student's own packs
      observable: webhook 200; exactly one paper pack with papers_remaining=3 belongs to THIS student (external payer never becomes the beneficiary)

chain: cross-role-checkout-forbidden  (resolves spec-audit #12)
  given: a teacher's pending order O_t and a student session
  steps:
    - action: student calls POST /api/v1/payments/orders/O_t/checkout-sessions
      observable: 403 ORDER_FORBIDDEN (student does not own a teacher order)
    - action: (control) the same student creates a paper_pack_3 order and checks it out
      observable: 201 with redirect_url (student can check out their own order)
```

## 9. Non-goals (boundary — stop conditions if approached)

- **Paper-pack consumption / `papers_remaining` decrement** — Block 42 (self-practice session setup) owns the `SELECT FOR UPDATE` decrement. Block 41 only creates packs.
- **External-payer mechanics:** `payer_type:'external'` is **accepted, validated, and recorded** in `item_snapshot.payer_type`, but produces **no distinct server behavior** — the student remains the beneficiary and the gateway hosted page accepts any card. The parent/external-payer **share-link / token page / QR** is a later August surface and is out of scope here.
- **Student GET paper-packs read endpoint** — not required by the build-order "Done when"; Block 42+ self-practice reads packs. (Student RLS read is enabled so a future read is trivial.)
- **Apple IAP** pack purchase on iOS; **live SSLCOMMERZ** (fake gateway as in all prior payment blocks); `self_practice_*` tables.
- **Admin refund / revocation of a paper pack** — Block 35's `admin_refund_order` (migration 027) is **not** extended to `student_paper_pack` orders here; paper-pack refund + `paper_packs.status='revoked'` is a later block. Do not touch migration 027 or the refund handler.

## 10. Failure Taxonomy

```
INVALID_PRODUCT_TYPE        http 400 caller_fault:true  retryable:false  — product_type not in the price book. do_not_leak:[price-book internals]
PRODUCT_ROLE_FORBIDDEN      http 403 caller_fault:true  retryable:false  — caller role may not buy this product. do_not_leak:[other role's product list]
VALIDATION_FAILED           http 400 caller_fault:true  retryable:false  — payer_type not in {self,external} / malformed body.
IDEMPOTENCY_KEY_REQUIRED    http 400 — missing/invalid Idempotency-Key (unchanged).
IDEMPOTENCY_KEY_REUSED      http 422 — same key, different body (unchanged).
IDEMPOTENCY_IN_PROGRESS     http 409 — concurrent same-key request (unchanged).
ORDER_NOT_FOUND             http 404 — checkout on unknown order (unchanged).
ORDER_FORBIDDEN             http 403 — checkout on an order the caller doesn't own (unchanged).
ORDER_NOT_CHECKOUTABLE      http 409 — order not pending / expired (unchanged).
GATEWAY_INIT_FAILED         http 502 — gateway session init failed (unchanged).
RATE_LIMIT_EXCEEDED         http 429 — per-IP budget exceeded (unchanged).
(RPC) P3301                  unsupported purchase_type (now only for genuinely unknown types). do_not_leak:[sql state, table internals]
WEBHOOK_FULFILLMENT_ERROR   http 500 caller_fault:false retryable:true (provider retries) — snapshot missing/≤0 papers_total (or any RPC raise) → full rollback, no fulfillment. Observable: webhook responds 500, order stays unpaid, no paper pack created. do_not_leak:[sql state, snapshot internals] (resolves spec-audit #8)
(RPC) result 'already_fulfilled' — webhook replay no-op (unchanged).
```

## 11. Risk notes / blast radius

- **Consumer Registry surfaces touched:** `payments_service.POST_orders`, `payments_service.POST_checkout_sessions`, `fulfill_sslcommerz_webhook`, `OrderItemSnapshot`, `CreateOrderResponse`, price book. Existing consumers: the teacher billing UI + webhook handler. Changes are **additive** (new optional `papers_total`/`payer_type`; new product enum members; role-aware auth that is a strict superset for teachers). Teacher flows must remain green — the teacher control steps in §8 guard this.
- **Schema migration:** new table + additive FK + `CREATE OR REPLACE` of one function. Backward-compatible; no data backfill. Rollback = drop migration 030 (the function reverts to 025's definition; the new table is unreferenced by older code).
- **Idempotency double-guard:** `fulfillments.purchase_order_id UNIQUE` (primary) + `paper_packs(purchase_order_id)` unique partial (secondary). Both must hold under replay.
- **STRIDE / authz:** the role gate must be server-side (never trust client role claims); a student must not read another student's packs (RLS `current_student_id()`); a student must not check out a teacher's order (ownership on `student_id`).

## 12. Rollout / rollback

- **Rollout:** direct migration (030) + additive code. Fake gateway path only (no live creds). No feature flag needed — student paper-pack UI is not yet surfaced (the API exists; the coming-soon shell stays per doc 10). 
- **Rollback:** revert the code diff and drop migration 030's `paper_packs` table + the `fulfillments.paper_pack_id` FK. **Caveat (safety review #2):** dropping 030 does **not** auto-revert `fulfill_sslcommerz_webhook` to its 025 body — a true rollback must also re-run migration 025's `CREATE OR REPLACE` (or ship a down-migration that does). This is harmless in the forward-only beta because the teacher branches are byte-identical and the `student_paper_pack` branch only fires for student orders (which can't be created once the create-order code is reverted); the only residual risk is a stale function referencing the dropped `paper_packs` table if a `student_paper_pack` order somehow still existed (e.g. restored from backup). Re-running 025 closes that.

## 13. Validation commands (terminal/CI is the authority)

```powershell
pnpm exec supabase db reset --workdir .      # 030 applies clean
pnpm db:types                                 # regenerate; paper_packs present, no drift
pnpm --filter @bujhchi/db typecheck
pnpm rls:11                                    # existing payment RLS still green
pnpm --filter apps-web test                    # incl. hidden paper-pack chains + existing payments/webhook
pnpm typecheck
pnpm check:docs
git diff --check
```

## 14. Release Readiness (high-risk — completed by Monir before acceptance)

Payments + migration + multi-file backend → every item answered: contract frozen, spec audit clean, contract+safety review clean, hidden tests pass, idempotency tested with duplicate IPN, no forbidden deps, no out-of-scope files, RLS verified, rollback safe.
