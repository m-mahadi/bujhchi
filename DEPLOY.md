# Deploying Bujhchi Beta

This is the current beta setup:

- Web/admin/teacher app: Vercel, from `apps/web`.
- API routes: same Vercel deployment under `/api/v1/*`.
- Backend: hosted Supabase.
- Android app: release APK built from `apps/mobile/android`.
- Worker: not on Vercel; grading jobs will queue until the worker is hosted.

## Current Cloud Targets

| Item | Value |
|------|-------|
| Supabase project ref | `pzhsxkzjfwriynplalpc` |
| Supabase URL | `https://pzhsxkzjfwriynplalpc.supabase.co` |
| Supabase region | `ap-southeast-1` |
| Vercel project | `bujhchi-web` |
| Production URL | `https://bujhchi-web.vercel.app` |

## Supabase

The app uses local Supabase in dev, but Vercel and the APK need the hosted cloud
project.

Required values from Supabase Project Settings -> API:

| Name | Use |
|------|-----|
| Project URL | public web/mobile and server env |
| anon public key | public web/mobile and server env |
| service_role key | secret server-only env; never ship in mobile/browser |

For beta convenience, disable email confirmation temporarily:

1. Open Supabase dashboard.
2. Go to Authentication -> Providers -> Email.
3. Turn off "Confirm email".

Turn it back on before a real public launch.

## Vercel

Deploy from the repo root. The root `vercel.json` installs the workspace from the
root and builds `apps/web`.

```powershell
pnpm dlx vercel@latest deploy D:\bujhchi --prod --scope m-mahadis-projects --yes
```

Do not deploy from `apps/web` alone. That upload misses workspace packages and
fails during install.

## Vercel Environment Variables

Set these for Production:

| Name | Value |
|------|-------|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://pzhsxkzjfwriynplalpc.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon public key |
| `SUPABASE_URL` | `https://pzhsxkzjfwriynplalpc.supabase.co` |
| `SUPABASE_ANON_KEY` | Supabase anon public key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service_role key, secret |
| `ADMIN_STEP_UP_SECRET` | long random secret |
| `APP_BASE_URL` | `https://bujhchi-web.vercel.app` |
| `AUTH_REDIRECT_BASE_URL` | `https://bujhchi-web.vercel.app` |
| `NEXT_PUBLIC_APP_URL` | `https://bujhchi-web.vercel.app` |
| `AUTH_SIGNUP_ENABLED` | `true` |
| `AUTH_SIGNUP_TEST_FAULTS_ENABLED` | `false` |
| `BUJHCHI_ENV` | `production` |

`SUPABASE_SERVICE_ROLE_KEY` is required for signup, admin routes, batch APIs, and
bootstrap scripts. If it is missing, signup returns `500` before request
validation.

After changing Vercel env vars, redeploy production.

## First Admin

There is no public admin signup. Run this once against the cloud project:

```powershell
$env:SUPABASE_URL="https://pzhsxkzjfwriynplalpc.supabase.co"
$env:SUPABASE_SERVICE_ROLE_KEY="<service_role key>"
pnpm bootstrap:admin -- --email you@example.com --password "a-strong-password" --name "Founder"
```

Then log in at `https://bujhchi-web.vercel.app/login` and open `/admin`.

## Teacher And Student Accounts

For the beta, either:

- use signup pages after disabling email confirmation, or
- create confirmed users with the service role and bind profiles through the
  existing signup/admin RPCs.

Teacher page: `https://bujhchi-web.vercel.app/signup/teacher`.

Student can use the APK after a student account exists.

## Android APK

Build a standalone-ish beta release APK with cloud public values baked in:

```powershell
$env:EXPO_PUBLIC_SUPABASE_URL="https://pzhsxkzjfwriynplalpc.supabase.co"
$env:EXPO_PUBLIC_SUPABASE_ANON_KEY="<anon key>"
$env:EXPO_PUBLIC_API_URL="https://bujhchi-web.vercel.app"
$env:NODE_ENV="production"
cd apps/mobile/android
.\gradlew.bat assembleRelease
```

Output:

```text
apps/mobile/android/app/build/outputs/apk/release/app-release.apk
```

The APK uses the anon key only. Never put the service_role key in the mobile app.

## Worker

`apps/worker` is a long-running queue poller, so it should run on Railway,
Render, Fly, a VM, or another always-on host. Until then, assignment creation,
student work, and uploads can run, but grading/processing jobs will remain
pending.

## Quick Checklist

- [x] Cloud Supabase project created.
- [x] Migrations applied to hosted Supabase.
- [x] Vercel project deployed from repo root.
- [x] URL env vars point to `https://bujhchi-web.vercel.app`.
- [ ] `SUPABASE_SERVICE_ROLE_KEY` set in Vercel Production.
- [ ] Production redeployed after setting `SUPABASE_SERVICE_ROLE_KEY`.
- [ ] Supabase email confirmation disabled for beta, or users created confirmed.
- [ ] First admin bootstrapped.
- [ ] Teacher login verified.
- [ ] Student login verified in APK.
- [x] Beta APK builds with hosted API and cloud Supabase public env.
