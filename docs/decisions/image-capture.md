# Image Capture

## Approach

Implemented spike behavior: Android uses Google ML Kit Document Scanner through `react-native-document-scanner-plugin` in an Expo development build. iOS uses the same plugin, which wraps Apple VisionKit (`VNDocumentCameraViewController`). The mobile app includes `expo-dev-client`, and `apps/mobile/app.json` configures the wrapper plugin for native prebuilds on both platforms.

The reusable boundary is `DocumentScannerPort` in `apps/mobile/src/scanner/DocumentScannerPort.ts`. `MlKitDocumentScanner` implements the port on Android; `VisionKitDocumentScanner` implements it on iOS. Both delegate to the shared plugin adapter in `documentScannerPlugin.ts`. The spike screen calls `scan({ maxPages: 3 })`, previews every returned page, and displays URI, dimensions, and file size.

Future product recommendation: keep the port as the app-facing API so Block 24 can add upload and validation behavior without binding screens directly to a native scanner package.

## Cropping

Implemented spike behavior: the scanner uses the wrapper's ML Kit document scanner flow. On Android, the wrapper builds `GmsDocumentScannerOptions` with `SCANNER_MODE_FULL` and JPEG results, which provides document detection, crop/perspective correction, and ML Kit's user adjustment flow where available.

Future product recommendation: keep relying on ML Kit auto crop and perspective correction, then use manual adjust when ML Kit exposes it to the student before accepting the page.

## Compression

Implemented spike behavior: no compression library and no manual recompression were added. The adapter requests image file paths from the wrapper, and the wrapper's Android implementation requests `RESULT_FORMAT_JPEG`.

Observed output sizes: not observed in this environment because `npx expo run:android` could not launch without a connected Android device or startable emulator. The screen records `sizeBytes` per page via `expo-file-system/legacy` where Android exposes readable file metadata. If Android returns a content URI that cannot be statted locally, the preview still renders and the file size displays as unavailable so the scan itself is not lost.

Future product recommendation: target about 1 MB per page, with a hard cap of 2 MB per page enforced in a later block if measured ML Kit JPEG output is too large.

## Multi-page

Implemented spike behavior: the screen requests up to 3 pages per scan. The adapter defaults to 1 page when `maxPages` is omitted.

Future product recommendation: allow up to 5 pages later if the submission flow needs longer handwritten answers.

## Max size per page

Implemented spike behavior: no max-size rejection is enforced in this spike. The app displays the measured file size for each scanned JPEG page.

Future product recommendation: enforce a hard cap of 2 MB per page after Block 24 confirms typical Pixel 6a output sizes and compression requirements.

## Known failure modes

Implemented spike behavior:

- User cancellation resolves to `null` and the screen keeps the previous preview state.
- Missing native scanner module, Expo Go, or a development build without the module throws a concise inline error.
- Other scanner runtime errors are caught by the screen and shown inline.

Expected native/device failure modes:

- Outdated or missing Google Play Services.
- Camera permission denied.
- Low light, glare, curved or crumpled pages, extreme angle, or busy background.
- No connected Android device or emulator for local native launch.

## Alternatives considered

Raw `expo-camera` capture was not implemented because the ML Kit wrapper was viable, includes an Expo config plugin, and directly requests cropped JPEG pages. A custom local native module was not implemented because the wrapper exposes the required Android ML Kit scanner behavior for this spike.

## Block 24 reuse

Block 24 should keep using `DocumentScannerPort`. It may add optional fields or methods, but should not rename or remove `DocumentScannerPort`, `ScanResult`, `ScannedPage`, or the current `scan(options?: { maxPages?: number })` shape without a spec amendment.

Expected Block 24 additions are upload integration, max-size enforcement, persisted submission state, and any final product error mapping.

### Block 24 — delivered

Block 24 added the student-facing capture screen (`apps/mobile/src/screens/AnswerCaptureScreen.tsx`), reached from the Block 23 question view's "Upload Answer for Q N" button. It keeps `DocumentScannerPort` unchanged and uses `scan({ maxPages: remaining })`.

- **CapturedAnswer carries `uri`, not `Buffer`.** React Native has no in-memory Node `Buffer`; the scanner yields file URIs. Block 25 uploads directly from the URI to Storage (the server never holds bytes), so `CapturedAnswer.pages[]` carries `{ page_index, uri, file_size_bytes, width, height }` (`apps/mobile/src/lib/capture/types.ts`). This is the on-device realization of the build order's `CapturedAnswer` shape.
- **Max-size enforcement added.** `MAX_PAGE_BYTES = 2 MB` per page (`TARGET_PAGE_BYTES = 1 MB` is a UI hint only). Pages over the cap are flagged and block Confirm until retaken. A reported size of `0` is treated as "unavailable" (some Android content URIs cannot be statted) and does not block confirm.
- **Up to `MAX_PAGES = 4` pages.** Review, reorder (up/down), and delete are supported; "retake" = delete then add. Pure page logic lives in `apps/mobile/src/lib/capture/pages.ts` and is unit-tested (`apps/mobile/tests/capture.test.ts`).
- **No upload.** Confirm produces an in-memory `CapturedAnswer` handed to a callback; persisting/uploading is Block 25.

## Physical-device findings

Prebuild completed successfully on this machine:

```txt
cd apps/mobile
npx expo prebuild --platform android
```

Native launch was blocked:

```txt
cd apps/mobile
npx expo run:android
```

Result: `CommandError: No Android connected device found, and no emulators could be started automatically.`

Local APK builds completed after configuring a local JDK 17 and Android SDK path:

```txt
cd apps/mobile/android
./gradlew assembleDebug
NODE_ENV=production ./gradlew assembleRelease -x lintVitalRelease
```

The release build skipped `lintVitalRelease` because generated Expo/React Native Android code triggered a lint `Instantiatable` false positive for `MainActivity`; the APK packaging task completed successfully after skipping that generated-code lint check.

Pixel 6a validation was not completed in this environment. The remaining physical checks are: launch the development build on Pixel 6a, tap `Scan Answer`, scan one handwritten page, confirm the crop is flat and readable, scan 2-3 pages, confirm every preview renders with URI/dimensions/file size, cancel a scan, and confirm there is no crash.
