# self-practice

owner: Monir
lifecycle: planned
blast_radius_unit: student-private practice sessions, sharing, and recommendation safety
last_verified: 2026-05-27 @ 4713393

## purpose

Owns self-practice session setup, trial and paid continuation rules, result sharing, and private-practice visibility boundaries. This module is entirely AUG-15 scope — no schema work has been done yet.

## schema_tables

**None yet.** Self-practice tables are [AUG-15] scope and will be created in a dedicated migration during Stage 4 (Blocks 41–44). Tables planned:

| Table | Planned migration | Purpose |
|-------|------------------|---------|
| `paper_packs` | Block 41 | Student credit packs (3/5/10 papers). UNIQUE key ties to `purchase_orders`. |
| `self_practice_sessions` | Block 42 | One student-owned full-paper session. Has `funding_type` (`trial`/`paid_pack`/`admin_granted`), `setup_status`. |
| `self_practice_answers` | Block 42 | One answer inside a session. Mirrors `grade_results` shape per-answer. |
| `self_practice_answer_images` | Block 42 | One image file per answer. Required before AUG-15 launch. |
| `practice_recommendations` | Block 44 | Teacher-created paper recommendation (no automatic result reveal). |
| `result_shares` | Block 44 | Student-issued permission for a connected teacher to see one session's result. Revocable. |

## public_surface

- `packages/domain/src/self-practice/index.ts` — no verified symbols yet (placeholder).
- `packages/integrations/src/` — no self-practice adapter yet.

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
- **Trial atomicity is mandatory.** `create_trial_self_practice_session()` RPC must: (1) `SELECT FOR UPDATE` on the `students` row, (2) verify `has_used_trial = false`, (3) insert session, (4) set `has_used_trial = true` — all in one transaction. If setup fails after this, `has_used_trial` is NOT reset; the student must contact admin support.
- **Connected-teacher rule** for `result_shares`: a student may share with a teacher only if they have at least one `enrollments` row where `joined_at IS NOT NULL` AND NOT (`status = 'removed' AND with_access_revoked = true`). Current enrollment is not required — a past active enrollment qualifies.
- **Sharing is revocable.** After revocation, the teacher gets zero rows on the next query. In-flight signed URLs (≤ 2 min TTL) expire naturally.
- **`fulfillments.paper_pack_id`** has no FK in the current schema until the `paper_packs` table is created in Block 41. The check constraint already enforces non-null when `fulfillment_type = 'paper_pack'`.

## common_modification_recipes

- Read the self-practice and sharing rules before exposing any new surface.
- Keep storage paths, signed URLs, and provider details outside pure domain exports.
- Update the consumer registry when a stable share or self-practice contract changes.

## what_breaks_if_wrong

Private student work can leak, sharing can become irreversible, or teacher analytics can mix private practice with classroom facts.
