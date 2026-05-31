# apps/mobile

Expo app for teacher and student workflows on Android and iOS.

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
