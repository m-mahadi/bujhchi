# Block 24 - Answer Image Capture (Mobile) - Mini-Spec

owner: Monir
mode: Lean
depends_on: Block 03 (document scanner port), Block 23 (question view upload entry point)
last_planned: 2026-06-02
status: committed

> Block 24 adds the mobile capture experience for a student answer. It produces an in-memory `CapturedAnswer` from local file URIs. It does not persist, upload, finalize, submit, or grade answers.

## Scope

Build `AnswerCaptureScreen` and reusable capture helpers:

- Student taps "Upload Answer for Q N" on the Block 23 question view.
- The capture screen uses the existing `DocumentScannerPort`.
- The student can add pages, review previews, reorder pages, delete pages, and confirm.
- Confirm returns a `CapturedAnswer` to the caller.

React Native scanner output is URI-based, not Node `Buffer`-based. The committed `CapturedAnswer` shape is:

```ts
interface CapturedAnswer {
  question_number: string;
  pages: Array<{
    page_index: number;
    uri: string;
    file_size_bytes: number;
    width?: number;
    height?: number;
  }>;
}
```

## Rules

- Keep `DocumentScannerPort` unchanged.
- Maximum pages: `MAX_PAGES = 4`.
- Each page must be at or under the 2 MiB page budget before confirm is enabled.
- Reorder preserves contiguous `page_index` values in the final answer.
- "Retake" is delete plus add again in this block.
- Confirm only when at least one page exists and no page is oversized.

## Non-Goals

- No `POST /api/v1/uploads/initiate` or finalize call from mobile in this block.
- No Storage PUT.
- No persistence of captured answers across app restarts.
- No submit/reopen/deadline behavior.
- No compression pipeline beyond rejecting oversized pages.

## Files

- `apps/mobile/src/screens/AnswerCaptureScreen.tsx`
- `apps/mobile/src/lib/capture/types.ts`
- `apps/mobile/src/lib/capture/pages.ts`
- `apps/mobile/tests/capture.test.ts`
- `apps/mobile/src/screens/QuestionViewScreen.tsx`
- `docs/decisions/image-capture.md`

## Acceptance Checks

- The question view opens capture for the selected question number.
- Capture requests no more than the remaining page capacity from the scanner.
- Page add, delete, reorder, oversize detection, and confirm state are covered by tests.
- Confirm returns a `CapturedAnswer` with ordered page indexes and local URIs.
- The app message after confirm clearly indicates server upload is the next step.

## Validation

Run:

```powershell
pnpm --filter apps-mobile test
pnpm typecheck
git diff --check
```
