# Architecture

Bujhchi is a **modular monolith**: one shared domain and database, with three
deploy targets (web, mobile, worker) and a set of pure packages that hold the
business rules. Pure scoring, validation, and state-transition rules live in
testable, dependency-light packages. Application services and transactional SQL
RPCs orchestrate the wider workflows.

## Layers

```
        ┌─────────────┐     ┌──────────────┐
        │  apps/web    │     │ apps/mobile   │      transport / UI
        │  (Next.js)   │     │   (Expo)      │
        └──────┬───────┘     └──────┬────────┘
               │  /api/v1           │
               ▼                    ▼
        ┌──────────────────────────────────┐
        │  packages/domain + contracts       │   pure business rules
        │  (state transitions, validation)   │   (no I/O, no SDKs)
        └──────┬─────────────────────┬───────┘
               │                     │
        ┌──────▼───────┐      ┌──────▼─────────────┐
        │ packages/db   │      │ packages/integrations │  server-only adapters
        │ (Supabase,    │      │ (AI, OCR, payments,   │
        │  RLS, RPCs)   │      │  push, storage)       │
        └──────┬────────┘      └──────┬────────────────┘
               │                      │
               ▼                      ▼
        ┌──────────────────────────────────┐
        │  Supabase (Postgres + RLS +        │
        │  Storage + pgmq queues)            │
        └──────────────────────────────────┘
               ▲
               │ consumes queues
        ┌──────┴───────┐
        │ apps/worker   │   grading, OCR, retries, notifications
        └──────────────┘
```

Provider SDKs and service-role Supabase clients never cross into
`packages/domain`. Route handlers use shared contracts where applicable, call
pure packages for reusable decisions, and coordinate persistence through
server-side services and SQL RPCs.

## The grading flow

1. A student captures answer-sheet images and submits. The images land in a
   **private storage bucket**; a submission row is created via an RPC.
2. The submission is enqueued on a `pgmq` queue. Enqueue is **ledger-gated** —
   grading costs credits, so a job with no credits is rejected rather than run.
3. `apps/worker` consumes the queue: it OCRs the pages, then asks the LLM to grade
   each answer against the mark scheme for that question.
4. **Cost-aware escalation** — a cheap model grades first; high-stakes cases
   (e.g. a zero on a high-mark question) are re-graded by a stronger model before
   being trusted.
5. Results are written back and a push notification fires. The teacher reviews,
   can **override any mark**, and publishes. The published grade is the teacher's,
   not the model's.

The whole pipeline runs offline in tests: `packages/grading` provides hermetic
fakes for every provider, so grading logic is exercised in CI without any
provider keys or network calls.

## Data isolation

Authorization is layered. User-scoped access is enforced with Postgres RLS;
service-role workflows bypass RLS by design and therefore perform explicit
server-side ownership, role, plan, and step-up checks.

- **RLS policies** separate students, teachers, and admins for direct user-scoped
  access. Dedicated test suites exercise anonymous and cross-tenant denials.
- **Mark schemes never reach students.** Per-question mark schemes live in
  **service-only tables with no SELECT grant and no RLS policy** — only the
  worker's `service_role` can read them. Student-facing tables carry only the
  student-safe extracted questions.
- **Self-practice** uses the same split: the student owns their session row, but
  the grading snapshot (which contains the mark scheme) is unreachable by them.
- Server-only secrets and `service_role` clients stay in `apps/` and
  `packages/integrations` — never in mobile or client bundles.

RLS is treated as a tested contract: `packages/db/tests` includes suites that
assert the policies actually deny cross-tenant reads.

## Conventions

- `snake_case` for SQL and JSON, `kebab-case` for URLs, `PascalCase`/`camelCase`
  for TypeScript.
- **Money is integer paisa**; timestamps are **ISO-8601 UTC**.
- DB row types are **generated** from the schema (`pnpm db:types`) so types and
  tables can't drift.
- Migrations are additive and numbered; RLS and schema changes ship with tests.
