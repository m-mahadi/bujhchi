# Cursor Handoff - Blocks 14-18

owner: Monir
status: ready-for-cursor
last_verified: 2026-05-31

## Purpose

This is the copy/paste prompt pack for running Blocks 14-18 in Cursor.

Monir's explicit local harness for this sequence:

1. Use Claude Code with **Opus** to plan first → save mini-spec under `docs/workflows/`.
2. Use **OpenCode Kimi** to adversarially review the **plan** before any implementation (all blocks 14–18, including Lean 14–15).
3. Use Cursor Composer 2.5 to implement only from the accepted plan.
4. Use **Kimi** again to review the **implementation** on Standard blocks (16–18); on Lean handoff blocks (14–15) also run Kimi on the diff when the user asked for "standard method" or full handoff ritual.
5. Run the real local validation commands.
6. Update agent docs after each accepted block.

**Cursor agents:** this sequence is mandatory and enforced in `.cursor/rules/bujhchi-blocks.mdc` (always on). Do not implement until Opus + Kimi plan review are done.

This handoff is a user-directed override for Blocks 14-18 only. It does not change the global budget policy outside this run: Opus plans, Kimi reviews plans (and implementations on Standard), Composer implements, Monir approves. No tool approves its own work.

## Current State

- Blocks 10-13 and Blocks 14–16 are complete locally (Block 16 Opus-planned, Kimi-reviewed 2026-06-01).
- Block 17 is next in `docs/ai/block-status.md`.
- Do not rerun or rewrite Block 13 in Cursor. Use its existing contract and implementation only as the upstream auth surface for Blocks 14 and 15.
- Block 16 has a known planning trap: `design/99999-build-order.md` says 8-character join codes, while current migration `002_classroom.sql` uses 10-character unambiguous join codes. The Opus plan must resolve this explicitly before Composer edits code.
- `reference/` remains out of normal context unless Monir explicitly says to mine it.

## Harness Commands

Run from `D:\bujhchi`.

Claude Code Opus planning:

```powershell
claude -p --model opus --permission-mode bypassPermissions "<paste the Opus planning prompt>"
```

Kimi review:

```powershell
opencode run -m opencode-go/kimi-k2.6 "<paste the Kimi review prompt>"
```

Cursor Composer 2.5:

- Paste the Composer prompt into Cursor Composer.
- Select Composer 2.5.
- Keep the working directory at `D:\bujhchi`.
- Do not accept file edits outside the block scope unless the Opus plan explicitly named them.

Supabase env boilerplate for tests:

```powershell
$status = pnpm exec supabase status -o json | ConvertFrom-Json
$env:SUPABASE_URL = $status.API_URL
$env:NEXT_PUBLIC_SUPABASE_URL = $status.API_URL
$env:SUPABASE_SERVICE_ROLE_KEY = $status.SERVICE_ROLE_KEY
$env:SUPABASE_ANON_KEY = $status.ANON_KEY
$env:NEXT_PUBLIC_SUPABASE_ANON_KEY = $status.ANON_KEY
```

## Shared Rules For Every Block

Read first:

- `AGENTS.md`
- `docs/ai/block-status.md`
- `design/99999-build-order.md`
- this handoff doc
- the block mini-spec/contract under `docs/workflows/`, if it exists
- relevant `docs/ai/compass/*.md`
- `docs/ai/consumer-registry.yaml` before changing an endpoint, RPC, queue, exported type, or exported function

After acceptance:

- update `AGENTS.md`
- update `docs/ai/block-status.md`
- update affected compass files
- update `docs/ai/consumer-registry.yaml` for new public surfaces
- update package/app README files if the changed surface is user-facing for agents
- run `pnpm check:docs`

Do not commit unless Monir explicitly asks.

## Shared Kimi plan-review prompt (all blocks 14–18)

Run **after** Opus writes the mini-spec, **before** Cursor implements anything.

```text
Repo: D:\bujhchi
Role: OpenCode Kimi — adversarial plan review only (read-only; do not edit files).

Review the Block <N> Opus mini-spec at docs/workflows/block-<N>-*.md against:
- design/99999-build-order.md (Block <N> section)
- docs/ai/block-status.md
- relevant docs/ai/compass/*.md
- docs/ai/consumer-registry.yaml
- docs/workflows/cursor-handoff-blocks-14-18.md

Focus on:
- scope drift vs build order and handoff non-goals
- RLS / auth / service-role assumptions stated correctly
- allowed paths complete and tight
- missing error table (Standard blocks)
- validation commands sufficient
- docs/registry updates named

Report only blockers or clear spec gaps. If clean, say exactly: CLEAN FOR IMPLEMENTATION.
```

## Block 14 - Login + Session Web

Mode: Lean by build order, but this handoff uses Opus planning because Monir requested it.

### Opus Planning Prompt

```text
Repo: D:\bujhchi
Block: 14 - Login + session (web)
Role: Claude Code Opus planner.

Task: Create a tight Cursor mini-spec for Block 14. Do not write implementation code.

Read first:
- AGENTS.md
- docs/ai/block-status.md
- design/99999-build-order.md (Block 14 and API conventions)
- docs/workflows/block-13-auth-signup-contract.md
- docs/ai/compass/identity.md
- docs/ai/compass/classrooms.md
- docs/ai/compass/assignments.md
- docs/ai/consumer-registry.yaml
- apps/web/README.md
- apps/web/package.json

Feature:
- Next.js login page.
- Supabase session cookie or equivalent Next-compatible session persistence.
- Role-aware redirect.
- Teacher home with:
  1. my batches
  2. my assignments
  3. recent deliveries with status badges and future links
- Student web home placeholder that tells students to use the mobile app.
- Forgot-password flow using Block 13 password-reset endpoint.

Plan requirements:
1. Mini-spec: what, input, output, done-when.
2. Allowed paths.
3. Non-goals.
4. Session architecture choice and why.
5. How the page reads only RLS-authorized data.
6. Empty states for brand-new teacher.
7. Validation commands.
8. Docs to update after acceptance.

Constraints:
- Do not build batch creation, assignment creation, delivery detail, results, diagnosis, or mobile.
- Do not weaken Block 13 API behavior.
- Do not expose service-role keys in UI/client code.
- If middleware/cookies require new dependencies, name them.
```

### Composer 2.5 Implementation Prompt

```text
Repo: D:\bujhchi
Block: 14 - Login + session (web)
Model: Cursor Composer 2.5

Implement the accepted Block 14 Opus mini-spec.

Rules:
- Stay inside the allowed paths from the plan.
- Use existing packages and patterns before adding dependencies.
- Auth/session code must not expose service-role credentials to the browser.
- Teacher home may show empty states for data from later blocks, but it must read existing seeded batches when available.
- Use Block 13 password-reset endpoint for "Forgot password".
- Keep UI practical and workflow-oriented. No marketing landing page.
- Do not implement Blocks 16, 19, 29, or 30 early.
- Update docs named by the plan.

Run:
- pnpm --filter apps-web typecheck
- pnpm --filter apps-web test
- pnpm typecheck
- pnpm check:docs
- git diff --check

If you start a dev server for visual verification, report the localhost URL and any browser checks.
```

### Cursor Self-Review Prompt

```text
Review the Block 14 diff before acceptance.

Checklist:
- login success redirects teacher/student correctly
- bad password shows a safe user-facing error
- password reset calls the Block 13 endpoint
- seeded teacher can see seeded batches or a verified empty state
- brand-new teacher empty state does not crash
- no service-role key reaches client code
- no later block was prebuilt
- validation commands passed or skipped with reason
```

### Validation

```powershell
pnpm --filter apps-web typecheck
pnpm --filter apps-web test
pnpm typecheck
pnpm check:docs
git diff --check
```

Also verify in browser on `localhost:3000` when the dev server is running.

## Block 15 - Login + Session Expo

Mode: Lean by build order, with Opus planning by Monir override.

### Opus Planning Prompt

```text
Repo: D:\bujhchi
Block: 15 - Login + session (Expo)
Role: Claude Code Opus planner.

Task: Create a tight Cursor mini-spec for Block 15. Do not write implementation code.

Read first:
- AGENTS.md
- docs/ai/block-status.md
- design/99999-build-order.md (Block 15)
- .cursor/rules/mobile-scanner.mdc
- docs/ai/compass/identity.md
- apps/mobile/package.json
- apps/mobile source tree
- docs/ai/consumer-registry.yaml entries for Block 13 auth APIs

Feature:
- Expo login screen.
- Supabase email/password login.
- Session token persisted in SecureStore.
- Auth state persists across app restart.
- Logout clears persisted session.
- Subsequent API calls can access auth.uid() via Bearer token.

Plan requirements:
1. Mini-spec: what, input, output, done-when.
2. Allowed paths.
3. Non-goals.
4. Dependency additions, if any, especially expo-secure-store and Supabase client.
5. Local validation commands.
6. Device-required validation checklist.
7. Docs to update after acceptance.

Constraints:
- Do not build scanner, assignment list, question view, answer upload, or self-practice.
- Separate local checks from physical-device checks.
- Do not store passwords.
- Do not use Expo Go if a native dependency requires a dev build.
```

### Composer 2.5 Implementation Prompt

```text
Repo: D:\bujhchi
Block: 15 - Login + session (Expo)
Model: Cursor Composer 2.5

Implement the accepted Block 15 Opus mini-spec.

Rules:
- Stay inside allowed paths.
- Use SecureStore for session persistence; never store passwords.
- Build login, session restore, logout, and auth state plumbing only.
- Keep mobile UI simple and usable.
- Preserve existing scanner/document-scanner code and package boundaries.
- Clearly separate local validation from physical-device validation in the report.
- Update docs named by the plan.

Run locally:
- pnpm --filter apps-mobile typecheck
- pnpm typecheck
- pnpm check:docs
- git diff --check

Device checks to report separately:
- login as seeded student
- kill/reopen app and confirm session persists
- logout and confirm session is cleared
```

### Cursor Self-Review Prompt

```text
Review the Block 15 diff before acceptance.

Checklist:
- password is never persisted
- session token is persisted in SecureStore
- auth restore path handles missing/expired session
- logout clears local session
- API auth header shape is ready for later calls
- no scanner or later mobile block was prebuilt
- local validation passed
- physical-device checks are either passed or explicitly pending
```

### Validation

```powershell
pnpm --filter apps-mobile typecheck
pnpm typecheck
pnpm check:docs
git diff --check
```

Physical device checks are required before product acceptance.

## Block 16 - Batch Create + Join Code

Mode: Standard.

### Opus Planning Prompt

```text
Repo: D:\bujhchi
Block: 16 - Batch create + join code
Role: Claude Code Opus planner.

Task: Create a Standard mini-spec plus error table for Cursor implementation. Do not write implementation code.

Read first:
- AGENTS.md
- docs/ai/block-status.md
- design/99999-build-order.md (Block 16 and API conventions)
- docs/ai/compass/classrooms.md
- docs/ai/compass/identity.md
- docs/ai/compass/admin.md
- docs/ai/consumer-registry.yaml
- supabase/migrations/002_classroom.sql
- supabase/migrations/010_rls_classroom.sql
- apps/web/src/lib/api/*.ts
- apps/web/src/lib/auth/* if auth session helpers exist after Block 14

Feature:
- POST /api/v1/batches for authenticated teachers.
- POST /api/v1/batches/:id/regenerate-join-code for owning teachers.
- Create/regenerate collision-checked unambiguous join codes.
- Old code becomes invalid immediately.
- Outstanding pending join requests for the old code are auto-rejected if the final plan requires that behavior.
- Rate limiting and audit behavior for wrong-code attempts must be assigned to the correct block. Block 16 may reserve support, but Block 17 owns join attempts.

Planning trap to resolve:
- Build order says join_code is 8 chars.
- Current schema enforces 10 chars: ^[BCDFGHJKMNPQRSTVWXYZ2-9]{10}$.
- Do not let Composer silently change this. Decide whether Block 16 keeps 10 chars and updates docs, or adds a backward-compatible migration to move to 8 chars. Include the rationale and exact allowed migration path if migration is needed.

Plan requirements:
1. Mini-spec: what, input, output, done-when.
2. Error table with status, caller fault, retryable.
3. Allowed paths.
4. Non-goals.
5. Auth/RLS assumptions.
6. Idempotency decision for create/regenerate.
7. Validation commands, including RLS checks if touched.
8. Docs/registry updates after acceptance.

Constraints:
- Do not build join endpoint or accept/reject endpoint; that is Block 17.
- Do not weaken RLS from Block 10.
- Do not expose service-role credentials to client UI.
- Stop if existing schema cannot satisfy the selected code length without a migration.
```

### Composer 2.5 Implementation Prompt

```text
Repo: D:\bujhchi
Block: 16 - Batch create + join code
Model: Cursor Composer 2.5

Implement the accepted Block 16 Opus mini-spec and error table.

Rules:
- Stay inside allowed paths.
- If the plan requires a migration, add only the named migration and regenerate DB types with pnpm db:types.
- Do not silently change join-code length; follow the accepted plan.
- Use existing API helper patterns from apps/web/src/lib/api.
- Authenticated teacher only. Cross-teacher access must stay blocked by RLS.
- Do not implement student join or enrollment accept/reject.
- Update docs/registry/readmes named by the plan.

Run:
- pnpm exec supabase db reset --workdir .
- pnpm rls:10
- pnpm --filter apps-web test
- pnpm db:types, if schema changed
- pnpm check:docs
- pnpm typecheck
- git diff --check

Report changed files, validations, and any skipped checks.
```

### Kimi Review Prompt

```text
Repo: D:\bujhchi
Block: 16 Standard adversarial review
Mode: read-only. Do not edit files.

Review the Block 16 implementation against its mini-spec and error table.

Focus on:
- join-code length/alphabet matches schema and docs
- no collision path creates duplicate active code
- regenerate invalidates old code as specified
- cross-teacher access blocked
- idempotency and rate-limit behavior match the spec
- no service-role leakage
- docs/consumer registry reflect new endpoints

Report only blockers or clear spec drift. If clean, say exactly: CLEAN FOR ACCEPTANCE.
```

### Validation

```powershell
pnpm exec supabase db reset --workdir .
pnpm rls:10
pnpm --filter apps-web test
pnpm db:types
pnpm check:docs
pnpm typecheck
git diff --check
```

## Block 17 - Student Join + Teacher Accept/Reject

Mode: Standard.

### Opus Planning Prompt

```text
Repo: D:\bujhchi
Block: 17 - Student join + teacher accept/reject + enrollment events
Role: Claude Code Opus planner.

Task: Create a Standard mini-spec plus error table for Cursor implementation. Do not write implementation code.

Read first:
- AGENTS.md
- docs/ai/block-status.md
- design/99999-build-order.md (Block 17 and API conventions)
- docs/ai/compass/classrooms.md
- docs/ai/compass/identity.md
- docs/ai/compass/admin.md
- docs/ai/consumer-registry.yaml
- supabase/migrations/002_classroom.sql
- supabase/migrations/008_queue.sql
- supabase/migrations/010_rls_classroom.sql
- packages/types/src/events.ts
- apps/web route/helper patterns from Blocks 13 and 16

Feature:
- POST /api/v1/enrollments/join for authenticated students.
- POST /api/v1/enrollments/:id/accept for owning teachers.
- POST /api/v1/enrollments/:id/reject for owning teachers.
- Join creates requested enrollment from valid active join code.
- Accept transitions requested to active.
- Reject transitions requested to rejected.
- Accept publishes exactly one EnrollmentActivatedEvent payload to enrollment_events for Block 18.
- Student cannot accept/reject; teacher cannot act on another teacher's enrollment.

Plan requirements:
1. Mini-spec: what, input, output, done-when.
2. Error table with status, caller fault, retryable.
3. Allowed paths.
4. Non-goals.
5. Whether to reuse existing teacher_set_enrollment_status RPC or add a new RPC/event wrapper.
6. Queue/idempotency strategy for accept/reject replay.
7. Join-code wrong-attempt rate limiting and audit behavior.
8. Validation commands.
9. Docs/registry updates after acceptance.

Constraints:
- Do not backfill submission slots; Block 18 owns that.
- Do not weaken existing enrollment RLS.
- Use EnrollmentActivatedEvent from @bujhchi/types exactly.
- If queue publish cannot be made atomic with accept, call out the recovery strategy before implementation.
```

### Composer 2.5 Implementation Prompt

```text
Repo: D:\bujhchi
Block: 17 - Student join + teacher accept/reject + enrollment events
Model: Cursor Composer 2.5

Implement the accepted Block 17 Opus mini-spec and error table.

Rules:
- Stay inside allowed paths.
- Use existing RLS/RPC behavior where the plan says to.
- Join endpoint is student-auth only.
- Accept/reject endpoints are owning-teacher only.
- Accept must publish EnrollmentActivatedEvent exactly as defined in @bujhchi/types.
- Do not implement enrollment backfill; only publish the event for Block 18.
- Avoid service-role writes unless the plan explicitly justifies them.
- Update docs/registry/readmes named by the plan.

Run:
- pnpm exec supabase db reset --workdir .
- pnpm rls:10
- pnpm --filter apps-web test
- pnpm db:types, if schema changed
- pnpm check:docs
- pnpm typecheck
- git diff --check
```

### Kimi Review Prompt

```text
Repo: D:\bujhchi
Block: 17 Standard adversarial review
Mode: read-only. Do not edit files.

Review the Block 17 implementation against its mini-spec and error table.

Focus on:
- student-only join
- owning-teacher-only accept/reject
- rejected enrollment cannot transition later unless spec says so
- accept emits exactly one EnrollmentActivatedEvent
- replay/idempotency behavior does not duplicate events
- wrong-code rate limit/audit behavior matches spec
- no Block 18 backfill behavior was accidentally implemented
- docs/consumer registry reflect new endpoints/events

Report only blockers or clear spec drift. If clean, say exactly: CLEAN FOR ACCEPTANCE.
```

### Validation

```powershell
pnpm exec supabase db reset --workdir .
pnpm rls:10
pnpm --filter apps-web test
pnpm db:types
pnpm check:docs
pnpm typecheck
git diff --check
```

## Block 18 - Enrollment Backfill Worker

Mode: Standard.

### Opus Planning Prompt

```text
Repo: D:\bujhchi
Block: 18 - Enrollment backfill worker
Role: Claude Code Opus planner.

Task: Create a Standard mini-spec plus error table for Cursor implementation. Do not write implementation code.

Read first:
- AGENTS.md
- docs/ai/block-status.md
- design/99999-build-order.md (Block 18)
- docs/ai/compass/classrooms.md
- docs/ai/compass/assignments.md
- docs/ai/compass/submissions.md
- docs/ai/consumer-registry.yaml
- packages/types/src/events.ts
- supabase/migrations/003_assignments.sql
- supabase/migrations/004_submissions.sql
- supabase/migrations/008_queue.sql
- supabase/migrations/011_rls_assignments.sql
- supabase/migrations/012_rls_submissions_processing.sql
- apps/worker package state

Feature:
- Worker consumes EnrollmentActivatedEvent from enrollment_events.
- For each open future assignment_delivery in the enrollment's batch, create one submissions row for the student.
- For each question in questions_snapshot, create one submission_answers row.
- If no open deliveries exist, no-op without error.
- Idempotent replay: duplicate event or worker retry must not create duplicate submissions/answers.

Plan requirements:
1. Mini-spec: what, input, output, done-when.
2. Error table/failure states for invalid event, missing enrollment, malformed snapshot, DB failure.
3. Allowed paths.
4. Non-goals.
5. Worker runtime shape for apps/worker if it is still scaffolded.
6. Queue read/ack/retry strategy using existing pgmq helpers.
7. Transaction strategy and idempotency.
8. Validation commands.
9. Docs/registry updates after acceptance.

Constraints:
- Do not build assignment publishing, delivery closing, grading, or notification workers.
- Do not expose mark schemes to students.
- Do not rely on client roles for worker writes; use service-role server-side only.
- Keep the worker testable without a long-running daemon when possible.
```

### Composer 2.5 Implementation Prompt

```text
Repo: D:\bujhchi
Block: 18 - Enrollment backfill worker
Model: Cursor Composer 2.5

Implement the accepted Block 18 Opus mini-spec and error table.

Rules:
- Stay inside allowed paths.
- Consume EnrollmentActivatedEvent exactly from @bujhchi/types.
- Use service-role server-side worker code only.
- Backfill only open future deliveries in the accepted student's batch.
- Create submissions and submission_answers idempotently.
- Do not implement delivery_events, grading_jobs, or notification_events consumers.
- Update docs/registry/readmes named by the plan.

Run:
- pnpm exec supabase db reset --workdir .
- pnpm smoke:12
- pnpm --filter apps-worker typecheck, if apps-worker gets a TS project
- pnpm --filter apps-worker test, if worker tests are added
- pnpm typecheck
- pnpm test
- pnpm check:docs
- git diff --check
```

### Kimi Review Prompt

```text
Repo: D:\bujhchi
Block: 18 Standard adversarial review
Mode: read-only. Do not edit files.

Review the Block 18 worker implementation against its mini-spec and error table.

Focus on:
- consumes the exact EnrollmentActivatedEvent shape
- idempotent replay cannot create duplicate submissions or answers
- only open future deliveries are backfilled
- malformed questions_snapshot fails safely
- service-role stays server-only
- queue retry/ack behavior cannot silently drop failed work
- no grading/delivery/notification worker behavior was prebuilt
- docs/consumer registry reflect the worker consumer

Report only blockers or clear spec drift. If clean, say exactly: CLEAN FOR ACCEPTANCE.
```

### Validation

```powershell
pnpm exec supabase db reset --workdir .
pnpm smoke:12
pnpm --filter apps-worker typecheck
pnpm --filter apps-worker test
pnpm typecheck
pnpm test
pnpm check:docs
git diff --check
```

If `apps-worker` still has placeholder scripts after the plan, replace the worker-specific commands with the commands the accepted plan adds.
