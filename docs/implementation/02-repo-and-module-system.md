# 02 - Repo And Module System

## Purpose

Bujhchi should feel like a small, disciplined internal platform: clear ownership, clear interfaces, and enough documentation that one module can be changed without understanding the entire product.

The goal is not microservices. The goal is modular monolith discipline where each part feels like an internal library.

Each module should be understandable through:

- its public exports;
- its module doc;
- its tests;
- its adapters/ports;
- its changelog.

You should not need to understand the whole codebase to safely change one module.

## Initial repo shape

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

docs/
  modules/
  decisions/
  runbooks/
```

`docs/modules` in the repo should mirror `packages/domain/src`.

## Application ownership

| Area | Owns | Must not own |
|---|---|---|
| `apps/web` | Next.js UI, admin UI, `/api/v1`, server actions, server orchestration | domain rules hidden inside components, service-role leakage to client |
| `apps/mobile` | Expo teacher/student UI, camera/upload UX, push token registration | admin UI, service-role access, separate product semantics |
| `apps/worker` | async jobs, AI grading, retries, DLQ, notification fanout | React/UI code, user-facing request contracts |

## Package ownership

| Package | Owns | Must not own |
|---|---|---|
| `packages/types` | Compile-time-only shared interfaces and function signatures used across early blocks | runtime validation, DB models, provider imports, business logic |
| `packages/contracts` | Zod request/response schemas, error codes, platform fields, shared API types | DB row shapes for mixed-sensitive tables, server-only dependencies |
| `packages/domain` | business rules, state transitions, pure transformations, module services | Supabase clients, service-role keys, HTTP handlers, worker adapters |
| `packages/db` | migrations, SQL functions, RLS tests, generated DB types, fixtures | product UI logic, provider SDK calls |
| `packages/integrations` | server-only provider adapters for AI, payment, push, and storage SDK wrappers | domain rules, React/UI code, client/mobile imports |
| `packages/shared` | boring cross-cutting utilities used by at least two packages | product rules, hidden dependencies |
| `packages/ui` | shared presentation components if web/mobile reuse is real | product authorization or business decisions |

## Domain modules

Start with:

- `identity`
- `classrooms`
- `assignments`
- `submissions`
- `grading`
- `billing`
- `self-practice`
- `notifications`
- `admin`
- `storage`

Each module gets:

```txt
packages/domain/src/<module>/
  index.ts
  types.ts
  schemas.ts
  rules.ts
  transitions.ts
  README.md
  internal/

docs/modules/<module>.md
```

`index.ts` is the only import path other modules should use.

## Library-first module rule

Every domain module behaves like a small library.

It has:

- stable public exports from `index.ts`;
- typed command/query input objects;
- typed result objects;
- module-owned error codes where needed;
- pure rules/transitions where possible;
- ports for external dependencies;
- adapters outside the pure module core;
- tests that describe the public behavior.

Example shape:

```txt
grading/
  index.ts
  commands.ts
  queries.ts
  results.ts
  errors.ts
  ports.ts
  rules.ts
  schemas.ts
  prompts/
  evals/
  internal/
```

Other code should feel like it is calling a library:

```ts
import { gradeAnswer } from "@bujhchi/domain/grading";
```

It should not reach into the module's folders to assemble private pieces manually.

## Dependency rules

Allowed:

```txt
apps/web -> packages/contracts
apps/web -> packages/types
apps/web -> packages/domain
apps/web -> packages/db
apps/mobile -> packages/contracts
apps/mobile -> packages/types
apps/mobile -> packages/shared
apps/worker -> packages/contracts
apps/worker -> packages/types
apps/worker -> packages/domain
apps/worker -> packages/db
apps/worker -> packages/integrations
apps/grading-prototype-mobile -> packages/contracts
apps/grading-prototype-mobile -> packages/domain
apps/grading-prototype-mobile -> packages/shared
apps/grading-prototype-api -> packages/contracts
apps/grading-prototype-api -> packages/domain
apps/grading-prototype-api -> packages/integrations
apps/grading-prototype-api -> packages/shared
packages/domain -> packages/shared
packages/domain -> packages/types
packages/contracts -> packages/shared
packages/contracts -> packages/types
packages/db -> packages/shared
packages/integrations -> packages/contracts
packages/integrations -> packages/shared
packages/ui -> packages/shared
```

Avoid:

```txt
packages/domain -> packages/db
packages/domain -> apps/*
packages/contracts -> packages/domain
packages/contracts -> packages/db
apps/mobile -> packages/db
apps/mobile -> packages/integrations
apps/mobile -> service-role modules
apps/worker -> packages/ui
packages/shared -> packages/domain
packages/integrations -> packages/domain
```

The database is called from server, worker, or db helpers. Domain code should be testable without Supabase.

## Ports and adapters

External systems must enter through ports.

Use ports for:

- AI providers;
- payment providers;
- Storage;
- push notification providers;
- email/SMS providers if added later;
- clocks/random IDs when deterministic tests need them.

The pure module defines the port:

```ts
export interface GradingProviderPort {
  grade(input: ProviderGradeInput): Promise<ProviderGradeOutput>;
}
```

The app/worker/prototype owns the adapter:

```txt
apps/worker/src/adapters/vertex-gemini-grading-provider.ts
apps/grading-prototype-api/src/adapters/vertex-gemini-grading-provider.ts
```

This keeps provider replacement local. Changing OpenAI/Gemini/another provider should not rewrite assignment, billing, storage, or UI modules.

## Orchestration rule

Apps orchestrate. Modules decide.

Allowed:

- route handler validates transport shape;
- route handler calls a module public function;
- module returns a typed decision/result;
- route handler calls DB/RPC or worker adapter as needed.

Avoid:

- business rules hidden in route handlers;
- React components deciding state transitions;
- worker processors duplicating grading/payment rules;
- DB helpers importing UI or provider SDKs.

## Module interface rule

Every module exposes a narrow public interface:

```ts
// packages/domain/src/assignments/index.ts
export type { AssignmentState } from "./types";
export { canPublishAssignment } from "./rules";
export { transitionAssignmentDelivery } from "./transitions";
```

Other modules must not import:

```ts
packages/domain/src/assignments/internal/*
```

Use package subpath exports or lint boundaries to enforce this:

```txt
@bujhchi/domain/assignments
@bujhchi/domain/grading
@bujhchi/domain/billing
```

Do not allow imports like:

```txt
@bujhchi/domain/src/grading/internal/...
```

## Dependency enforcement

Add automated checks early:

- no circular imports between domain modules;
- no `internal/` imports outside the owning module;
- no service-role imports in client/mobile code;
- no provider SDK imports inside pure domain modules;
- no `packages/db` import from `packages/domain`;
- no Node-only dependency inside `packages/contracts`.

The check can start as a simple lint/import-boundary rule and become stricter over time.

## Change isolation rule

When changing one module:

1. Read `docs/modules/<module>.md`.
2. Read the module `README.md`.
3. Check exported public functions in `index.ts`.
4. Change internals first.
5. Change public interface only if necessary.
6. Update tests.
7. Update module docs.
8. If another module needs to change, document why in both module docs.

## API lane ownership

Every workflow must name its API lane before implementation:

- Lane A: direct Supabase safe read.
- Lane B: sanitized RPC/view.
- Lane C: typed `/api/v1` route handler.
- Lane D: low-risk web-only server action.
- Lane E: DB RPC/trigger for ACID state.
- Lane F: service-role internal path.

If a workflow spans lanes, the module doc must say which lane owns which part.

## Documentation as interface

For each module, docs are part of the interface.

Code reviews should reject changes when:

- exported behavior changes but module docs do not;
- a route/RPC is added without lane assignment;
- a table policy changes without RLS test notes;
- payment, credit, storage, grading, prompt, or admin behavior changes without audit/test notes.

## Extraction rule

Do not extract a service because a module feels big.

Extract only when:

- different runtime needs are proven;
- independent deployment is necessary;
- a separate team owns it;
- scaling data proves the monolith boundary is hurting;
- security risk is lower after extraction.
