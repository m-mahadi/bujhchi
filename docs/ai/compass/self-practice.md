# self-practice

owner: Monir
lifecycle: active
blast_radius_unit: student-private practice sessions, sharing, and recommendation safety
last_verified: 2026-06-05 @ block-42 (validated, uncommitted)

## purpose

Owns self-practice session setup, trial and paid continuation rules, result sharing, and private-practice visibility boundaries. This module is entirely AUG-15 scope — no schema work has been done yet.

## schema_tables

`paper_packs` (migration `030`, Block 41) and `self_practice_sessions` + `self_practice_grading_snapshots` (migration `031`, Block 42) **now exist**; the answer/image tables are still [AUG-15] scope (Block 43).

| Table | Migration | Status | Purpose |
|-------|-----------|--------|---------|
| `paper_packs` | `030` | **created** (Block 41) | Student paper-pack entitlement (3/5/10 papers). `student_id`→students, nullable `purchase_order_id`→purchase_orders, `papers_purchased`>0, `papers_remaining` 0..purchased, `expires_at` NOT NULL (30d), `status` active/exhausted/expired/revoked. Index `(student_id,status,expires_at)`; **unique partial** `(purchase_order_id) WHERE NOT NULL`. RLS: student-own SELECT (`private.current_student_id()`) + admin SELECT; **no** client writes (service-only, written by `fulfill_sslcommerz_webhook`). Consumed (decremented `FOR UPDATE`) on **setup success** by `complete_self_practice_setup` (Block 42). |
| `self_practice_sessions` | `031` | **created** (Block 42) | One student-owned full-paper session. `funding_type` (`trial`/`paid_pack`/`admin_granted`), nullable `paper_pack_id`, nullable `qp_storage_path`/`ms_storage_path` (set on upload), `setup_status` (pending/setup_complete/setup_failed), `extracted_questions` jsonb (**student-safe only — never mark schemes**), `status`. RLS: student-own SELECT + admin SELECT; **no client writes** (RPC/service only). |
| `self_practice_grading_snapshots` | `031` | **created** (Block 42) | Service-only per-question mark schemes (`self_practice_session_id` PK→sessions ON DELETE CASCADE, `per_question` jsonb). RLS on, **no SELECT grant / no policy** → unreachable by students/teachers; only service_role (Block 43 grading) reads it. Mirrors the questions_snapshot vs delivery_grading_snapshot split. |
| `self_practice_answers` | Block 43 | One answer inside a session. Mirrors `grade_results` shape per-answer. |
| `self_practice_answer_images` | Block 43 | One image file per answer. Required before AUG-15 launch. |
| `practice_recommendations` | Block 44 | Teacher-created paper recommendation (no automatic result reveal). |
| `result_shares` | Block 44 | Student-issued permission for a connected teacher to see one session's result. Revocable. |

## public_surface

- `packages/domain/src/self-practice/index.ts` — `buildSelfPracticeSetup(questions, { trial })` → `{ extracted_questions (student-safe), grading_snapshot (mark schemes) }`, applying the trial 2-question cap to both from the SAME capped set; `TRIAL_QUESTION_LIMIT = 2`.
- `packages/contracts/src/self-practice.ts` — `parseCreateSessionRequest`, `parseSelfPracticeUploadRequest`, `bucketForSelfPracticeFileKind`, session/upload/status response types, bucket + file-kind constants.
- Endpoints (Block 42): `POST /api/v1/self-practice/sessions` (create trial|paid), `POST …/sessions/:id/upload-material` (signed PDF upload), `POST …/sessions/:id/start-setup` (enqueue), `GET …/sessions/:id` (status + student-safe questions).
- RPCs (migration 031): `create_trial_self_practice_session` / `create_paid_self_practice_session` (**service-role only**, JWT-verified student id), `student_record_self_practice_material`, `student_start_self_practice_setup`, `complete_self_practice_setup` / `fail_self_practice_setup` (service-only).
- pgmq queue `self_practice_setup` consumed by `apps/worker/src/self-practice-setup-worker/` (runs `extractMaterials()` with real Mistral OCR + local segmenters + a QP-reference cutter, env-gated fakes when `MISTRAL_API_KEY` is absent).

## allowed_dependencies

- `@bujhchi/types`
- `@bujhchi/shared`
- `identity` and `classrooms` rules when connected-teacher checks matter

## forbidden_dependencies

- `@bujhchi/db` from pure domain code
- `@bujhchi/integrations`
- teacher analytics internals

## key_files

- `packages/domain/src/self-practice/index.ts`
- `design/11-database-schema.md` §9–11 Self-practice, paper packs, sharing
- `design/12-rls-design.md` — locked decisions on sharing, connected-teacher rule
- `design/99999-build-order.md` Blocks 41–44

## non_obvious_patterns

- **Self-practice data is private by default.** It must not feed into teacher assignment analytics.
- **Trial atomicity is mandatory.** `create_trial_self_practice_session()` RPC: (1) `SELECT FOR UPDATE` on the `students` row, (2) verify `has_used_trial = false`, (3) insert session, (4) set `has_used_trial = true` — all in one transaction. If setup fails after this, `has_used_trial` is NOT reset; the student must contact admin support.
- **Both create RPCs are service-role only and take an explicit `p_student_id`.** The `has_used_trial` write trips the `private.enforce_student_profile_client_update` guard (migration 009) unless `auth.role() = 'service_role'`; a SECURITY DEFINER RPC still carries the caller's `authenticated` JWT role, so the create endpoint authenticates the student then calls the RPC via the **service client** with the JWT-verified id (the service-client + ownership pattern from Blocks 25/29–31).
- **Mark schemes never reach a student-readable surface.** `self_practice_sessions.extracted_questions` (student-own RLS) holds only student-safe fields; per-question mark-scheme text lives in the service-only `self_practice_grading_snapshots` table. `buildSelfPracticeSetup` produces both projections.
- **Paper consumed on setup success, not at create.** `create_paid_*` only validates/links a usable pack (`papers_remaining_after` is a projection); `complete_self_practice_setup` decrements one paper `FOR UPDATE` only when extraction succeeds. A concurrent oversell of a 1-paper pack is caught there (`P3506` → `setup_failed`).
- **Extraction is async.** `upload-material` returns `status: "uploaded"`; the student calls `start-setup` (after both PDFs are uploaded) to enqueue the `self_practice_setup` job; `GET …/:id` returns `setup_status` and, once `setup_complete`, the student-safe `extracted_questions`. The worker reuses Block 20's `extractMaterials()` (mini-PDF cutting is replaced by a QP-reference cutter — a self-practice student owns the whole paper).
- **Connected-teacher rule** for `result_shares`: a student may share with a teacher only if they have at least one `enrollments` row where `joined_at IS NOT NULL` AND NOT (`status = 'removed' AND with_access_revoked = true`). Current enrollment is not required — a past active enrollment qualifies.
- **Sharing is revocable.** After revocation, the teacher gets zero rows on the next query. In-flight signed URLs (≤ 2 min TTL) expire naturally.
- **`fulfillments.paper_pack_id`** now has an FK to `paper_packs(id)` ON DELETE RESTRICT (added with the table in migration `030`, Block 41). The check constraint enforces non-null when `fulfillment_type = 'paper_pack'`. Paper-pack purchase + fulfillment is **done** (Block 41); session consumption of a pack is Block 42.

## common_modification_recipes

- Read the self-practice and sharing rules before exposing any new surface.
- Keep storage paths, signed URLs, and provider details outside pure domain exports.
- Update the consumer registry when a stable share or self-practice contract changes.

## what_breaks_if_wrong

Private student work can leak, sharing can become irreversible, or teacher analytics can mix private practice with classroom facts.
