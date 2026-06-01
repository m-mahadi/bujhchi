# assignments

owner: Monir
lifecycle: active
blast_radius_unit: assignment authoring, publishing, and delivery snapshots
last_verified: 2026-06-01 @ block-19

## purpose

Owns reusable assignment content, delivery rules, frozen snapshots, deadlines, and assignment processing state transitions.

## schema_tables

All in `supabase/migrations/003_assignments.sql`:

| Table | Purpose |
|-------|---------|
| `assignments` | Reusable teacher-owned content. Has `extraction_status` (`pending`→`extracting`→`extracted`→`confirmed`→`failed`) and `status` (`draft`/`ready`/`archived`). `qp_storage_path` / `ms_storage_path` are NULL on draft create (Block 19) until upload-material records server-derived paths. |
| `assignment_questions` | Selected questions inside an assignment. Holds `max_marks`, `display_order`, subpart JSONB. Locked after delivery. |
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
- `public.teacher_create_assignment(...)` — SECURITY DEFINER RPC; inserts draft row with NULL storage paths.
- `public.teacher_record_assignment_material(...)` — SECURITY DEFINER RPC; records server-derived storage path after ownership + prefix checks.
- `packages/domain/src/assignments/index.ts` — no verified domain symbols yet (placeholder).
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
- `apps/web/src/lib/assignments/assignments.ts`
- `apps/web/tests/assignments.test.ts`
- `packages/db/tests/smoke-08.mjs`
- `packages/db/tests/rls-11.mjs`
- `packages/domain/src/assignments/index.ts`
- `design/11-database-schema.md` §3–4 Assignments and deliveries
- `design/12-rls-design.md`

## non_obvious_patterns

- **Assignment content is separate from delivery.** `assignments` + `assignment_questions` are reusable. `assignment_deliveries` is the concrete, time-bound release. Editing an assignment after delivery is blocked by convention; to change delivered content, duplicate the assignment.
- **`questions_snapshot` is frozen at publish.** It lives on `assignment_deliveries` and must NOT drift with later edits to `assignment_questions`.
- **Block 11 enforces delivery immutability in the database.** Once a delivery exists, assignment content/question fields are blocked from mutation; after publish, `questions_snapshot` is immutable.
- **Raw delivery rows are not the student/teacher API.** Block 11 intentionally grants normal users no direct `assignments`, `assignment_questions`, or `assignment_deliveries` access. Future blocks must expose sanitized views/RPCs deliberately.
- **Mark scheme is separated into `delivery_grading_snapshot`** (in `005_processing.sql`) for column-level access control. Students must never see mark scheme text. Block 22 writes both snapshots atomically.
- **Class Diagnosis is a stable snapshot**, not a live query. `class_diagnosis_snapshot` is generated once after grading (Block 30) and stored. Admin regeneration (`admin_regenerate_class_diagnosis()`) must write the prior snapshot to `class_diagnosis_snapshot_history` first.
- **`held` delivery status is derived** from the latest active `batch_processing_runs.status`. The two must be kept in sync; do not update one without the other.
- **`private.lock_assignment_delivery(uuid)`** (migration 017) is the shared transaction-scoped advisory lock for any workflow mutating delivery participation. Block 18 backfill, Block 22 publish, and Block 26 close all acquire it in ascending delivery `id` order and re-check status/deadline after the lock.
- **`questions_snapshot` may be a legacy top-level JSON array or Block 22 `{schema_version, questions, total_max_marks}`.** Block 18 normalizes both when backfilling late-join submission slots.

## common_modification_recipes

- Check delivery snapshot rules before changing assignment editing behavior.
- Keep assignment public surfaces separate from storage and grading adapters.
- Update the consumer registry when stable delivery or assignment exports change.

## what_breaks_if_wrong

Teachers can publish the wrong content, deliveries can mutate after release, or downstream grading context becomes inconsistent.
