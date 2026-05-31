# apps/web

Next.js web app for teacher, student, and admin/support surfaces.

Owns:

- web UI;
- `/api/v1` route handlers;
- admin/support UI;
- server-side request validation and orchestration.

Block 13 implemented:

- `POST /api/v1/auth/teacher/signup`
- `POST /api/v1/auth/student/signup`
- `POST /api/v1/auth/password-reset`

Block 14 implemented:

- `/login` — email/password sign-in (Server Action + `@supabase/ssr` cookies)
- `/signup/teacher`, `/signup/student` — client forms calling Block 13 signup APIs
- `/forgot-password` — calls Block 13 password-reset API
- `/teacher/home` — RLS-backed batch sidebar, assignments/deliveries empty states
- `/student/home` — mobile-app placeholder
- `POST /auth/logout` — clears session (GET returns 405)
- Shared auth helpers: `requireSession`, `safeAppPath`, `resolveAppRole`, `loadTeacherHomeData`
- `apps/web/tests/auth-login.test.ts` (11 tests) + Block 13 signup tests (16)

Block 16 implemented:

- `POST /api/v1/batches` — teacher Bearer auth + idempotency; creates batch with 10-char join code
- `POST /api/v1/batches/:id/regenerate-join-code` — rotate join code; auto-rejects pending enrollments
- `/teacher/home` create-batch form (server action, no idempotency — direct RLS insert)
- `apps/web/src/lib/classrooms/` — batch handlers, join-code generator, bearer session helper
- `apps/web/tests/batches.test.ts` (8 tests); full web suite 35 tests

Run tests with `pnpm --filter apps-web test` after local Supabase is running.

Must not own:

- pure domain rules hidden in components;
- mobile-only product semantics;
- service-role or provider secrets in client code.
