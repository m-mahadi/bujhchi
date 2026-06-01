# Block 21 — Teacher Confirms Questions (Web) — Mini-Spec

owner: Monir  
mode: 🟢 Lean  
depends_on: Block 20 (extractMaterials contract), Block 19 (assignment create + material upload)  
last_planned: 2026-06-01  
status: validated locally (not committed)

> Teachers review Block 20 extraction output on the web, edit questions and mark schemes side-by-side, then lock confirmed rows into `assignment_questions`. This block does **not** re-run extraction, publish deliveries, grade answers, charge credits, or expose mark schemes to students.

---

## 0. Boundary Decisions

### Decision A — Assignment status uses `ready`, not `ready_to_deliver`

`assignments.status` CHECK allows only `draft`, `ready`, `archived` (`003_assignments.sql`). Build order’s `ready_to_deliver` is mapped to **`ready`** on confirm.

### Decision B — Smallest schema extension (migration `019`)

`assignment_questions` today has `rubric_notes` (design: mark-scheme guidance) but no `question_text` or context metadata.

| Persisted field | Storage |
|-----------------|---------|
| `question_text` | new column `assignment_questions.question_text` (TEXT, nullable at DB; API requires non-empty for **selected** rows) |
| `mark_scheme_text` (API) | existing `assignment_questions.rubric_notes` |
| `context_document`, `context_page_numbers`, `context_regions` | new column `assignment_questions.question_context` (JSONB NOT NULL DEFAULT `{}`) — Block 20 `QuestionContextDocument` + page/region arrays, re-derived server-side from `draft_extraction` |
| `is_selected` | existing `is_selected` |
| Unselected rows | Still inserted with `is_selected = false`; excluded from `assignments.total_max_marks` |

No new `mark_scheme_text` column (avoids duplicate semantics with `rubric_notes`). Block 22 grading snapshot reads `rubric_notes` as mark scheme source.

Update `private.enforce_assignment_question_immutable_after_delivery()` to include `question_text` and `question_context`.

### Decision C — Writes only via SECURITY DEFINER RPC

Teachers have no direct INSERT/UPDATE on `assignments` / `assignment_questions` (`011_rls_assignments.sql`). Confirm uses `public.teacher_confirm_assignment_questions(...)` behind the API route with the teacher’s authenticated Supabase client (same pattern as Block 19 RPCs). The review UI server action calls the route handler with a fresh `Idempotency-Key` rather than bypassing the API contract.

### Decision D — Review UI reads `draft_extraction`, not live extraction

Block 21 assumes `assignments.draft_extraction` is already populated (`extraction_status = 'extracted'`) — today via **tests** (service-role seed) or a future extraction worker (out of scope). This block does **not** invoke `extractMaterials()` in the request path.

`GET question-review` loads `draft_extraction` with the **service role** after verifying assignment ownership (teachers are hard-denied SELECT on raw `assignments`).

### Decision E — PDF reference URLs are server-minted, short TTL

`GET /api/v1/assignments/:id/material-read-urls` returns signed **download** URLs for QP and MS after ownership + active-plan checks. TTL **120 seconds**. Response exposes `signed_url` only — never raw storage paths as authorization.

---

## 1. Problem Statement

After PDF upload and extraction (Block 20), teachers must verify and edit each question’s prompt, marks, mark-scheme text, and inclusion before the assignment is reusable for delivery (Block 22). Mistakes at this step break grading and student views; the UI must force explicit confirmation of every **selected** question.

---

## 2. Allowed Paths

```text
docs/workflows/block-21-teacher-confirms-questions-mini-spec.md
supabase/migrations/019_assignment_confirm_questions.sql
packages/contracts/src/assignments.ts
packages/db/src/types.ts                    # regenerated via pnpm db:types
packages/db/README.md
apps/web/src/app/api/v1/assignments/[id]/confirm-questions/route.ts
apps/web/src/app/api/v1/assignments/[id]/question-review/route.ts
apps/web/src/app/api/v1/assignments/[id]/material-read-urls/route.ts
apps/web/src/lib/assignments/assignments.ts
apps/web/src/lib/assignments/assignment-ownership.ts
apps/web/src/lib/assignments/confirm-questions.ts
apps/web/src/lib/assignments/confirm-questions-rpc.ts
apps/web/src/lib/assignments/material-read-urls-handler.ts
apps/web/src/lib/assignments/material-read-urls.ts
apps/web/src/lib/assignments/question-review.ts
apps/web/src/lib/assignments/review-draft.ts
apps/web/src/app/teacher/assignments/[id]/review/page.tsx
apps/web/src/app/teacher/assignments/[id]/review/actions.ts
apps/web/src/app/teacher/assignments/[id]/review/review-client.tsx
apps/web/tests/assignments.test.ts
docs/ai/block-status.md
docs/ai/compass/assignments.md
docs/ai/compass/storage.md
docs/ai/consumer-registry.yaml
AGENTS.md
```

---

## 3. Non-Goals

- Re-run `extractMaterials()` or change Block 20 domain code.
- Block 22 `POST /api/v1/assignments/:id/deliver`, deliveries, submission slots, snapshots.
- Student-facing APIs or UI showing mark schemes or `rubric_notes`.
- Credit spend, grading, notifications.
- Production extraction worker wiring (only document/test `draft_extraction` seeding).
- `ready_to_deliver` status value or migration widening assignment status enum beyond `ready`.

---

## 4. Public Surfaces

### `GET /api/v1/assignments/:id/question-review`

Teacher Bearer, active plan. Returns sanitized review payload:

```ts
{
  assignment_id: string;
  title: string;
  extraction_status: string;
  status: string;
  questions: Array<{
    display_order: number;
    question_number: string;
    question_text: string;
    max_marks: number;
    mark_scheme_text: string;
    is_selected: boolean;
    context_page_numbers: number[];
    context_regions: unknown[];
    context_document_storage_path: string | null;
  }>;
}
```

Source: `assignments.draft_extraction` JSON (`questions` array from Block 20 shape). Maps `mark_scheme_text` from draft; never returns MS bucket paths to clients without signed URL flow.

### `GET /api/v1/assignments/:id/material-read-urls`

Teacher Bearer, active plan, owns assignment, both QP and MS paths set.

```ts
{
  assignment_id: string;
  question_paper: { signed_url: string; expires_in_seconds: 120 };
  mark_scheme: { signed_url: string; expires_in_seconds: 120 };
}
```

### `POST /api/v1/assignments/:id/confirm-questions`

Requires `Idempotency-Key` (same pattern as Block 19).

**Request (snake_case):**

```ts
{
  assignment_id: string; // must match path
  questions: Array<{
    question_number: string;
    question_text: string;
    max_marks: number;
    mark_scheme_text: string;
    is_selected: boolean;
  }>;
}
```

**Response (200):**

```ts
{
  assignment_id: string;
  status: "ready";
  extraction_status: "confirmed";
  total_max_marks: number;
  confirmed_question_count: number;
}
```

**RPC:** `public.teacher_confirm_assignment_questions(p_assignment_id uuid, p_questions jsonb)`

---

## 5. DB / Storage Implications

**Migration `019_assignment_confirm_questions.sql`:**

- `ALTER TABLE assignment_questions ADD COLUMN question_text text;`
- `ALTER TABLE assignment_questions ADD COLUMN question_context jsonb NOT NULL DEFAULT '{}'::jsonb;`
- Extend immutability trigger for new columns.
- `teacher_confirm_assignment_questions` — validates teacher + plan + ownership; requires `extraction_status IN ('extracted','confirmed')` (re-confirm allowed until a delivery exists) and **no delivery** (replace is safe because no `submission_answers` reference question rows yet); **assigns `display_order` from request array index (1-based), ignoring client `display_order`**; rejects duplicate selected `question_number`; **re-derives `question_context` from `draft_extraction` by `question_number`, then falls back to original draft order/display order when a teacher renumbers a question** (ignores untrusted client storage paths; manual new questions get `{}`); maps `mark_scheme_text` → `rubric_notes`; replaces all `assignment_questions` rows in one transaction.

**Draft JSON** remains on `assignments.draft_extraction` for audit; not cleared in Block 21.

---

## 6. Security Concerns

- Mark scheme text (`rubric_notes`) must not appear in student-safe routes or future `questions_snapshot` (Block 22 responsibility; Block 21 must not add student endpoints).
- Cross-teacher confirm → RPC returns not found / unauthorized (404/403), no row writes.
- Students and anonymous callers → 401/403.
- No-plan teacher → 403 for confirm, question-review, and material-read-urls.
- Confirm RPC **does not trust** client `context_document_storage_path`; context mini-PDF paths are taken only from `draft_extraction` matched by `question_number` or original draft order/display order (prevents pointing student context at full QP or wrong clips while preserving context when a teacher renumbers a question). Manual add-question rows get empty `question_context`.
- Signed read URLs only after ownership check; 120s TTL; errors must not leak storage internals.
- Confirm with invalid selected fields → 400, **no** partial writes (transactional RPC).

---

## 7. Failure Modes

| Condition | HTTP | Notes |
|-----------|------|-------|
| Missing/invalid body | 400 | Zod validation |
| No selected questions | 400 | At least one `is_selected: true` |
| Selected row missing required text/marks | 400 | No DB mutation |
| `max_marks <= 0` on any row | 400 | Matches DB CHECK |
| Assignment not found / wrong teacher | 404 | |
| Already has delivery | 409 | `ASSIGNMENT_ALREADY_DELIVERED` |
| `extraction_status` not in `extracted` / `confirmed` | 409 | `EXTRACTION_NOT_READY` |
| Missing idempotency key | 400 | |
| In-flight idempotency | 409 | |

---

## 8. Validation Commands

```powershell
cd D:\bujhchi
pnpm exec supabase db reset --workdir .
pnpm db:types
pnpm rls:11
pnpm --filter @bujhchi/db typecheck
pnpm --filter apps-web test
pnpm typecheck
pnpm check:docs
git diff --check
```

---

## 9. Acceptance Criteria

- Mini-spec and migration resolve `question_text`, mark scheme (`rubric_notes`), and `question_context` persistence.
- Teacher review page: editable cards, side-by-side question + mark scheme, PDF side panel via signed URLs, add question, Confirm and Lock gated until all **selected** rows valid.
- Confirm API persists exact edited values; `total_max_marks` excludes unselected; `status = ready`, `extraction_status = confirmed`.
- Tests cover confirm success, validation blocks, authz matrix, draft with `context_document`/`context_regions`, material-read-url ownership.
- No Block 22 behavior; no student mark-scheme leakage.
- Docs/registry updated; **no git commit** until Monir approves.

---

## 10. Docs / Registry Updates

- `docs/ai/block-status.md` — Block 21 🏁 when validated
- `AGENTS.md` — current state
- `docs/ai/compass/assignments.md` — confirm API, RPC, columns
- `docs/ai/compass/storage.md` — material read URLs
- `docs/ai/consumer-registry.yaml` — new routes + RPC
- `packages/db/README.md` — migration 019
