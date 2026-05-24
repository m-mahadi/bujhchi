# Start Here

Use `D:\bujhchi` as the repo root.

For the first real coding pass, follow the design build order:

1. `design/99999-build-order.md`
2. `implementation/01-build-order.md`
3. `implementation/02-repo-and-module-system.md`
4. `design/13-system-architecture.md`
5. `design/14-api-service-architecture.md`

The first production code should land in the root monorepo skeleton:

```txt
apps/
  web/
  mobile/
  worker/

packages/
  contracts/
  domain/
  db/
  integrations/
  shared/
  ui/
```

The old `phase-1-grading-prototype/` folder can be mined for grading and paper-processing ideas, but new platform code should not grow inside it.
