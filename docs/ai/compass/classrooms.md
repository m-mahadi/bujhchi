# classrooms

owner: Monir
lifecycle: schema_complete
blast_radius_unit: batch membership, join flows, and teacher-student classroom boundaries
last_verified: 2026-05-28 @ block-08

## purpose

Owns batches, enrollments, join-code behavior, and classroom relationship rules between teachers and students.

## schema_tables

All in `supabase/migrations/002_classroom.sql`:

| Table | Purpose |
|-------|---------|
| `batches` | Teacher-owned classroom group. Holds `join_code` (10-char, unambiguous alphabet), `status` (`active`/`archived`) |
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
- DB tables in `002_classroom.sql` are the current stable surface; RLS policies come in Block 10.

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
- `packages/db/tests/smoke-08.mjs`
- `packages/domain/src/classrooms/index.ts`
- `design/11-database-schema.md` §2 Batches and enrollments
- `design/12-rls-design.md`

## non_obvious_patterns

- **One enrollment row per (student, batch) forever.** If a student leaves and rejoins, the existing row's status flips back to `requested` via RPC — a second row is never inserted. This is enforced by the UNIQUE constraint.
- **Join codes are 10-char, unambiguous-alphabet, cryptographically random.** The alphabet deliberately excludes 0/O/1/I/L to prevent visual confusion. Rate limits apply at both per-IP and per-user levels.
- **Historical classroom relationships matter** for teacher visibility (teachers always see historical submissions from their batches) and for self-practice sharing eligibility (Block 44: connected-teacher = `joined_at IS NOT NULL`).
- **Enrollment transitions are RPC/service-controlled in V1.** No direct client UPDATE on `enrollments.status` is allowed. RLS in Block 10 will enforce this.
- **`with_access_revoked`** is a student-side access flag for misconduct removals. Setting it true in the same transaction must deactivate any `result_shares` between that student and that teacher (Block 44).

## common_modification_recipes

- Read enrollment status rules (`design/11-database-schema.md` §2) before changing join or removal behavior.
- Keep classroom public surfaces thin and explicit.
- Update the consumer registry if any stable classroom export or API lane changes.

## what_breaks_if_wrong

Students can join the wrong batch, lose legitimate historical visibility, or leak data across teacher boundaries.
