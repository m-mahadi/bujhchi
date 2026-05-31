# Block 14 — Login + Session (Web)

owner: Monir
mode: Lean (Opus-planned, Opus-audited refactor)
status: complete
last_verified: 2026-05-31 @ block-14-audit

## Mini-spec

**What:** Next.js web login with Supabase cookie session, role-aware redirect, teacher home hub, student web placeholder, forgot-password via Block 13 API.

**Input:** Email + password on `/login`; email on `/forgot-password`; teacher/student signup forms on `/signup/teacher` and `/signup/student` (call Block 13 APIs).

**Output:**
- HTTP-only Supabase session cookies (via `@supabase/ssr`)
- Teacher → `/teacher/home` with batches sidebar (RLS), assignments/deliveries empty states (user-facing copy only)
- Student → `/student/home` mobile-app placeholder
- Logout → `logoutAction` Server Action (CSRF-protected); legacy `POST /auth/logout` checks Origin
- Post-login `next` redirect allowlisted to `/teacher/*` and `/student/*` via `safeAppPath`

**Done when:** Seeded teacher login on `localhost:3000` shows seeded batches; brand-new teacher sees empty batches without error; bad password shows safe error; forgot-password returns 202 via Block 13 endpoint; no service-role key in client bundle.

## Allowed paths

- `apps/web/**` (pages, components, lib, middleware, styles, tests)
- `docs/workflows/block-14-login-session-web-mini-spec.md`
- `docs/ai/block-status.md`, `docs/ai/compass/identity.md`, `docs/ai/consumer-registry.yaml`, `AGENTS.md`, `apps/web/README.md`
- `pnpm-lock.yaml` (via `pnpm install`)

## Non-goals

- Batch create, assignment create, delivery detail, results, diagnosis screens
- Mobile Expo auth (Block 15)
- New API routes beyond logout helper
- RLS/migration changes
- OAuth (Google/Apple) buttons — visual only disabled or omitted

## Session architecture

`@supabase/ssr` with Next.js middleware (narrow matcher on page routes only) refreshes JWT cookies. Server Components and Server Actions use `createSupabaseServerClient` + shared `lib/supabase/env.ts`. Login uses a Server Action; signup/forgot-password call existing `/api/v1` routes from client forms with `Idempotency-Key` on signup.

Shared helpers: `requireSession`, `safeAppPath`, `loadTeacherHomeData(client, authUserId)` (single role resolution per page — no duplicate `getUser` in loader).

Role resolution: authenticated client reads `auth_user_roles` for `auth.uid()` (RLS allows own row).

## RLS assumptions

- Teachers read own `batches` via Block 10 policy.
- Teachers cannot read raw `assignments` / `assignment_deliveries` (Block 11) — home shows user-facing empty states until sanitized surfaces ship.
- Students read own profile + role; batch list not required on web placeholder.

## Validation

```powershell
pnpm --filter apps-web typecheck
pnpm --filter apps-web test
pnpm typecheck
pnpm check:docs
git diff --check
```

## Opus audit refactor (2026-05-31)

Post-implementation Opus audit drove a focused refactor:

- Security: POST-only logout; `safeAppPath` for post-login redirects; tightened middleware matcher
- Architecture: shared Supabase env module; `requireSession`; pass `authUserId` into `loadTeacherHomeData`; removed unused browser client
- UX: Logo/top-bar components aligned with `ui/` canvas; time-aware greeting; removed block-number/API-path user copy; added `/signup/teacher` and `/signup/student`
- Tests: redirect allowlist, greeting, active-enrollment filter, client bundle safety (27 tests total in apps/web)
