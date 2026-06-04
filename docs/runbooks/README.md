# Runbooks

Operational notes go here as they become real:

- local setup;
- Supabase reset and migration checks;
- worker retry and dead-letter handling;
- payment webhook replay;
- AI cost and prompt rollback;
- launch readiness checks.

## Index

- [launch-readiness.md](launch-readiness.md) — July 23, 2026 teacher-beta quality-gate
  checklist with evidence (Block 40). Start here before turning on the private launch.
- [backup-restore-drill.md](backup-restore-drill.md) — backup + restore drill procedure
  (blocking gate for live payments).
- [credential-rotation.md](credential-rotation.md) — privileged-secret inventory, rotation
  triggers, and per-secret rotation steps.

The launch load driver lives at `scripts/load/run.mjs` (`pnpm load:test <scenario>`); see
launch-readiness.md Gate 13 for usage.
