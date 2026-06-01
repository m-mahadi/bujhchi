# classrooms

owner: Monir
lifecycle: rls_complete
blast_radius_unit: batch membership, join flows, and teacher-student classroom boundaries
last_verified: 2026-06-02 @ block-22

## purpose

Owns batches, enrollments, join-code behavior, and classroom relationship rules between teachers and students.

## schema_tables

All in `supabase/migrations/002_classroom.sql`:

| Table | Purpose |
|-------|---------|
| `batches` | Teacher-owned classroom group. Holds `join_code` (10-char, unambiguous alphabet), `join_code_rotated_at`, `status` (`active`/`archived`) |
| `enrollments` | One row per (student, batch) pair — never duplicated; reactivated instead of re-inserted |

Key constraints on `enrollments`:
- `UNIQUE (student_id, batch_id)`
- `status` CHECK (`requested`, `active`, `left`, `removed`, `rejected`)
- `status = 'removed'` requires `removed_at IS NOT NULL AND removed_by_teacher_id IS NOT NULL`
- `with_access_revoked = true` requires `status = 'removed'`
- `status = 'left'` requires `left_at IS NOT NULL`

Indexes:
- `batches(teacher_id, status)` — teacher home dashboard
- `enrollments(batch_id, status)` and `enrollments(student_id, batch_id, status)` — bidirectional lookup

## public_surface

- `packages/domain/src/classrooms/index.ts` — no verified domain symbols yet (placeholder).
- `packages/contracts/src/classrooms.ts` — `CreateBatchRequest`/`Response`, `RegenerateJoinCodeResponse`, `JoinBatchRequest`/`Response`, `EnrollmentActionResponse`, `JOIN_CODE_PATTERN`, `parseCreateBatchRequest()`, `parseJoinBatchRequest()`.
- DB tables in `002_classroom.sql` plus RLS helpers/policies in `010_rls_classroom.sql` are the current stable surface.
- `POST /api/v1/batches` — teacher Bearer auth + idempotency; creates batch with collision-checked 10-char join code (Block 16).
- `POST /api/v1/batches/:id/regenerate-join-code` — owning teacher rotates join code in place; auto-rejects pending `requested` enrollments on that batch (Block 16).
- `POST /api/v1/enrollments/join` — student Bearer auth; calls `student_join_batch_by_code` RPC; 5/min per-IP rate limit; hash-only audit on invalid codes (Block 17).
- `POST /api/v1/enrollments/:id/accept` and `POST /api/v1/enrollments/:id/reject` — owning active-plan teacher; calls `teacher_respond_to_enrollment` RPC; accept atomically enqueues `EnrollmentActivatedEvent` (Block 17).
- `POST /api/v1/assignments/:id/deliver` — consumes active enrollments in an active owned batch to create initial submission slots (Block 22).
- `private.generate_join_code()` — 10-char generator used by rotate RPC (`015_batch_join_code_rpc.sql`).
- `public.teacher_rotate_batch_join_code(batch_id)` — teacher-owned join-code rotation RPC (Block 16).
- `public.student_join_batch_by_code(join_code)` — student-owned join-by-code upsert/reapply RPC (Block 17).
- `public.teacher_respond_to_enrollment(enrollment_id, action)` — teacher-owned idempotent accept/reject with atomic queue enqueue on accept (Block 17).
- `public.teacher_set_enrollment_status(enrollment_id, status)` remains the Block 10 RLS-tested primitive (raises on non-`requested`); the Block 17 API uses `teacher_respond_to_enrollment` instead for idempotent replay + event publish.
- `private.teacher_owns_batch(uuid)`, `private.student_is_or_was_in_batch(uuid, uuid)`, and `private.batch_is_active(uuid)` are stable RLS helpers.

## allowed_dependencies

- `@bujhchi/types`
- `@bujhchi/shared`
- `identity` domain rules when relationship checks require active teacher/student state

## forbidden_dependencies

- `@bujhchi/db` from pure domain code
- `@bujhchi/integrations`
- grading runtime internals

## key_files

- `supabase/migrations/002_classroom.sql`
- `supabase/migrations/010_rls_classroom.sql`
- `supabase/migrations/015_batch_join_code_rpc.sql`
- `supabase/migrations/016_enrollment_join_respond_rpc.sql`
- `supabase/migrations/017_enrollment_backfill_rpc.sql`
- `supabase/migrations/020_assignment_deliver.sql`
- `apps/worker/src/enrollment-backfill/`
- `apps/web/src/lib/classrooms/batches.ts`
- `apps/web/src/lib/classrooms/enrollments.ts`
- `apps/web/src/app/api/v1/batches/`
- `apps/web/src/app/api/v1/enrollments/`
- `apps/web/tests/batches.test.ts`
- `apps/web/tests/enrollments.test.ts`
- `packages/db/tests/rls.mjs`
- `packages/db/tests/smoke-08.mjs`
- `packages/domain/src/classrooms/index.ts`
- `design/11-database-schema.md` §2 Batches and enrollments
- `design/12-rls-design.md`

## non_obvious_patterns

- **One enrollment row per (student, batch) forever.** If a student leaves and rejoins, the existing row's status flips back to `requested` via RPC — a second row is never inserted. This is enforced by the UNIQUE constraint.
- **Join codes are 10-char, unambiguous-alphabet, cryptographically random.** The alphabet deliberately excludes 0/O/1/I/L to prevent visual confusion. Create uses app-side generation with UNIQUE retry; regenerate uses `private.generate_join_code()` inside the rotate RPC. Codes do not expire in V1 — explicit invalidation is via regenerate (overwrite-in-place; no revoked-code history).
- **Regenerate auto-rejects all pending requests on the batch.** Enrollments are keyed by `batch_id`, not join code, so rotation rejects every `requested` enrollment on that batch (clean-slate when a code leaks).
- **Historical classroom relationships matter** for teacher visibility (teachers always see historical submissions from their batches) and for self-practice sharing eligibility (Block 44: connected-teacher = `joined_at IS NOT NULL`).
- **Enrollment transitions are RPC/service-controlled in V1.** No direct client UPDATE on `enrollments.status` is allowed. Block 10's `teacher_set_enrollment_status()` is the RLS-tested primitive; Block 17's API uses `teacher_respond_to_enrollment()` for idempotent accept/reject plus atomic `EnrollmentActivatedEvent` enqueue. Block 18's `apps/worker` run-once worker consumes those events and backfills submission slots.
- **Late-join backfill targets `published` deliveries with `deadline > now()`.** Build-order wording `status = 'open'` maps to `published` in schema. Closed/completed/draft/held/processing deliveries are skipped; post-lock re-check prevents racing a closing delivery.
- **Publish consumes only active enrollments.** Block 22 locks the active owned batch and publish-time `enrollments.status = 'active'` rows, creates slots for that set, and leaves `requested`, `rejected`, `left`, and `removed` students without slots.
- **Zero active enrollments is valid.** Publishing an active owned batch with no active students creates the delivery and snapshots with `submissions_created = 0`; future accepted students rely on Block 18 backfill while the delivery remains `published` and before the deadline.
- **Backfill re-derives from `enrollment_id` only.** If the enrollment is no longer `active` at processing time, the worker acks as a no-op.
- **Join-by-code requires a SECURITY DEFINER RPC.** Pre-enrollment students cannot read `batches` by join code under Block 10 RLS; `student_join_batch_by_code` resolves the code and returns batch/teacher names.
- **Join status matrix:** new/`requested` replay → 200 `requested`; `rejected`/`left` reapply → 200 `requested`; `active` → 409; `removed` → 409. Accept on `requested` publishes exactly one queue event; replay on `active`/`rejected` does not re-enqueue.
- **Wrong-code audit is hash-only.** Invalid well-formed codes write `admin_audit_logs.action_type = enrollment_join_invalid_code` with `attempted_code_sha256` — never the raw code or tokens.
- Expired-plan teachers can read their own batch/enrollment metadata but cannot create/update batches or answer enrollments.
- **`with_access_revoked`** is a student-side access flag for misconduct removals. Setting it true in the same transaction must deactivate any `result_shares` between that student and that teacher (Block 44).

## common_modification_recipes

- Read enrollment status rules (`design/11-database-schema.md` §2) before changing join or removal behavior.
- Keep classroom public surfaces thin and explicit.
- Update the consumer registry if any stable classroom export or API lane changes.

## what_breaks_if_wrong

Students can join the wrong batch, lose legitimate historical visibility, or leak data across teacher boundaries.
