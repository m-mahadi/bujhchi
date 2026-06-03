# @bujhchi/credits

Runtime credit primitives for teacher billing (Block 34). Thin TypeScript wrappers over the
service-only SQL RPCs in `supabase/migrations/026_credit_grant_spend.sql`; the SQL owns atomicity.

## Exports (`src/index.ts`)

- `grantCredits({ teacher_id, amount, origin, purchase_order_id?, teacher_plan_period_id?, expires_at? })`
  → `{ credit_lot_id, remaining_amount }`. Creates one `credit_lots` row + its `credit_transactions`
  `grant`. Maps API origin `admin_grant` → DB `admin_granted`; defaults `expires_at` to now()+90d.
  Throws on `P3401` (amount ≤ 0) / `P3402` (missing required reference).
- `spendCredits({ teacher_id, amount, run_id })` → `{ success, remaining_total }`. Atomic, all-or-nothing
  multi-lot spend: requires an active plan, spends `included` lots first then earliest-expiring, writes
  one `spend` ledger row per touched lot. Insufficient/inactive → `{ success: false }` with **zero**
  writes. Ledger linkage via `reason = 'spend:run:<run_id>'`.
- `realCreditChecker` / `createRealCreditChecker(client)` — the Block 01 `CreditChecker`: `inactive_plan`
  (no active plan) / `insufficient` (active plan, Σ active non-expired lot remaining < required) / `ok`.
  Passes the Block 12 hermetic `CreditChecker` contract suite.
- `createCredits(client)` — binds `grantCredits`/`spendCredits` to an injected service client (hermetic
  tests). The top-level helpers build a service client from `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY`.

## Boundaries

- Service-role only: the underlying RPCs are revoked from `anon`/`authenticated`. Never import this from
  UI or pure-domain code.
- `realCreditChecker` is wired into the `apps/worker` processing worker's default (Block 34). Run-level
  credit **deduction** during grading is a tracked follow-up (built + tested via `spendCredits`, not yet
  adopted into `start_batch_processing_run`).
- Admin grant/refund go through `@bujhchi/`-external admin RPCs (Block 35, migration 027); `grantCredits`
  is the standalone path reused by the admin grant.

## Scripts

- `pnpm --filter @bujhchi/credits typecheck`
- `pnpm --filter @bujhchi/credits test` — behavioral suite against the local Supabase stack.
