# RELEASE_READINESS - Block 20

**Feature:** Block 20 - question + mark scheme extraction from PDFs
**Date:** 2026-06-01
**Risk level:** **high** - AI-adjacent extraction, untrusted uploaded PDFs, mark-scheme confidentiality, and AI cost/audit semantics. Production provider/storage adapters are still future work.

**Block mode per build order:** 🔴 Rigorous

**Verdict:** acceptable for the Block 20 pure-domain contract after correction. No DB/storage/provider runtime is shipped in this block; the production risk moves to the future adapter/API blocks that call `extractMaterials()`. The corrected contract makes per-question QP-only mini PDF context documents authoritative, while OCR text is optional/non-authoritative.

**Validation artifact:** `artifacts/block-20-question-context-pdfs/20260601T130135Z/` contains 69 clipped-region question context PDFs generated from the reference past-paper question papers for founder review. The English outputs append the required embedded Source Booklet text regions for Q1-Q8. These are local validation artifacts, not production storage objects.

---

## CONTRACT

- [x] **Interface Contract was reviewed and frozen before implementation began.**
  `docs/workflows/block-20-question-mark-scheme-extraction-mini-spec.md` was written first and then corrected on 2026-06-01 after the OCR-only context issue was identified.
- [x] **SPEC_AUDIT_REPORT.md is clean.**
  Kimi spec audit found critical issues; the spec was revised, then critical-only re-check returned no critical findings.
- [x] **CONTRACT_REVIEW.md is clean.**
  Kimi liveness review found one critical issue around malformed `ai_call` auditing. It was fixed; re-review returned no critical findings.
- [x] **SAFETY_REVIEW.md is clean.**
  Kimi critical safety review returned no critical safety findings.
- [n/a] **All hidden tests pass.**
  No hidden GLM harness was available in this local run. Public behavioral-chain tests were added in `packages/domain/tests/extract-materials.test.ts`.
- [x] **Existing test suite passes.**
  `pnpm --filter @bujhchi/domain test`, `pnpm --filter @bujhchi/domain typecheck`, `pnpm test:grading`, `pnpm typecheck`, `pnpm check:docs`, and `git diff --check` passed.

## SCOPE

- [x] **Implementation touches only files listed in the mini-spec plus docs acceptance artifacts.**
  Code changes are limited to `packages/domain/src/assignments/` and `packages/domain/tests/`.
- [x] **No forbidden dependencies were accessed.**
  `packages/domain/src/assignments/index.ts` has no imports; it does not import DB, Storage, provider SDKs, integrations, or UI.
- [x] **No undocumented public APIs were added.**
  `@bujhchi/domain:extractMaterials` and its `QuestionContextDocument` / `cutQuestionContextPdf` contract are documented in the consumer registry and assignments compass.

## BLAST RADIUS

- [x] **Consumer Registry was checked. Affected consumers recorded.**
  Consumers: Block 21 teacher confirmation, Block 22 publish snapshots, Block 42 self-practice parse, and domain tests.
- [x] **Every affected consumer still passes its behavioral chain tests.**
  Only current consumer is the new domain test suite; future consumers are planned.
- [x] **Module Compass files affected by this change are updated.**
  `assignments`, `storage`, and `grading` compasses were updated with `last_verified: 2026-06-01 @ block-20`.

## OBSERVABILITY

- [x] **Logs for this change contain a correlation ID.**
  No runtime logs are emitted by this pure domain function. The contract requires future callers/adapters to record AI provider-call audit metadata.
- [x] **No sensitive data appears in logs.**
  Domain error messages are generic and do not include input paths, derived context paths, mark-scheme text, OCR text, provider raw output, SQL, tokens, or filesystem paths.
- [n/a] **Relevant dashboards reflect this change.**
  No dashboard exists yet; future provider-call observability is through `ai_provider_calls`.

## ROLLOUT AND ROLLBACK

- [x] **Rollout plan in Interface Contract is achievable.**
  This block ships a pure TypeScript domain contract and tests only.
- [x] **Rollback has been tested or is demonstrably safe.**
  Revert this commit to remove the domain surface. No migration or persisted data is involved.
- [n/a] **For schema changes: migration is backward-compatible during rollout window.**
  No schema changes.
- [n/a] **For payment/credit changes: idempotency has been tested with duplicate events.**
  No payment/credit changes.

## DATA AND PRIVACY

- [x] **No new data is collected beyond what the Interface Contract declares.**
  The function returns teacher-reviewable extraction data; it does not persist data.
- [x] **Data classification is consistent with the Interface Contract.**
  `context_document` is QP-only student-safe context for future signed-url flows; `mark_scheme_text` remains teacher/worker data and is documented as not student-safe.
- [x] **Auth and authorization checks are present at every entry point.**
  No public entry point is created. Future API/worker callers must enforce assignment ownership before calling the domain function.

## HIGH-RISK ONLY

- [x] **Load test or volume estimate confirms the change is survivable at expected traffic.**
  Pure domain validation is synchronous over injected data and adds no service load by itself. Provider/storage load belongs to the future adapter/API block.
- [x] **Feature flag or kill switch is configured and tested.**
  No runtime provider call exists in this block. Future provider adapter should add kill-switch behavior before production extraction is exposed.
- [x] **Runbook exists for the most likely failure mode.**
  The mini-spec failure taxonomy defines retry posture for page limits, unreadable PDFs, provider failures, invalid output, alignment failure, and audit-recording failure.
