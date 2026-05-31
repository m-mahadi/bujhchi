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

Run the API tests with `pnpm --filter apps-web test` after local Supabase is running.

Must not own:

- pure domain rules hidden in components;
- mobile-only product semantics;
- service-role or provider secrets in client code.
