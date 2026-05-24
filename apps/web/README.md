# apps/web

Next.js web app for teacher, student, and admin/support surfaces.

Owns:

- web UI;
- `/api/v1` route handlers;
- admin/support UI;
- server-side request validation and orchestration.

Must not own:

- pure domain rules hidden in components;
- mobile-only product semantics;
- service-role or provider secrets in client code.
