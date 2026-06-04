# Block 40 — Launch readiness — load + backup + rate limits (mini-spec)

- **Block:** 40 · **Mode:** 🟢 Lean · **Type:** research · **Depends on:** 38, 39
- **Conductor:** Monir routed to Claude (Claude implements; Lean self-review is the check).

## Mini-spec (Lean four questions)

```
What:      Tie off the design/10 "Quality gates for July 23, 2026" that don't land in a
           feature block — write the launch-readiness runbook that checks each gate off
           with evidence, plus the load-test driver, backup/restore drill, and
           credential-rotation runbooks.
Input:     design/10 §"Quality gates for July 23, 2026"; the committed tests/code that
           already prove most gates; the live repo state (no staging env yet).
Output:    docs/runbooks/launch-readiness.md (master gate checklist) + backup-restore-drill.md
           + credential-rotation.md + scripts/load/run.mjs (pnpm load:test).
Done when: every July-23 gate is checked off in launch-readiness.md with evidence or an
           explicit PENDING-STAGING procedure; the two gates Block 40 owns directly are
           verified now — signed-URL endpoints are rate-limited and upload size limits are
           server-side; pnpm check:docs + pnpm eval:gate pass.
```

## What this is (and is not)

This is a **research/verification + documentation** block. It adds **no product behaviour,
no migration, no RLS change, no API surface**. It reads the existing system and records
launch-readiness evidence. `scripts/load/run.mjs` is a standalone operator tool (not wired
into `pnpm test`/CI), and `package.json` gains one `load:test` script alias.

## Gate disposition (summary — full detail in launch-readiness.md)

Status taxonomy: ✅ VERIFIED (repo/CI) · 🟡 PARTIAL · ⏳ PENDING-STAGING · 👤 FOUNDER.

- ✅ Verified now by reading code: signed-URL endpoints rate-limited (`checkRateLimit` on
  `uploads:initiate`/`finalize`, `evidence:answer-image`, `assignments:material-read-urls`);
  upload size limits server-side at the Storage bucket policy (`answer-images` 2 MiB /
  `assignment-*` 20 MiB + `page_count 1..10` RPC guard).
- ✅ Re-run this session: `pnpm eval:gate` → 18/21 (0.857 ≥ 0.80).
- ✅ Mapped to committed tests: RLS matrix (`rls:10`/`rls:11`), hermetic webhook idempotency
  (`webhook.test.ts`), payment-support ledger/audit (`admin.test.ts`), credit atomicity
  (`credits.test.ts` + `processing-worker.test.ts`), prompt registry/eval (`test:grading`),
  cost instrumentation (Block 36), purchase-order snapshots (`payments.test.ts`),
  mobile-capable contracts, worker E2E (worker suites).
- ⏳ PENDING-STAGING (no staging env / live SSLCOMMERZ / real AI credential exist yet — all
  deferred by design): load test (script ready), backup/restore drill (procedure ready),
  credential rotation (runbook ready), live-sandbox webhook replay, real-grading cost
  exercise. This set IS the explicit pre-paid-launch checklist.
- 👤 FOUNDER: name launch subject(s) + run the prelaunch slice (design/10).

## Allowed paths

- `docs/runbooks/launch-readiness.md` (new), `docs/runbooks/backup-restore-drill.md` (new),
  `docs/runbooks/credential-rotation.md` (new), `docs/runbooks/README.md` (index)
- `scripts/load/run.mjs` (new), `package.json` (`load:test` script alias)
- `docs/workflows/block-40-launch-readiness-mini-spec.md` (this file)
- `docs/ai/block-status.md` + `AGENTS.md` current-state (post-block doc update)

## Non-goals / deferred

- No product/behaviour code, no migration, no RLS change, no new API/RPC/queue surface.
- No execution of staging-only gates (no provisioned staging env in this environment).
- Not wiring `scripts/load/run.mjs` into CI (it needs a deployed target + seeded tokens).

## Validation

```
pnpm eval:gate            # offline golden-eval gate (no Docker/secrets)
node --check scripts/load/run.mjs
pnpm load:test            # graceful usage error with no args (exit 2)
pnpm check:docs
git diff --check
```

`pnpm test` / `pnpm typecheck` are not the relevant gates here: no TS source or test files
changed (the load driver is standalone `.mjs`, outside the TS projects). Stated explicitly
in the self-review below.

## Lean self-review checklist

- [x] **Output matches the mini-spec?** Yes — runbook + drills + load driver as specified.
- [x] **Any hardcoded secret/token/API key in the diff?** No — secrets are only *named* (env
  var names) in the rotation runbook; no values.
- [x] **Diff touches files outside the block's natural scope?** No — only docs, one
  standalone script, and the `load:test` package.json alias.
- [x] **Null-pointer traps / uncaught thrown promises?** Load driver: `main().catch(...)`
  handles rejections; per-request `fetch` is wrapped in try/catch; usage errors exit cleanly.
- [x] **`pnpm test` passes?** N/A this block — no TS/test code changed. Relevant checks run
  instead: `pnpm eval:gate` ✅, `pnpm check:docs` ✅, `node --check` ✅, `git diff --check` ✅.
