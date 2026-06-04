# Launch Readiness — July 23, 2026 Teacher Beta

**Block 40 deliverable.** This runbook checks off every gate in
`design/10-release-staging-and-scope-cuts.md` → "Quality gates for July 23, 2026", with
evidence. It is the single place an operator confirms the private teacher launch is safe to
turn on.

Block 40 is a 🟢 Lean **research** block: it does not add product behaviour, it verifies and
documents the gates that don't naturally land in a feature block (load test, backup/restore
drill, credential rotation, signed-URL rate limits, server-side upload size limits).

## Status legend

| Symbol | Meaning |
|---|---|
| ✅ VERIFIED | Proven by committed tests and/or code in this repo (CI-enforced where noted) |
| 🟡 PARTIAL | Core proven locally; a named remainder is owed |
| ⏳ PENDING-STAGING | Needs a provisioned staging deployment and/or a live provider; procedure (and script, where relevant) is ready |
| 👤 FOUNDER | Needs a founder/product decision or sign-off, not code |

**Environment note (load-bearing):** as of 2026-06-04 there is **no provisioned staging
deployment** and **no live SSLCOMMERZ subscription or real AI grading credential** wired —
these are deliberately deferred until after beta proves product-market fit (see
`docs/ai/block-status.md` → "Payment strategy" and the Block 36 contract). CI runs the full
test + RLS + migration + offline-eval matrix against a local Dockerised Supabase only
(`.github/workflows/ci.yml`). Every gate below is therefore marked with what is **proven
now** vs. what must be **executed on staging before live paid usage**. The PENDING-STAGING
gates are the explicit pre-paid-launch checklist.

---

## Gate checklist

### 1. 👤 Launch subjects fixed, confirmed, and named before July 23

Each launch subject needs (a) a written name in the design set, (b) golden prompt evals
meeting the grading threshold, (c) one full assignment loop run end-to-end on a real mark
scheme.

- (b) is **VERIFIED** for the general-mechanics grading prompt — see Gate 2 / Gate 9.
- (a) and (c) are a **founder decision** + the prelaunch slice in `design/10` §"Internal
  prelaunch slice" (≥3 teachers, repeat loop, threshold met). Not a code gate.

**Owed:** founder names the launch subject(s) in writing and runs the prelaunch slice.

### 2. ✅ Grading quality clears the golden-eval threshold (offline)

- Offline gate **passes**: `pnpm eval:gate` → `eval gate OK: 18/21` (0.857 ≥ 0.80 min pass
  rate). **Re-run this session 2026-06-04.**
- Enforced in CI (`.github/workflows/ci.yml` → "Eval gate (offline, no secrets)").
- Gate logic recomputes the pass rate from `evals/gate/block-06.v2-general-mechanics.json`
  vs. the Opus-graded gold `evals/gold/block-06-gold-v1.json` and blocks on
  version/model/fingerprint/coverage/duplicate mismatch (`packages/grading/evals/gate.ts`).

**Note:** "before any **live paid** grading traffic" — live grading stays gated/deferred
(Block 36 `teacher_feature_flags` + `USE_REAL_GRADING` + kill switch), so this threshold is
enforced before the switch is ever flipped.

### 3. ✅ RLS test matrix passes for all actor classes

- `pnpm rls:10` (`packages/db/tests/rls.mjs`) + `pnpm rls:11`
  (`packages/db/tests/rls-11.mjs`) cover teacher, student, admin, service role, expired
  teacher (inactive plan), suspended/cross-actor, and anonymous/external.
- CI-enforced ("Block 10 RLS test", "Block 11 RLS test"), run against local Supabase.

### 4. 🟡 Payment sandbox / webhook replay → exactly one fulfillment + one grant

- **VERIFIED (hermetic):** `apps/web/tests/webhook.test.ts` (Block 33) proves replay of the
  same IPN, and replay with a different `tran_id` but the same `order_id`, both yield
  exactly one `fulfillments` row + one `credit_transactions` grant — order-level
  idempotency via `fulfillments.purchase_order_id UNIQUE` (migration 025). Invalid
  signature → 400, unknown order → 404, mid-transaction DB error → 500 full rollback.
- ⏳ **PENDING-STAGING:** the same replay against the **live SSLCOMMERZ sandbox** (real IPN
  POST + `validationserverAPI` callback) is owed once the subscription exists. No code
  change needed beyond setting `SSLCOMMERZ_*` — see `docs/ai/block-status.md` §Payment
  strategy.

### 5. ✅ Payment support: refunds / revocations / manual grants / restores are ledgered + audited

- `apps/web/tests/admin.test.ts` (Block 35) proves admin grant + refund go through RPCs
  (`admin_grant_credits`, `admin_refund_order`, migration 027) that **never delete/zero** a
  lot: refund sets `status='revoked'` + a `clawback` ledger row, plan refund sets
  `revoked_at`/`_reason`, every action writes one atomic `admin_audit_logs` row.
- `credit_transactions`, `payment_refunds`, `admin_audit_logs` are append-only
  (UPDATE/DELETE blocked by trigger — migration 006/007).

### 6. ✅ Credit spend + processing enqueue is atomic and idempotent under retry

- `packages/credits/tests/credits.test.ts` (15 blinded tests, Block 34): `spend_credits` is
  all-or-nothing multi-lot under `for update`; a real `FOR UPDATE`+aggregate bug was caught
  and fixed.
- `apps/worker/tests/processing-worker.test.ts` (Block 27): `start_batch_processing_run`
  creates exactly one run per delivery and enqueues one grading job per current upload,
  idempotent on retry (re-read under the delivery lock no-ops).

### 7. 🟡 Fake/local worker E2E: create/deliver → join/upload → process → release → Class Diagnosis

- **VERIFIED (integration):** the full chain is covered across worker integration suites
  with fake adapters — `processing-worker.test.ts` → `grading-worker.test.ts` (writes
  grades, atomic last-job release) → `notification-worker.test.ts` (consumes
  `RunCompletedEvent`, persists `class_diagnosis_snapshot`) → `dead-letter-retry.test.ts`
  (kill-switch dead-letter → admin retry → re-grade → run completed). Upstream
  create/deliver/join/upload covered by `apps/web` suites (`assignments`, `enrollments`,
  `uploads`, `submissions`).
- ⏳ **PENDING-STAGING:** a single Playwright smoke that walks the whole loop through the
  real web/Expo clients in one run (`design/13` §"Merge-to-main or staging" → Playwright
  smoke). The behaviour is proven; the end-to-end *single-run* harness is owed.

### 8. ✅ Signed upload/URL: private, short-lived, rate-limited, authorized through metadata

- **Private:** buckets created with no public/authenticated SELECT policy → unauthenticated
  GET returns 403 (`answer-images` migration 021; `assignment-*` migration 018).
- **Short-lived:** evidence signed URLs are 120s TTL (`apps/web/src/lib/evidence/handler.ts`,
  Block 31); answer upload URLs are short-lived per Block 25.
- **Rate-limited:** every signed-URL endpoint calls `checkRateLimit`
  (`apps/web/src/lib/api/rate-limit.ts`): `uploads:initiate`, `uploads:finalize`,
  `evidence:answer-image`, `assignments:material-read-urls`. Verified by reading each
  handler this session.
- **Authorized through metadata:** `GET /api/v1/evidence/answer-images/:id` resolves
  ownership (teacher-owner OR uploading-student) via service-client lookup before signing —
  `answer_upload_images` is admin-only under RLS. Tests: `apps/web/tests/evidence.test.ts`,
  `apps/web/tests/uploads.test.ts`.

### 9. ✅ Prompt registry static checks + golden evals pass for production prompts

- `packages/grading` registry (`getPrompt`/`ACTIVE_PROMPT_VERSION`/fingerprint) +
  scorer + gate suites pass in `pnpm test:grading` (CI "Grading vitest").
- Offline `pnpm eval:gate` is a separate CI step (see Gate 2). The fingerprint guard blocks
  an in-place prompt edit that skips a version bump.

### 10. 🟡 Data-quality checks: tag normalization, analytics eligibility, diagnosis denominators, stale snapshots

- **VERIFIED:** `apps/web/tests/class-diagnosis.test.ts` + the pure
  `domain.grading.generateClassDiagnosis` cover eligible/excluded counts (analytics
  eligibility + diagnosis denominators) and the idempotent `is null` guard makes a redeliver
  a no-op (stale-snapshot safety, Block 30).
- 🟡 **Owed:** a dedicated tag-normalization assertion suite (weak-point tags are aggregated
  in the diagnosis domain; a focused normalization/casing test would close this fully).

### 11. 🟡 AI provider calls are cost-instrumented before real paid grading

- **VERIFIED (code):** `instrumentGrader` (Block 36, `packages/grading`) records one
  `ai_provider_calls` row per real call (USD micros) and fires a >2× baseline cost alert;
  covered by the grading instrument tests.
- ⏳ **PENDING-STAGING:** exercising it against the **real** Vertex/Gemini call in staging
  (`USE_REAL_GRADING=true`) — deferred with the AI credential.

### 12. ✅ Purchase-order snapshots preserve price-book version, discount, credits, validity, channel

- `apps/web/tests/payments.test.ts` (Block 32): the server resolves price from price-book v1
  (`packages/contracts/src/price-book/v1.ts`) and snapshots it into
  `purchase_orders.item_snapshot`; client-sent amounts are ignored. Fulfillment reads
  credits/validity from that frozen snapshot (Block 33).

### 13. ⏳ Basic load test: join-code spikes, deadline uploads, processing pickup, signed-URL bursts

- **Script ready:** `scripts/load/run.mjs` (`pnpm load:test <scenario>`) drives the three
  spike scenarios named in `design/13` §"Before paid launch": `join-spike` (1000 students /
  60s → `POST /api/v1/enrollments/join`), `upload-burst` (`POST /api/v1/uploads/initiate`),
  and `signed-url` (`GET /api/v1/evidence/answer-images/:id`). Dependency-free (Node 20
  `fetch`), reports p50/p95/p99 + status histogram + RPS, exits non-zero on any ≥500/network
  error so it can gate CI on staging.
  **Driver guard:** the script also exits non-zero on unexpected 4xx responses (401/403/404/422);
  429 is allowed only for intentional rate-limit probes.
- ⏳ **PENDING-STAGING:** execution requires a deployed target + bearer tokens for seeded
  actors. Procedure:
  1. Deploy to staging; `pnpm db:seed`-style fixtures scaled to ~1000 students.
  2. Mint bearer tokens for the seeded students/teacher into a `tokens.json`; build a
     `targets.json` of join codes / `submission_answer_id`s / `answer_image_id`s.
  3. `BASE_URL=https://staging… pnpm load:test join-spike --count=1000 --concurrency=200 --tokens=tokens.json --targets=targets.json`
     (then `upload-burst`, then `signed-url`).
  4. **Pass thresholds (proposed, confirm before July 23):** p95 < 1s on reads, p95 < 2.5s
     on writes, zero 5xx, rate-limit 429s only above the configured per-IP budgets (not on
     legitimate distinct actors).
  5. Paste the run output + a dashboard screenshot below.

### 14. ✅ Mobile-capable API contracts for teacher surfaces

- Result-ready notifications, Class Diagnosis, Full Results, and Student Progress are served
  by JSON `/api/v1` route handlers + Expo push registration
  (`POST /api/v1/push/register`, Block 38) — none depend on web-only delivery. Class
  Diagnosis / Full Results / Student Progress data loaders return plain JSON consumed by both
  web and the Expo client. Push payloads are sanitized (type + IDs only).

### R. ⏳ Backup/restore drill + credential-rotation runbook complete before paid usage

> **Blocking gate for live payments** (`design/10`, last July bullet).

- **Runbooks authored:** `docs/runbooks/backup-restore-drill.md` and
  `docs/runbooks/credential-rotation.md` (this block).
- ⏳ **PENDING-STAGING:** a live execution of the backup→mutate→restore→verify drill on a
  real staging Supabase project (PITR tier), and a first real rotation pass. Paste results
  (backup ID, restore timestamp, RTO/RPO, screenshots) into those runbooks and link here.

---

## Summary: what is proven now vs. owed before live paid usage

**Proven in-repo / CI now (✅):** golden-eval threshold (offline), RLS matrix, hermetic
webhook idempotency, payment-support ledger/audit, credit-spend + enqueue atomicity, signed
URL privacy/TTL/rate-limit/authorization, server-side upload size limits, prompt registry +
gate, purchase-order snapshots, mobile-capable contracts, fake/local worker E2E behaviour.

**Server-side upload size limits (explicit Block 40 verify):** ✅ enforced at the Storage
bucket policy — `answer-images` `file_size_limit = 2097152` (2 MiB, JPEG/PNG only, migration
021); `assignment-question-papers` / `assignment-mark-schemes` `= 20971520` (20 MiB, PDF
only, migration 018); plus the `page_count 1..10` guard in `student_initiate_answer_upload`.

**Owed before flipping on live payments / real grading (⏳ / 👤):**

1. Provision a staging deployment (web + worker + a PITR-tier Supabase project).
2. Run the load test (Gate 13) on staging and record results.
3. Run the backup/restore drill (Gate R) and a first credential rotation pass.
4. Live SSLCOMMERZ-sandbox webhook replay (Gate 4) once the subscription exists.
5. Exercise real-grading cost instrumentation in staging (Gate 11).
6. Founder names launch subject(s) + runs the prelaunch slice (Gate 1); add a Playwright
   single-run E2E (Gate 7) and a tag-normalization test (Gate 10).

None of items 1–6 are July-beta *feature* work; they are environment provisioning + drills
that, by project design, precede the deferred live-payment / real-grading switch.
