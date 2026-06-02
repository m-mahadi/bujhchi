# Block 23 - Student Dashboard + Question View (Mobile) - Mini-Spec

owner: Monir
mode: Lean escalated to Standard because the committed implementation added sanitized student read APIs
depends_on: Block 15 (mobile session), Block 22 (published deliveries and submission slots)
last_planned: 2026-06-02
status: committed

> Block 23 lets a signed-in student see their delivered assignments and open a student-safe question list on mobile. It does not upload answers, submit work, grade answers, expose mark schemes, or open raw table RLS.

## Scope

Build the first student assignment loop:

- `GET /api/v1/student/deliveries`
- `GET /api/v1/student/deliveries/:id`
- Expo `StudentDashboardScreen`
- Expo `QuestionViewScreen`
- mobile API client helpers for authenticated Bearer requests

The delivery read APIs use service-role reads after verifying the caller owns a `submissions` row for the delivery. This is deliberate: students still must not read raw `assignments`, `assignment_deliveries`, `assignment_questions`, or `delivery_grading_snapshot` tables directly.

## Public Surfaces

### `GET /api/v1/student/deliveries`

Student Bearer auth only.

Returns:

```ts
interface StudentDeliveryListItem {
  delivery_id: string;
  assignment_title: string;
  batch_name: string;
  deadline: string;
  submission_status: string;
  question_count: number;
  total_max_marks: number;
}
```

Sorted by soonest deadline first. It is scoped by the student's own submission rows, not by enrollment fallback.

### `GET /api/v1/student/deliveries/:id`

Student Bearer auth only. Returns 404 `DELIVERY_NOT_FOUND` unless the caller owns a submission for the delivery.

Returns student-safe questions from `assignment_deliveries.questions_snapshot`:

```ts
interface StudentDeliveryQuestion {
  display_order: number;
  question_number: string;
  question_text: string;
  max_marks: number;
}
```

## Non-Goals

- No answer capture implementation beyond showing "Upload Answer" buttons.
- No answer upload, signed URLs, finalize, submit, reopen, or grading.
- No mark schemes, `rubric_notes`, `delivery_grading_snapshot`, storage paths, or question-context document paths in student responses.
- No new RLS policy opening raw assignment or delivery tables to students.

## Files

- `apps/web/src/app/api/v1/student/deliveries/route.ts`
- `apps/web/src/app/api/v1/student/deliveries/[id]/route.ts`
- `apps/web/src/lib/student/deliveries.ts`
- `apps/web/src/lib/student/student-deliveries-handler.ts`
- `apps/web/tests/student-deliveries.test.ts`
- `packages/contracts/src/student.ts`
- `apps/mobile/src/lib/api/client.ts`
- `apps/mobile/src/lib/api/env.ts`
- `apps/mobile/src/lib/student/deliveries.ts`
- `apps/mobile/src/screens/StudentDashboardScreen.tsx`
- `apps/mobile/src/screens/QuestionViewScreen.tsx`
- `apps/mobile/tests/student-deliveries.test.ts`

## Acceptance Checks

- A student with a submission for a published delivery sees that delivery in the mobile dashboard API.
- A student can open the delivery and see selected questions and marks.
- Another student receives 404 for a delivery they do not own.
- Teacher/unauthenticated callers are rejected.
- Responses contain no mark scheme text or worker-only snapshot data.
- Mobile screens handle loading, empty, error, retry, and detail states.
- Deadline displays in the device's local timezone.

## Validation

Run:

```powershell
pnpm --filter apps-web test
pnpm --filter apps-mobile test
pnpm typecheck
pnpm check:docs
git diff --check
```
