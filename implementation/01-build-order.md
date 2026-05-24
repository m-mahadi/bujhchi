# 01 - Build Order

## Purpose

This is the practical sequence to follow once implementation starts.

It is more detailed than the roadmap in `13-system-architecture.md`, but it must stay consistent with it.

## Build philosophy

Build in this order:

1. an Expo mobile grading prototype against uploaded question paper, mark scheme, and scanned answer evidence;
2. foundations that make later mistakes hard;
3. one thin teacher assignment loop using the grading-module shape;
4. durable money, credits, files, and worker retries;
5. real AI grading and teacher insight;
6. August student self-practice.

Do not build broad screens before the data/security/API ownership is real.

## Phase -1 - Grading Prototype

Goal: prove the product engine before building the full platform.

Build:

1. `apps/grading-prototype-mobile` as an Expo development-build app.
2. `apps/grading-prototype-api` as the local secret-owning OCR/grading proxy.
3. `packages/domain/src/paper-processing` public interface.
4. `packages/domain/src/grading` public interface.
5. Mistral OCR adapter behind an OCR provider interface.
6. Vertex/Gemini adapter behind a grading provider interface.
7. QP/MS upload, OCR, question segmentation, and mark-scheme matching.
8. Mobile question navigator with skip, jump, return, and per-question draft state.
9. Mobile answer scanner with multiple scans per question.
10. Structured output schema for marks, feedback, weak points, confidence, and metadata.
11. File-based prompt registry and one prompt per marking mode.
12. Tiny eval set with real-looking cases.
13. Local run history for prompt/model comparisons.
14. Per-run cost logging, page limits, prepared-context caching, and OCR result caching.

Exit gate:

- prototype OCRs uploaded QP/MS and creates a usable question navigator;
- prototype grades real-looking scanned answers against the matched question and mark scheme;
- output can become the future `grade_results` shape;
- paper-processing output can become the future self-practice session setup shape;
- failures classify as input-side or system-side;
- prompt/model changes can be compared;
- real provider calls are cost-instrumented and capped;
- grading core can be reused by the worker without rewriting.

## Phase 0 - Foundation

Goal: create the technical floor.

Build first:

1. Monorepo shell.
2. `apps/web`, `apps/mobile`, `apps/worker`.
3. `packages/contracts`, `packages/domain`, `packages/db`, `packages/integrations`, `packages/shared`.
4. Supabase local dev and migration pipeline.
5. Generated DB types.
6. Seed personas and fixtures.
7. RLS test harness.
8. Shared API envelope, error codes, idempotency helpers.
9. Server-driven app config.
10. Fake/local AI adapter based on the prototype's grading adapter interface.
11. Fake/local OCR adapter based on the prototype's paper-processing interface.
12. Payment webhook replay fixture harness.
13. Basic logging/correlation ID.
14. CI for lint, typecheck, migrations, contracts, and tests.

Exit gate:

- clean checkout can run web, Expo, worker, Supabase, and tests locally;
- contracts import in Expo/Metro;
- service-role client cannot be imported by UI/client code;
- app config can disable risky surfaces.

## Phase 1 - Thin Teacher Loop

Goal: one fake-graded teacher assignment works end to end.

Build:

1. Supabase Auth integration for web and Expo.
2. Role bootstrap.
3. Teacher profile and student profile basics.
4. Batch creation.
5. Join-code preview and student join.
6. Assignment creation with uploaded materials.
7. Student answer upload intent/finalize.
8. Fake worker job that creates a deterministic grade result.
9. Released student feedback.
10. Basic teacher result view.
11. Web smoke test and Expo smoke test for the same flow.

Exit gate:

- teacher create/deliver -> student join/upload -> fake worker -> result opened works on web;
- Expo uses the same shared contracts for auth/app config/join/upload/result basics;
- RLS tests protect teacher/student separation.

## Phase 2 - Durable Processing And Money

Goal: make July paths safe for real teachers, payment, credits, retries, and files.

Build:

1. Purchase order, payment attempt, fulfillment, refund, credit lot, credit transaction tables.
2. SSLCOMMERZ web checkout.
3. SSLCOMMERZ Android Expo checkout through external browser/deep link.
4. Raw-body webhook verification and replay.
5. Teacher plan activation and top-up credits.
6. Credit spend plus processing enqueue in one durable transaction.
7. Worker job lease/retry/dead-letter.
8. Batch processing run idempotency.
9. Signed URL authorization, TTL, rate limits, and audit.
10. Orphan storage cleanup.
11. Admin support tooling for manual grants/refunds/restores.
12. Payment and AI kill switches in app config.

Exit gate:

- duplicate/out-of-order webhooks grant exactly once;
- credit spend + enqueue is atomic and idempotent;
- worker retries update the same processing run row;
- signed URLs reveal only authorized private files;
- iOS purchase CTAs are hidden unless Apple IAP is actually ready.

## Phase 3 - Real AI And Teacher Insight

Goal: make the July launch candidate real.

Build:

1. Prompt registry and static checks.
2. Promote prototype prompt registry into production worker path.
3. Golden eval datasets.
4. AI provider adapter.
5. `ai_provider_calls` ledger.
6. Model routing and cost ceilings.
7. Structured grading output validation.
8. Grade result persistence with prompt/model/schema/context hashes.
9. Weak-point extraction and tag normalization.
10. Class Diagnosis.
11. Full Results.
12. Student Progress.
13. Teacher/mobile result-ready monitoring surfaces.
14. Expo push token registration and result-ready fanout.
15. Load tests for join/upload/process/result bursts.

Exit gate:

- real grading is reproducible, cost-instrumented, and prompt-versioned;
- insight surfaces use eligible normalized facts;
- push payloads are redacted and only deep-link to fresh authorized data;
- July quality gates in `10-release-staging-and-scope-cuts.md` pass.

## Phase 4 - August Student Practice

Goal: activate the second commercial surface.

Build:

1. Paper packs.
2. Self-practice session creation.
3. Trial eligibility and trial-to-paid continuation.
4. Self-practice material upload and parsing.
5. Self-practice grading prompt/eval path.
6. External payer tokens.
7. Apple IAP for active iOS student-pack purchases.
8. Full-paper teacher recommendation.
9. Connected-teacher-only result sharing and revocation.
10. Self-practice signed URL restrictions.
11. Student practice metrics.

Exit gate:

- paper-pack fulfillment is exactly-once;
- Apple IAP transaction verification is server-side and idempotent;
- self-practice remains private unless explicitly shared;
- shared teachers see only derived result surfaces;
- August quality gates in `10-release-staging-and-scope-cuts.md` pass.

## What Not To Do Early

- Do not build microservices.
- Do not build a public API.
- Do not build a separate mobile backend.
- Do not activate August commerce in July.
- Do not implement full-platform live AI before the Expo grading prototype and fake/local platform grading prove the product loop.
- Do not implement payment before replay/idempotency tests exist.
- Do not create broad reusable abstractions before two real modules need them.
