# assignments

owner: Monir
lifecycle: active
blast_radius_unit: assignment authoring, publishing, and delivery snapshots
last_verified: 2026-06-02 @ block-28

## purpose

Owns reusable assignment content, material extraction contracts, delivery rules, frozen snapshots, deadlines, and assignment processing state transitions.

## schema_tables

All in `supabase/migrations/003_assignments.sql`:

| Table | Purpose |
|-------|---------|
| `assignments` | Reusable teacher-owned content. Has `extraction_status` (`pending`→`extracting`→`extracted`→`confirmed`→`failed`) and `status` (`draft`/`ready`/`archived`). `qp_storage_path` / `ms_storage_path` are NULL on draft create (Block 19) until upload-material records server-derived paths. |
| `assignment_questions` | Selected questions inside an assignment. Holds `question_text`, `max_marks`, `display_order`, `rubric_notes` (mark scheme text from Block 21 confirm), `question_context` (QP mini-PDF metadata JSONB), subpart JSONB. Locked after delivery. |
| `assignment_deliveries` | One concrete release of one assignment to one batch. Holds frozen `questions_snapshot` (student-safe), `class_diagnosis_snapshot`, deadline, status. |

**Deferred:** `class_diagnosis_snapshot_history` is named in `design/11-database-schema.md` §4 but was explicitly deferred out of Block 08 (mini-spec line 17) and was not picked up in Block 09 either. It's needed only when admin regenerates a Class Diagnosis. Add it before Block 30 (Class Diagnosis generation).

Key constraints:
- `assignment_questions(assignment_id, display_order)` UNIQUE
- `assignment_deliveries(assignment_id, batch_id)` UNIQUE — one delivery per assignment-batch pair in V1
- `assignment_deliveries.status` CHECK (`draft`, `published`, `closed`, `held`, `processing`, `completed`, `failed`)

**Snapshot split** (set at publish, Block 22):
- `assignment_deliveries.questions_snapshot` — student-safe (question text, marks; NO mark scheme)
- `delivery_grading_snapshot` (in `005_processing.sql`) — worker/teacher only (mark scheme text)

## public_surface

- `POST /api/v1/assignments` — teacher Bearer create draft assignment (Block 19). Returns sanitized `{ assignment_id, title, status }` only.
- `POST /api/v1/assignments/:id/upload-material` — teacher Bearer provision signed PDF upload URL + record path (Block 19).
- `GET /api/v1/assignments/:id/question-review` — teacher Bearer sanitized draft extraction for review UI (Block 21; service-role read after ownership check).
- `GET /api/v1/assignments/:id/material-read-urls` — teacher Bearer 120s signed read URLs for QP + MS PDFs (Block 21).
- `POST /api/v1/assignments/:id/confirm-questions` — teacher Bearer lock confirmed questions (Block 21; Idempotency-Key required).
- `POST /api/v1/assignments/:id/deliver` — teacher Bearer publish to an active owned batch (Block 22; Idempotency-Key required). Returns only delivery id, deadline, student-safe `questions_snapshot`, and `submissions_created`.
- `GET /api/v1/student/deliveries` — student Bearer list of the caller's delivered assignments (Block 23). Service-role read scoped by the student's own `submissions` rows; returns student-safe `{ delivery_id, assignment_title, batch_name, deadline, submission_status, question_count, total_max_marks }`, soonest-deadline first. Never mark scheme.
- `GET /api/v1/student/deliveries/:id` — student Bearer question view for one delivery (Block 23). 404 `DELIVERY_NOT_FOUND` unless the caller owns a submission for it. Returns student-safe `questions` from `questions_snapshot`; never mark scheme.
- `public.teacher_confirm_assignment_questions(...)` — SECURITY DEFINER RPC; replaces `assignment_questions`, sets `status = ready`, `extraction_status = confirmed`, `total_max_marks` from selected rows; context re-derived from `draft_extraction` by question number with draft-order fallback for teacher-renumbered questions.
- `public.teacher_deliver_assignment(...)` — SECURITY DEFINER RPC; atomically creates one published delivery, `delivery_grading_snapshot`, `not_started` submissions for publish-time active enrollments, and selected-question answer slots.
- `public.teacher_create_assignment(...)` — SECURITY DEFINER RPC; inserts draft row with NULL storage paths.
- `public.teacher_record_assignment_material(...)` — SECURITY DEFINER RPC; records server-derived storage path after ownership + prefix checks.
- `packages/domain/src/assignments/index.ts` — `extractMaterials()` pure domain orchestrator (Block 20). Takes assignment id + QP/MS storage paths plus injected OCR loader, question segmenter, mark-scheme segmenter, QP-only context-PDF cutter, and AI-call audit recorder. Returns teacher-reviewable `ExtractMaterialsResult` with per-question clipped-region `context_document` mini PDFs and non-empty `mark_scheme_text`.
- DB tables in `003_assignments.sql` are the current stable surface.
- Raw assignment tables remain admin-support visible only through authenticated RLS. Teacher/student assignment and delivery reads must use future sanitized API/RPC surfaces, not direct table access. Block 19 preserves hard-deny teacher SELECT on raw `assignments`.

## allowed_dependencies

- `@bujhchi/types`
- `@bujhchi/shared`
- `classrooms` domain rules for batch-scoped delivery decisions

## forbidden_dependencies

- `@bujhchi/db` from pure domain code
- `@bujhchi/integrations`
- direct UI imports

## key_files

- `supabase/migrations/003_assignments.sql`
- `supabase/migrations/005_processing.sql` (`delivery_grading_snapshot` table)
- `supabase/migrations/011_rls_assignments.sql`
- `supabase/migrations/018_assignment_create_material.sql`
- `supabase/migrations/019_assignment_confirm_questions.sql`
- `supabase/migrations/020_assignment_deliver.sql`
- `apps/web/src/app/teacher/assignments/[id]/review/page.tsx`
- `docs/workflows/block-21-teacher-confirms-questions-mini-spec.md`
- `docs/workflows/block-22-publish-delivery-create-submission-slots-mini-spec.md`
- `apps/web/src/lib/assignments/assignments.ts`
- `apps/web/src/lib/assignments/deliver.ts`
- `apps/web/src/lib/assignments/deliver-rpc.ts`
- `apps/web/src/app/api/v1/assignments/[id]/deliver/route.ts`
- `apps/web/tests/assignments.test.ts`
- `packages/db/tests/smoke-08.mjs`
- `packages/db/tests/rls-11.mjs`
- `packages/domain/src/assignments/index.ts`
- `packages/domain/tests/extract-materials.test.ts`
- `docs/workflows/block-20-question-mark-scheme-extraction-mini-spec.md`
- `design/11-database-schema.md` §3–4 Assignments and deliveries
- `design/12-rls-design.md`

## non_obvious_patterns

- **Assignment content is separate from delivery.** `assignments` + `assignment_questions` are reusable. `assignment_deliveries` is the concrete, time-bound release. Editing an assignment after delivery is blocked by convention; to change delivered content, duplicate the assignment.
- **`questions_snapshot` is frozen at publish.** It lives on `assignment_deliveries` and must NOT drift with later edits to `assignment_questions`.
- **Block 11 enforces delivery immutability in the database.** Once a delivery exists, assignment content/question fields are blocked from mutation; after publish, `questions_snapshot` is immutable.
- **Block 22 closes the insert/delete replacement gap.** `020_assignment_deliver.sql` blocks `assignment_questions` inserts and deletes after any delivery exists, so Block 21's replace-all confirm flow cannot rewrite delivered content.
- **Raw delivery rows are not the student/teacher API.** Block 11 intentionally grants normal users no direct `assignments`, `assignment_questions`, or `assignment_deliveries` access. Future blocks must expose sanitized views/RPCs deliberately.
- **Block 23 is the student delivery read surface, via a sanitized server API — not opened RLS.** `GET /api/v1/student/deliveries[/:id]` does a service-role read gated by the caller owning a `submissions` row for the delivery (the same condition as the prepared-but-unwired `private.student_can_read_delivery` helper). It reads only `questions_snapshot` and never `delivery_grading_snapshot`/`rubric_notes`, so mark schemes cannot reach students. The mobile app consumes this API with its Bearer token; it does not query Supabase tables directly. Do not "fix" this by adding student SELECT policies to the raw tables.
- **The student delivery read normalizes both snapshot shapes.** `normalizeQuestionsSnapshot` in `apps/web/src/lib/student/deliveries.ts` handles the Block 22 object form and the legacy top-level array (which lacks `question_text`, defaulting it to `""`), mirroring the Block 18 backfill normalization.
- **Mark scheme is separated into `delivery_grading_snapshot`** (in `005_processing.sql`) for column-level access control. Students must never see mark scheme text. Block 22 writes both snapshots atomically and the publish API never returns `rubric_notes`, `mark_scheme_text`, storage paths, or question context paths.
- **`extractMaterials()` is pure domain orchestration.** It has zero DB/storage/provider imports and uses injected ports for OCR loading, question/mark-scheme segmentation, QP-only context-PDF cutting, and `ai_provider_calls` audit recording.
- **`context_document` is the authoritative per-question context.** Each question carries a mini PDF cut from ordered `context_regions` in the original question paper so diagrams, figures, tables, layout, shared stems, and embedded source-booklet passages remain visible without leaking neighbouring questions. `context_text` is only an optional OCR transcript for search/review, not the source of truth.
- **Block 20 enforces the material extraction contract before persistence.** Both source PDFs are capped at 60 pages, model/segmenter output is normalized and validated, each question must have aligned non-empty mark-scheme text and a valid QP-only context document, and invalid output fails closed with `ExtractMaterialsError` rather than returning partial extraction.
- **Block 20 returns mark-scheme text only for teacher-review/worker flows.** It is not student-safe; Block 22 must keep question-paper context documents separate from mark schemes and write mark schemes only to `delivery_grading_snapshot`.
- **Class Diagnosis is a stable snapshot**, not a live query. `class_diagnosis_snapshot` is generated once after grading (Block 30) and stored. Admin regeneration (`admin_regenerate_class_diagnosis()`) must write the prior snapshot to `class_diagnosis_snapshot_history` first.
- **`held` delivery status is derived** from the latest active `batch_processing_runs.status`. The two must be kept in sync; do not update one without the other.
- **Block 27 owns `closed -> processing|held|completed`.** `start_batch_processing_run()` updates `assignment_deliveries.status` in the same transaction as the processing run. `processing` means grading jobs were queued, `held` means credit policy blocked queueing. Block 28 owns the later `processing -> completed` release path for real grading results. **Zero-upload deliveries** also reach `completed` immediately, and Block 28's migration `024` forward-fixed that branch so it now releases its submissions to `results_ready` and emits a `RunCompletedEvent` (previously they were stranded at `locked_for_processing`).
- **Block 22 uses a separate publish lock before a delivery id exists.** `teacher_deliver_assignment` uses `pg_advisory_xact_lock(170742114, hashtext(assignment_id || ':' || batch_id))` to serialize duplicate publish for one assignment/batch. After the delivery exists, Block 18 backfill and future close workflows use `private.lock_assignment_delivery(uuid)` for per-delivery participation changes.
- **`questions_snapshot` may be a legacy top-level JSON array or Block 22 `{schema_version, questions, total_max_marks}`.** Block 18 normalizes both when backfilling late-join submission slots.
- **Block 22 writes object-form snapshots only.** New deliveries use `schema_version = 1`, selected questions only, ordered by `display_order`, and `total_max_marks` recomputed from selected rows.
- **Publishing does not start processing.** Block 22 creates no `batch_processing_runs`, queue messages, grading jobs, notifications, storage URLs, or student read surface. Processing begins only after Block 26 closes the delivery, emits `delivery_events`, and Block 27's grace-window guard has elapsed.

## common_modification_recipes

- Check delivery snapshot rules before changing assignment editing behavior.
- Keep assignment public surfaces separate from storage and grading adapters.
- Publish delivery through `POST /api/v1/assignments/:id/deliver` / `teacher_deliver_assignment`; do not add client writes to raw delivery, grading snapshot, submission, or answer-slot tables.
- **Block 21 confirm maps API `mark_scheme_text` to `assignment_questions.rubric_notes`.** Do not expose `rubric_notes` on student-safe surfaces; Block 22 writes mark scheme only to `delivery_grading_snapshot`.
- **Block 21 re-derives `question_context` from `draft_extraction`.** It matches by `question_number`, then falls back to original draft order/display order so teacher-renumbered questions keep their QP mini-PDF context. Do not trust client-supplied storage paths for context mini-PDFs.
- When wiring extraction persistence (future worker), write `draft_extraction` + `extraction_status = extracted` before Block 21 review; Block 21 does not call `extractMaterials()`.
- Update the consumer registry when stable delivery or assignment exports change.

## what_breaks_if_wrong

Teachers can publish the wrong content, deliveries can mutate after release, or downstream grading context becomes inconsistent.
