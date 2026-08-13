# Bujhchi mobile

The Expo/React Native client serves students, teachers, and admins from one
role-aware native shell. Students use it for joining batches, scanning answers,
self-practice, and released feedback; teachers use it for daily batch and
assignment operations.

## Local setup

From the repository root:

```bash
cp apps/mobile/.env.example apps/mobile/.env
pnpm install --frozen-lockfile
pnpm dev:mobile
```

Set:

- `EXPO_PUBLIC_SUPABASE_URL` to the local or hosted Supabase URL;
- `EXPO_PUBLIC_SUPABASE_ANON_KEY` to the matching anon key;
- `EXPO_PUBLIC_API_URL` to the matching Next.js API origin.

On a physical device, use the development machine's LAN IP rather than
`127.0.0.1`. The web API, mobile app, and worker must point to the same Supabase
project.

## Native boundaries

- `src/scanner/` owns the document-scanner port and platform adapters.
- `src/lib/api/` owns authenticated calls to `/api/v1`.
- `src/lib/supabase/` owns the public mobile Supabase client and secure session
  storage.
- `src/teacher/`, `src/admin/`, and `src/screens/` own role-specific surfaces.
- `src/theme/tokens.ts` mirrors the realized system in [`../../ui/`](../../ui/README.md).

Push notifications require a real `google-services.json`. Copy
`google-services.example.json`, fill it with your Firebase project config, and
keep the resulting file untracked. Release signing material belongs in
`credentials/` and is ignored except for its README.

## Checks

```bash
pnpm --filter apps-mobile typecheck
pnpm --filter apps-mobile test
```

No production deployment IDs, signing material, APKs, or hosted credentials are
included in this portfolio snapshot.
