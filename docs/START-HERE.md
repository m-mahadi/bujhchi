# Start Here

Use `D:\bujhchi` as the repo root.

For the first real coding pass, follow the design build order:

1. `design/99999-build-order.md`
2. `docs/implementation/01-build-order.md`
3. `docs/implementation/02-repo-and-module-system.md`
4. `design/13-system-architecture.md`
5. `design/14-api-service-architecture.md`

The first production code should land in the root monorepo skeleton:

```txt
apps/
  web/
  mobile/
  worker/

packages/
  types/
  contracts/
  domain/
  db/
  integrations/
  shared/
  ui/
```

Reference material lives under `reference/`. The old grading prototype can be mined from `reference/prototypes/phase-1-grading-prototype/`, but new platform code should not grow inside it.
