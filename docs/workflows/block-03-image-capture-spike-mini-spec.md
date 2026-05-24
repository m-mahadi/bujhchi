# Block 03 - Image Capture Spike (Phone) Mini-spec

## Goal

Decide how students photograph handwritten answers on Android and prove the decision works on a physical Pixel 6a.

Produce:

1. `docs/decisions/image-capture.md` documenting approach, cropping, compression, multi-page handling, max size, and failure modes.
2. A throwaway Expo screen that captures, crops, and previews answer pages using the chosen approach.

## Non-goals

- No grading, OCR, upload, navigation, auth, or server communication.
- No iOS implementation in this block.
- No persistent storage beyond local/cache files needed for preview.
- No production UI polish, theming, or design system work.
- No new workspace packages.
- No unrelated Bujhchi product features.
- No compression library or manual recompression in this spike; record observed output sizes only.

## Allowed Repo Paths

The implementer may create or modify only:

```txt
apps/mobile/
docs/decisions/image-capture.md
package.json
package-lock.json
```

Do not modify `packages/`, `apps/web/`, `apps/worker/`, or unrelated docs.

## Scanner Port

Create a small reusable scanner port under `apps/mobile/src/scanner/DocumentScannerPort.ts`.

```ts
export interface ScannedPage {
  uri: string;
  width: number;
  height: number;
  sizeBytes: number;
}

export interface ScanResult {
  pages: ScannedPage[];
}

export interface DocumentScannerPort {
  scan(options?: { maxPages?: number }): Promise<ScanResult | null>;
}
```

### Error semantics

- User cancellation: `scan()` resolves to `null`.
- Scanner unavailable (no dev build, missing native module): `scan()` throws an `Error` with a human-readable message.
- Other runtime errors (Play Services missing, permission denied): `scan()` throws an `Error`.
- The screen catches all errors and displays them inline; no unhandled promise rejections, no error screens.

### maxPages mapping

`maxPages` maps to the Android `GmsDocumentScannerOptions.Builder.setPageLimit()` value (or the equivalent wrapper option). The adapter is responsible for translating `maxPages` to the native `pageLimit` parameter.

### sizeBytes

Use `expo-file-system` or equivalent to read file size from the scanned page URI. `expo-file-system` is an allowed dependency for this spike.

### Rules

- Keep the port file as plain TypeScript: no React, Expo, Android, or provider imports.
- Export `DocumentScannerPort`, `ScanResult`, and `ScannedPage` by those exact names.
- `MlKitDocumentScanner` must implement this port.
- A fake or unavailable implementation may exist only to keep the app buildable and typecheckable when the Android native scanner is unavailable.
- Block 24 may extend this port with optional fields or methods, but must not rename or remove the current exported names or `scan()` options without a spec amendment.

### Type declarations

Any type declarations for native modules, such as `*.d.ts` shims, must live inside `apps/mobile/`, not in `packages/` or shared locations.

## Technical Direction

Prefer Google ML Kit Document Scanner on Android through a development-build/native-module path.

Use the Android `GmsDocumentScanning` / `GmsDocumentScanner` API from Google Play Services where practical.

### Development build setup

1. Install `expo-dev-client` so the app runs as a development build, not Expo Go.
2. If a maintained React Native wrapper, such as `react-native-document-scanner-plugin` or similar, cleanly exposes ML Kit document scanning with JPEG output and works with Expo development builds, prefer its config plugin.
3. If no wrapper is viable, implement the smallest local Expo config plugin/native module needed for the spike.
4. Do not use a custom native module if a wrapper config plugin works.

### ML Kit scanner behavior

- Request JPEG page output explicitly with `RESULT_FORMAT_JPEG` or the wrapper equivalent. Do not accept PDF-only output.
- Auto document detection and perspective correction.
- Manual crop/adjust where ML Kit exposes it.
- `maxPages` default 1, with the spike screen using 3 pages.
- Cancel returns `null`, not an error.

### App entry point

The spike screen becomes the app entry point by modifying only entry files inside `apps/mobile/`, such as `App.tsx`, `app.json`, or `index.ts`. Do not change root-level or workspace-level entry configuration.

If ML Kit becomes too heavy to wire in this block, add a raw camera comparison only as fallback evidence, but document why ML Kit was blocked and treat that as a Block 24 risk.

## Throwaway Expo Screen

Create one spike screen in `apps/mobile` and make it the app entry point.

Behavior:

1. Show a `Scan Answer` button.
2. On press, call `scanner.scan({ maxPages: 3 })`.
3. On success, display each scanned page as a full-width preview image.
4. Show each page's URI, dimensions, and file size.
5. Provide `Clear` and `Scan Again`.
6. If `scan()` returns `null` (user cancelled), return to the button/previous preview without crashing.
7. If `scan()` throws, display the error message inline on screen. Specifically: if the native scanner is unavailable (no development build, native module not linked), show a concise message saying the development build or native scanner module is required.

No navigation, tabs, upload flow, grading flow, or multi-screen app shell.

## Decision Doc

Create `docs/decisions/image-capture.md` with these sections:

```txt
# Image Capture

## Approach
## Cropping
## Compression
## Multi-page
## Max size per page
## Known failure modes
## Alternatives considered
## Block 24 reuse
## Physical-device findings
```

Initial decision bias:

- Approach: ML Kit Document Scanner on Android.
- Cropping: ML Kit auto crop/perspective correction plus manual adjust if available.
- Compression: This spike does not add a compression library. Record observed ML Kit JPEG output sizes per page in the decision doc. Future product target is about 1 MB per page; hard cap 2 MB per page, to be enforced in a later block if needed.
- Multi-page: up to 3 pages in this spike; design can allow up to 5 later.
- Failure modes: outdated/missing Play Services, low light, glare, curved/crumpled pages, extreme angle, busy background, cancellation, development build or native scanner module not linked.
- Block 24 reuse: keep using `DocumentScannerPort`; may extend with new optional fields/methods but not rename or remove existing exports.

The doc should clearly separate implemented spike behavior from future product recommendations.

## Implementation Tasks

1. Turn `apps/mobile` from the current scaffold into the smallest runnable Expo TypeScript app.
2. Install `expo-dev-client`. Add only the dependencies/config needed for an Android development build and ML Kit document scanning (wrapper config plugin preferred over custom native module).
3. Add `DocumentScannerPort.ts`.
4. Add `MlKitDocumentScanner.ts` or equivalent Android scanner adapter implementing the port. Request `RESULT_FORMAT_JPEG` explicitly. Use `expo-file-system` for `sizeBytes`.
5. Add a fake/unavailable adapter only if needed for typecheck or non-Android fallback.
6. Add the throwaway scan/preview screen and make it the app entry point (entry file changes inside `apps/mobile/` only).
7. Update `docs/decisions/image-capture.md` with the chosen approach, observed JPEG sizes, and any implementation findings.
8. Keep all code and type declarations isolated inside `apps/mobile`.

## Acceptance Criteria

### Code and typecheck (verifiable on any machine)

- `apps/mobile/src/scanner/DocumentScannerPort.ts` exists and exports `DocumentScannerPort`, `ScanResult`, and `ScannedPage`.
- The Android scanner adapter implements `DocumentScannerPort`.
- The app is an Expo TypeScript app under the existing `apps/mobile` workspace.
- The app includes `expo-dev-client` and is configured for an Android development build.
- `docs/decisions/image-capture.md` contains all required sections.
- `npm run typecheck` from repo root passes, or fails only for clearly documented environment/native-build reasons, such as native module type stubs unavailable without prebuild.
- No files outside the allowed repo paths are modified.
- All type declarations for native modules are inside `apps/mobile/`.

### Physical-device validation (best-effort, environment permitting)

These criteria require a working Android development build and a Pixel 6a. If the local machine cannot complete the native build, leave the implementation in the best verifiable state and document the exact blocker in `docs/decisions/image-capture.md`.

- On Pixel 6a, tapping `Scan Answer` launches the document scanner.
- Capturing a handwritten page produces a clean, flat, readable crop in preview.
- Scanning 2-3 answer pages displays all pages with image, dimensions, and file size.
- Cancelling the scanner returns to the previous state without crashing.
- Scanner-unavailable errors display inline, no crash.

## Validation Steps

Run and report:

```txt
npm install
npm run typecheck
```

For physical device validation (best-effort), report exact commands attempted and results:

```txt
cd apps/mobile
npx expo prebuild --platform android
npx expo run:android
```

Then test on Pixel 6a:

1. Open the app.
2. Tap `Scan Answer`.
3. Scan one handwritten answer page.
4. Confirm the crop is flat and readable.
5. Scan 2-3 pages.
6. Confirm all previews render with URI, dimensions, and file size.
7. Cancel a scan.
8. Confirm no crash, returns to previous state.

## Scope Constraints

- Do not add production submission upload.
- Do not add grading/OCR calls.
- Do not create new workspace packages.
- Do not modify shared domain packages.
- Do not add iOS support in this block.
- Do not build Block 24 early.
- Do not use `expo-camera` as the primary approach unless ML Kit is blocked; if used, document it as a fallback comparison.
- Do not add a compression library; record observed sizes only.
- Do not create git commits; leave all changes uncommitted until the user explicitly says to commit.
