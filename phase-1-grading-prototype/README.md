# Bujhchi Phase -1 Grading Prototype

This repository contains only the Phase -1 Expo mobile grading prototype:

- `apps/grading-prototype-mobile`: Expo dev-build app.
- `apps/grading-prototype-api`: local Node/TypeScript OCR and grading proxy.
- `packages/domain/src/paper-processing`: pure OCR normalization, segmentation, and matching library.
- `packages/domain/src/grading`: pure grading contract, prompt metadata, and output validation library.

Provider SDKs and credentials stay out of the Expo app. The first slice ships deterministic fake adapters so the full loop can be tested without spending provider tokens. Real Mistral/Gemini calls are intentionally isolated behind the API provider ports.

## Environment

Copy `.env.example` to `.env` for local API use. Real secrets belong only in local env files.

Expected provider variables:

- `MISTRAL_API_KEY`
- `VERTEX_API_KEY` or Google ADC / `GOOGLE_APPLICATION_CREDENTIALS`
- `VERTEX_PROJECT_ID`
- `VERTEX_LOCATION`
- `GEMINI_GRADING_MODEL=gemini-3.1-flash-lite`

For phone testing, set `EXPO_PUBLIC_GRADING_API_URL` to your computer LAN URL, for example:

```powershell
$env:EXPO_PUBLIC_GRADING_API_URL="http://192.168.1.20:8787"
```

`localhost` inside an installed APK points at the phone, not the computer.

## Run

```powershell
npm install
npm run dev:api
npm run dev:mobile
```

API smoke check with the real corpus path:

```powershell
npm run smoke:api
```

## Android APK

Local debug APK path after a successful build:

```txt
apps/grading-prototype-mobile/android/app/build/outputs/apk/debug/app-debug.apk
```

Build locally when JDK and Android SDK are installed:

```powershell
cd apps/grading-prototype-mobile
npm run prebuild:android
cd android
.\gradlew.bat assembleDebug
```

Cloud APK profile is also configured:

```powershell
cd apps/grading-prototype-mobile
npx eas build -p android --profile preview
```

## Real Provider Login

The root `.env` is set to `PROVIDER_MODE=real` with:

- `VERTEX_PROJECT_ID=bujhchi`
- `VERTEX_LOCATION=us-central1`
- `GEMINI_GRADING_MODEL=gemini-3.1-flash-lite`
- `MISTRAL_PROVIDER=vertex`
- `MISTRAL_OCR_MODEL=mistral-ocr-2505`

Authenticate one of these ways:

```powershell
gcloud auth application-default login
```

or set `VERTEX_ACCESS_TOKEN` from:

```powershell
gcloud auth print-access-token
```

or set `GOOGLE_APPLICATION_CREDENTIALS` to a local service-account JSON file.

Check wiring:

```powershell
Invoke-RestMethod http://127.0.0.1:8787/v1/provider-status
Invoke-RestMethod -Method Post http://127.0.0.1:8787/v1/provider-check/gemini
```

## Current Provider Behavior

- Real mode uses Vertex Gemini `generateContent` for grading and Vertex Mistral `rawPredict` for OCR.
- Fake smoke tests remain deterministic and do not spend provider tokens.
- OCR and paper sessions are cached by file hash so repeated QP/MS uploads do not call OCR again.
