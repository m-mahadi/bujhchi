# Block 15 — Login + session (Expo) — Mini-Spec

owner: Monir
mode: 🟢 Lean (Opus-planned per Blocks 14–18 handoff override)
depends_on: Block 13 (auth APIs), Block 14 (web login patterns to mirror)
last_planned: 2026-06-01
status: complete
last_verified: 2026-06-01 @ block-15

> Planning artifact for Cursor Composer 2.5. Do not implement from this file until OpenCode Kimi has reviewed the plan (see `docs/workflows/cursor-handoff-blocks-14-18.md`).

---

## 1. Mini-spec

**What:** A first-run Expo login experience for the Bujhchi mobile app. The app is **student-primary**: students sign in with Supabase email/password, land on a minimal signed-in home placeholder, and stay signed in across cold starts. Teachers who sign in are told, clearly and without being treated as an error, that the teacher workflow lives on the web. The session (never the password) is persisted in `expo-secure-store`, restored on cold start, and cleared on logout. The block also exports a stable `getAccessToken()` accessor so later mobile blocks can attach a `Bearer` token to API calls.

**Input:**
- Email + password entered on the login screen.
- On cold start: any previously persisted Supabase session in SecureStore.

**Output:**
- An authenticated Supabase session held by `@supabase/supabase-js`, persisted via a SecureStore storage adapter, with `auth.uid()` resolvable and `access_token` retrievable through `getAccessToken()` for future `Authorization: Bearer <token>` headers.
- A signed-in **home placeholder** screen (student-primary). It is explicitly **not** the dashboard, **not** the scanner UI.
- A logout action that clears the persisted session from SecureStore and returns to the login screen.

**Done when (acceptance):**
1. Logging in on a physical device as a **seeded student** lands on the signed-in home placeholder.
2. Killing and reopening the app keeps the student signed in (session restored from SecureStore, no re-login).
3. Logout clears the session; reopening the app after logout shows the login screen.
4. A **teacher** who signs in sees a clear "use the web app" message rather than a student home and rather than a crash or generic error.
5. Wrong credentials, unconfirmed email, and network failure each show a safe, specific user-facing message (no stack traces, no token leakage).
6. The password is never written to SecureStore, AsyncStorage, logs, or any persisted store.
7. The existing `DocumentScannerPort` / scanner module is unchanged and still builds; the scanner spike screen remains reachable only in dev builds (`__DEV__`), behind auth.
8. Local validation commands pass; device checks are run or explicitly marked pending.

---

## 2. Allowed paths

Composer may create/edit **only** these. Everything else (especially `apps/mobile/src/scanner/**`) is out of scope.

```
apps/mobile/package.json                              # add deps (see §4)
apps/mobile/app.json                                  # register expo-secure-store plugin if required; no scanner plugin changes
apps/mobile/index.ts                                  # add URL polyfill import (top of entry, before App)
apps/mobile/App.tsx                                   # replace scanner-spike root with auth gate (see §6)
apps/mobile/.env.example                              # document EXPO_PUBLIC_* vars (see §7)

apps/mobile/src/lib/supabase/secure-store-adapter.ts  # SecureStore storage adapter (see §5)
apps/mobile/src/lib/supabase/client.ts                # configured Supabase client (single instance)
apps/mobile/src/lib/supabase/env.ts                   # EXPO_PUBLIC_* readers (mirror apps/web/src/lib/supabase/env.ts)

apps/mobile/src/lib/auth/session.ts                   # signIn / signOut / restore / getAccessToken
apps/mobile/src/lib/auth/role.ts                      # resolveAppRole (mirror apps/web/src/lib/auth/role.ts)
apps/mobile/src/lib/auth/errors.ts                    # safe user-facing message mapping (see §11)
apps/mobile/src/lib/auth/AuthProvider.tsx             # auth state machine + context

apps/mobile/src/screens/LoginScreen.tsx               # email/password form
apps/mobile/src/screens/HomeScreen.tsx                # signed-in student placeholder + logout
apps/mobile/src/screens/TeacherWrongSurfaceScreen.tsx # "use the web app" message + logout
apps/mobile/src/screens/ScannerDevScreen.tsx          # existing App.tsx scanner UI moved here verbatim, dev-only

apps/mobile/README.md                                 # document auth/session surface (post-acceptance)
```

Docs updated after acceptance are listed in §10 (those edits are expected and allowed).

---

## 3. Non-goals

Do **not** build, touch, or pre-stage any of the following in this block:

- Scanner behavior changes. `DocumentScannerPort`, `createDocumentScanner`, `MlKitDocumentScanner`, `UnavailableDocumentScanner` stay byte-for-byte unchanged. The scanner UI from `App.tsx` is **moved**, not rewritten.
- Assignment/delivery list, question view, answer image capture, answer upload, self-practice — Blocks 23–25, 42–43.
- Push token registration — Block 38.
- A signup screen or in-app password reset UI. Signup and reset are **web/API-owned** (Blocks 13/14); the mobile login screen may show a static "Sign up or reset your password on the web" line but must not implement those flows.
- A navigation library (`react-navigation`, `expo-router`). Routing is a 3-state machine (see §6); adding a router is scope creep for a Lean block.
- Deep-link handling for the Supabase reset/confirm email (web owns `detectSessionInUrl`).
- Any teacher dashboard, batch, or results UI.
- iOS-specific work. Android (Pixel 6a dev build) is the only validated target, per `.cursor/rules/mobile-scanner.mdc`.
- Service-role keys or any privileged access in the app (README forbids it). Only the anon key + user session.

---

## 4. Dependencies to add

Add to `apps/mobile/package.json` (Expo SDK 56 / React Native 0.85 / React 19). Use `expo install` so versions are SDK-aligned where Expo manages them.

| Package | Why | Version guidance |
|---|---|---|
| `@supabase/supabase-js` | Email/password auth + session management | Pin to the **same major/minor as `apps/web`** for one client contract across surfaces |
| `expo-secure-store` | Encrypted session persistence (Android Keystore) | `expo install expo-secure-store` (SDK 56-aligned) |
| `react-native-url-polyfill` | `supabase-js` needs `URL`/`URLSearchParams`, missing on Hermes | latest compatible; import `/auto` in `index.ts` |
| `@bujhchi/db` *(optional, types only)* | Type the client as `SupabaseClient<Database>` to mirror web role resolution | `workspace:*`; **types only** — no runtime/service-role import |

Notes:
- **Do not** add `@react-native-async-storage/async-storage`. The Supabase `storage` option is overridden by the SecureStore adapter, so AsyncStorage is unnecessary.
- If `supabase-js` auth throws a `crypto.getRandomValues` error on-device (PKCE), add `react-native-get-random-values` and import it in `index.ts` **before** the URL polyfill. List it as a contingency, not a default add, to keep the dependency surface minimal.
- Keep the default auth `flowType`; do not enable `detectSessionInUrl` (set it `false`).

---

## 5. SecureStore adapter design

Supabase persists the session by calling a `storage` object with async `getItem`/`setItem`/`removeItem`. We back it with `expo-secure-store`.

**Shape:**
```ts
// apps/mobile/src/lib/supabase/secure-store-adapter.ts
export const secureStoreAdapter = {
  getItem(key: string): Promise<string | null>,
  setItem(key: string, value: string): Promise<void>,
  removeItem(key: string): Promise<void>,
};
```

**Design points:**
- Map directly onto `SecureStore.getItemAsync` / `setItemAsync` / `deleteItemAsync`. Use the default keychain service (no extra `keychainService` unless device testing requires it).
- **2048-byte limit handling (the load-bearing detail):** `expo-secure-store` warns and can truncate values larger than ~2048 bytes. A full Supabase session JSON (access token + refresh token + user) commonly exceeds this. The adapter must **chunk**: on `setItem`, split the value into ≤2048-byte chunks stored under `${key}.0`, `${key}.1`, … plus a small manifest at `${key}` recording the chunk count; on `getItem`, read the manifest and reassemble; on `removeItem`, delete the manifest and every chunk. A single-key implementation that ignores the limit is a rejectable bug because it silently breaks session restore on real tokens.
- **Never store the password.** The adapter only ever receives what Supabase Auth hands it (the session), never raw credentials. The login screen passes the password straight to `supabase.auth.signInWithPassword` and holds it only in component state until submit.
- Keep the storage key namespace stable (Supabase's default `sb-<ref>-auth-token`) so an app update doesn't orphan a live session.

**Client config (`client.ts`):** single exported `supabase` instance with
```
auth: {
  storage: secureStoreAdapter,
  persistSession: true,
  autoRefreshToken: true,
  detectSessionInUrl: false,
}
```
Also wire `AppState` so token auto-refresh follows foreground/background, per Supabase's React Native guidance:
- `AppState` `active` → `supabase.auth.startAutoRefresh()`
- background/inactive → `supabase.auth.stopAutoRefresh()`

**Session accessor (`session.ts`):**
```ts
export async function getAccessToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}
```
`getAccessToken()` is the **stable export** later API blocks (23–25) depend on for the `Authorization: Bearer` header. Register it in the consumer registry (§10). It must return `null` (not throw) when there is no session, and rely on `autoRefreshToken` so a near-expiry token is refreshed before return where possible.

---

## 6. App entry / navigation approach

**Keep it a state machine, not a router.**

`index.ts` (entry, `main` in package.json):
1. `import "react-native-url-polyfill/auto";` as the **first** import (before `App`).
2. (Contingency) `import "react-native-get-random-values";` above it only if PKCE crypto errors appear on-device.

`AuthProvider.tsx` owns a three-state machine:

| State | Meaning | Screen |
|---|---|---|
| `restoring` | Cold start; reading SecureStore session | Splash / `ActivityIndicator` |
| `signed-out` | No session, or session expired/invalid, or after logout | `LoginScreen` |
| `signed-in` | Valid session present; role resolved | `HomeScreen` (student) or `TeacherWrongSurfaceScreen` (teacher/admin) |

- On mount: `supabase.auth.getSession()`. If a session exists, resolve role via `resolveAppRole` (mirror `apps/web/src/lib/auth/role.ts` — query `auth_user_roles` for the user's role). If `getSession` returns none, or the refresh fails (expired/revoked), go to `signed-out` cleanly — no crash, no error banner on a normal cold start.
- Subscribe to `supabase.auth.onAuthStateChange` to keep the machine in sync across refresh/expiry/sign-out events.
- **Role routing (student-primary):** `student` → `HomeScreen`. `teacher` / `admin` → `TeacherWrongSurfaceScreen` (clear "Bujhchi for teachers runs on the web — open it at <web URL>" message + a Logout button so they can switch accounts). Do **not** force-sign-out teachers automatically; show the message and let them log out.

**Scanner preservation / gating:**
- Move the existing `App.tsx` scanner spike UI **verbatim** into `src/screens/ScannerDevScreen.tsx` (it keeps importing `createDocumentScanner` and `DocumentScannerPort` exactly as today — no port edits, satisfying `mobile-scanner.mdc`).
- The new `App.tsx` renders `<AuthProvider>`.
- On the signed-in `HomeScreen`, expose a **dev-only** ("Open scanner (dev)") button rendered only when `__DEV__` is true, which mounts `ScannerDevScreen`. In production builds the scanner is not reachable, and it is never reachable while signed out. This satisfies "keep scanner code, gate behind auth or move to dev-only."

---

## 7. Env vars

Expo exposes only `EXPO_PUBLIC_`-prefixed vars to the JS bundle. Mirror the web env pattern (`apps/web/src/lib/supabase/env.ts`) in `apps/mobile/src/lib/supabase/env.ts`:

| Var | Purpose | Local default |
|---|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | Supabase API URL | local Supabase API URL from `pnpm exec supabase status` (e.g. `http://<LAN-IP>:54321`) |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Anon key (client-safe) | local anon key from `supabase status` |

- `env.ts` exports `getSupabaseUrl()` / `requireSupabaseAnonKey(context)`-style readers; throw a clear error if the anon key is missing at client construction.
- **Device caveat:** a physical device cannot reach `127.0.0.1`. For on-device testing, `EXPO_PUBLIC_SUPABASE_URL` must point at the dev machine's **LAN IP** (same Wi-Fi). Document this in `.env.example` and the device checklist.
- Add `.env.example` (committed) listing both vars with placeholder values. Do **not** commit a real `.env`. Never put the service-role key anywhere in `apps/mobile`.

---

## 8. Local validation commands (PowerShell, from `D:\bujhchi`)

These run without a device. They prove the code typechecks and the repo docs stay consistent; they do **not** prove auth works (that needs §9).

```powershell
pnpm --filter apps-mobile typecheck
pnpm typecheck
pnpm check:docs
git diff --check
```

Optional sanity (does not block): `pnpm --filter apps-mobile start` boots Metro for the dev client without bundling errors (Ctrl+C to exit). Note `apps/mobile` has no test runner; `pnpm --filter apps-mobile test` is an echo placeholder and is expected to no-op.

---

## 9. Physical-device validation checklist (separate — required before product acceptance)

Per `.cursor/rules/mobile-scanner.mdc`, Block 15 is device-required. Use an **`expo-dev-client` dev build, not Expo Go** (`expo-secure-store` is native). Target: Pixel 6a (Android), same Wi-Fi as the dev machine, `EXPO_PUBLIC_SUPABASE_URL` set to the LAN IP, local Supabase running with seed data (`pnpm db:seed`).

Build/run:
```powershell
pnpm --filter apps-mobile prebuild:android   # if native config (plugins/deps) changed
pnpm --filter apps-mobile android            # install dev build on device
pnpm --filter apps-mobile start              # Metro for the dev client
```

Checks (report each pass/fail/pending separately from the local checks):
1. **Login (student):** sign in as a seeded student → lands on the signed-in home placeholder.
2. **Session persists:** fully kill the app and reopen → still signed in, no re-login, no flash of the login screen beyond the brief `restoring` splash.
3. **Logout clears session:** tap Logout → returns to login; kill and reopen → login screen (SecureStore session gone).
4. **Teacher wrong-surface:** sign in as a seeded teacher → sees the "use the web app" message, not a student home, not a crash.
5. **Bad credentials:** wrong password → specific safe error; no token/stack leakage.
6. **Expired/invalid session restore:** with an expired or manually-cleared session, cold start lands on login without error noise.
7. **Bearer readiness:** confirm `getAccessToken()` returns a non-null JWT while signed in (log in dev only, never ship the log).
8. **Scanner intact:** the dev-only scanner button still opens the ML Kit scanner and the spike still works (regression guard on the moved screen).

---

## 10. Docs to update after acceptance

Per the Blocks 14–18 handoff "after acceptance" list:

- `docs/ai/block-status.md` — flip Block 15 to 🏁 with key output (Expo login, SecureStore session, `getAccessToken`); update "Current position" to Block 16.
- `AGENTS.md` — update the current-state bullet to record Block 15 complete (mobile login + SecureStore session) and set Next = Block 16.
- `docs/ai/compass/identity.md` — extend `public_surface` with the mobile session surface (Expo login screen, SecureStore-backed session, `getAccessToken()`); bump `last_verified` and lifecycle note.
- `docs/ai/consumer-registry.yaml` — register the new public surfaces: `apps/mobile` as a **consumer** of `POST /api/v1/auth/*` and `auth_user_roles` reads, and the exported `mobile:getAccessToken()` accessor that Blocks 23–25 will depend on.
- `apps/mobile/README.md` — document the auth/session module, env vars, and dev-only scanner gating.
- Run `pnpm check:docs` and ensure green.

Do **not** commit unless Monir explicitly asks.

---

## 11. Error messages (safe, user-facing)

Centralize in `apps/mobile/src/lib/auth/errors.ts`, mirroring `apps/web/src/lib/auth/role.ts`'s `loginErrorMessage`. Never surface raw Supabase error strings, codes, or tokens to the UI or logs.

| Condition | Supabase signal | User-facing message |
|---|---|---|
| Wrong email/password | `invalid_credentials` / `invalid_grant` | "Email or password is incorrect." |
| Unconfirmed email | `email_not_confirmed` | "Confirm your email before signing in. Check your inbox for the verification link." |
| Network/timeout | fetch/`AuthRetryableFetchError` | "Can't reach Bujhchi right now. Check your connection and try again." |
| Empty email/password | client-side validation | "Enter your email and password." |
| Teacher signs in (not an error, a redirect) | role = `teacher`/`admin` | "Bujhchi for teachers runs on the web. Open it on a computer to manage your batches." |
| Role row missing / unexpected role | `resolveAppRole` returns null | "We couldn't load your account. Please contact support." (then sign out) |
| Any other auth failure | fallback | "Sign-in failed. Please try again." |

Rules:
- No account enumeration: do not reveal whether an email exists. Wrong-password and unknown-email both yield "Email or password is incorrect."
- No raw error text, codes, or tokens in `console.log` shipped to production. Dev-only logging is acceptable behind `__DEV__`.

---

## Mirror / consistency notes for the implementer

- `resolveAppRole` should be a near-copy of `apps/web/src/lib/auth/role.ts`: read the current user via `supabase.auth.getUser()`, then `auth_user_roles.role` via `.eq("auth_user_id", user.id).maybeSingle()`, returning `null` on error/missing/unknown role. Keep `AppRole = "teacher" | "student" | "admin"`.
- Error copy should match web wording where the condition is the same (`invalid_credentials`, `email_not_confirmed`) so the two surfaces feel like one product.
- The mobile login screen tone should follow the student-facing mobile reference (`ui/screens-m-student.jsx`): plain, encouraging, no jargon. Reference only — do not import from `ui/`.
