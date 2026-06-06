# apps/mobile

Expo app for teacher and student workflows on Android and iOS.

## Design system + navigation (ui/ realization)

The student app is built from the dark mobile mockups in `ui/` the same way the
web app was (read the mockup, translate layout + tokens into real components):

- **Tokens:** `src/theme/tokens.ts` (sRGB conversions of `ui/tokens-mobile.css .mob.dark`, plus platform fonts + tone maps).
- **UI kit:** `src/components/ui.tsx` — RN translation of `ui/shared-mobile.jsx` primitives (Screen, NavBar, Chip, Card, Button, ListRow, GroupHeader, SectionHeader, Initials, MarkBadge, Ring, ProgressBar, Banner, Sheet). View-based charts (no `react-native-svg`).
- **Navigation:** `src/navigation/` — a dependency-free tab + per-tab-stack navigator (`Navigator.tsx`). No `react-navigation`/native modules. Tabs: Home · Practice · Library · Profile.

### Screens

| Screen | Tab | Data source |
|---|---|---|
| Home | Home | **real** `/student/deliveries` (active + feedback-ready) |
| Assignment detail | Home | **real** `/student/deliveries/:id` (now returns `submission_id` + per-question `submission_answer_id`) |
| Take (answer capture) | Home/Practice | **real** ML Kit / VisionKit scanner |
| Submit / reopen a delivery | Home | **real** per-question upload (`/uploads/initiate`+`/finalize`) → `/submissions/:id/submit` (+ reopen) |
| Feedback + per-question | Home | **real** released marks + `student_feedback` once results are ready (sample fallback before release) |
| Practice | Practice | static + links |
| Paywall | Practice | preview pricing (checkout is SSLCOMMERZ on web) |
| Paper setup | Practice | **real** create-session + PDF material upload (`expo-document-picker`) + start-setup |
| Self-practice session | Practice | **real** status polling + answer upload when setup-complete; sample fallback if setup stalls |
| Self-practice result | Practice | **real** `/self-practice/.../results` + share; sample fallback |
| Library | Library | preview — no `GET /self-practice/sessions` yet |
| Profile / Notifications | Profile | profile real (email); batches/notifications preview |

Preview data lives in `src/lib/preview/fixtures.ts` and every preview surface is
badged **"Sample"** in-app. Real-API screens never read from it.

### Teacher-assigned round trip (now wired)

The full loop works end-to-end against the backend: teacher delivers on web →
student sees it on Home → opens it → photographs each answer (uploaded straight
to Supabase Storage against the per-question `submission_answer_id`) → **Hand in**
(`/submissions/:id/submit`) → grading worker runs → both sides see results
(teacher at `/teacher/deliveries/:id/results`, student on the Feedback screen).
The student read is sanitized server-side: only `awarded_marks` + `student_feedback`
+ `tags` are returned, gated on `results_released`; `teacher_feedback` and the
mark scheme are never sent to the device.

### Connecting the APK to your own deployment

The build bakes in `apps/mobile/.env`. For your brother to use it on a real phone
against your live stack, set these to your **hosted** services (not local), then
rebuild:

- `EXPO_PUBLIC_SUPABASE_URL` — your hosted Supabase project URL (https)
- `EXPO_PUBLIC_SUPABASE_ANON_KEY` — that project's anon key
- `EXPO_PUBLIC_API_URL` — your deployed web app URL (e.g. the Vercel URL)

The Vercel app, the worker, and the APK must all point at the **same** Supabase
project, and the grading worker must be running (it's what calls the AI provider).
Rebuild with `pnpm --filter apps-mobile exec expo run:android` or the gradle
`assembleRelease` used here.

## Block 03 — Document scanner (Android + iOS)

- **Port:** `DocumentScannerPort` in `src/scanner/DocumentScannerPort.ts`
- **Android:** `MlKitDocumentScanner` — Google ML Kit via `react-native-document-scanner-plugin`
- **iOS:** `VisionKitDocumentScanner` — Apple VisionKit (`VNDocumentCameraViewController`) via the same plugin
- **Factory:** `createDocumentScanner()` picks the platform implementation

```powershell
pnpm --filter apps-mobile prebuild:android   # or prebuild:ios
pnpm --filter apps-mobile android            # or ios
```

Requires an Expo **dev client** build (not Expo Go).

## Block 15 — Auth + session

- **Login:** `src/screens/LoginScreen.tsx` — email/password via Supabase Auth (password never persisted).
- **Session:** `@supabase/supabase-js` with a chunked `expo-secure-store` adapter (`src/lib/supabase/secure-store-adapter.ts`).
- **State machine:** `AuthProvider` (`restoring` → `signed-out` → `signed-in`).
- **Student home:** minimal placeholder after sign-in.
- **Teacher/admin:** `TeacherWrongSurfaceScreen` — directs teachers to the web app.
- **Bearer token:** `getAccessToken()` in `src/lib/auth/session.ts` for later API blocks.
- **Scanner spike:** moved to `ScannerDevScreen`, reachable only in `__DEV__` after sign-in.

## Env vars

Copy `.env.example` to `.env` (not committed):

- `EXPO_PUBLIC_SUPABASE_URL` — use your machine's **LAN IP** on device (not `127.0.0.1`).
- `EXPO_PUBLIC_SUPABASE_ANON_KEY` — from `pnpm exec supabase status`.

## Run locally

```powershell
pnpm --filter apps-mobile typecheck
pnpm --filter apps-mobile start          # Metro (dev client)
pnpm --filter apps-mobile android        # install dev build when native deps change
pnpm --filter apps-mobile ios            # iOS dev build (VisionKit scanner + auth)
```

Device validation is required before product acceptance (see `docs/workflows/block-15-login-session-expo-mini-spec.md` §9).

Owns:

- mobile teacher/student UI;
- auth/session handling;
- camera, document capture, upload UX;
- push-token registration;
- shared API contract consumption.

Must not own:

- admin/support UI;
- service-role access;
- separate product semantics from web.
