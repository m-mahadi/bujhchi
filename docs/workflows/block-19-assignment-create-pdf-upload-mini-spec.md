# Block 19 — Assignment create + PDF upload — Mini-Spec

owner: Monir
mode: 🟡 Standard (Opus-planned per Blocks 14–18 handoff override)
depends_on: Block 10 (identity/classroom RLS + helpers), Block 11 (assignment RLS + immutability triggers), Block 13 (auth APIs + idempotency cache), Block 16 (teacher Bearer + idempotency + rate-limit patterns)
last_planned: 2026-06-01
status: complete
last_verified: 2026-06-01 @ block-19-acceptance

> Planning artifact for Cursor Composer 2.5. 🟡 Standard requires this mini-spec **plus the error table** (§2) and one OpenCode Kimi adversarial review pass before acceptance. See `docs/workflows/cursor-handoff-blocks-14-18.md`. Do not weaken Block 11 hard-deny SELECT on `assignments` and do not put any service-role key in client UI. The storage bucket must stay private — anonymous GET on a stored object must fail.

---

## 0. Planning traps resolved (READ FIRST)

Two schema/RLS realities make a naïve implementation wrong. Both are resolved here with explicit rationale; the implementer must not "fix" them a different way without escalating.

### Trap A — `qp_storage_path` / `ms_storage_path` are `NOT NULL`, but create happens before any upload

`supabase/migrations/003_assignments.sql` declares:

```sql
qp_storage_path text not null,
ms_storage_path text not null,
```

But the Block 19 flow is **create the draft assignment first, upload the two PDFs afterwards.** At create time there are no files, so there is nothing valid to put in those columns.

**Decision: migration `018` drops `NOT NULL` on both columns (`ALTER COLUMN ... DROP NOT NULL`). No placeholder paths. No RPC-only-create workaround that pretends to have a path.**

Rationale:
1. **A draft assignment genuinely has no materials yet.** `NULL` is the honest representation of "no file recorded." A placeholder string (e.g. `"pending"`) is a lie that points at no object, would pass the row-has-a-path checks falsely, and would have to be special-cased everywhere downstream (Block 20 extraction, Block 28 hash verify). NULL forces every consumer to handle "not uploaded yet" explicitly, which is correct.
2. **Dropping NOT NULL does not weaken any invariant.** The Block 11 immutability triggers (`enforce_assignment_content_immutable_after_delivery`) only fire **once a delivery exists**, and they use `is distinct from` semantics. In Block 19 no delivery exists yet, so recording a path on a draft is a legal pre-delivery mutation. After delivery (Block 22) the paths are frozen as before. The August-launch guarantee "delivered content is immutable" is untouched.
3. **Minimal scope.** Migration `018` changes nullability on two columns only; it does **not** touch `assignment_questions`, `assignment_deliveries`, the status CHECKs, or any Block 11 policy/trigger.
4. **Done-when stays testable.** "The `assignments` row has both storage paths" becomes "`qp_storage_path IS NOT NULL AND ms_storage_path IS NOT NULL`," asserted by the service-role client in the test.

### Trap B — `011_rls_assignments.sql` grants **admin SELECT only**; there is no teacher INSERT/UPDATE path, and raw `assignments` is hard-deny for normal clients

`011_rls_assignments.sql` does `revoke all on public.assignments from anon, authenticated`, grants only `select` back, and adds a **single** policy: `"admins select assignments"`. There is deliberately **no** teacher SELECT, INSERT, or UPDATE policy. `design/12-rls-design.md` (lines ~2097–2108, ~2136–2138) lists `assignments` among the **hard-deny** tables because it carries `ms_storage_path`, `qp_storage_path`, and `draft_extraction`; teachers are meant to read it only through future sanitized views/RPCs, never the raw row.

This means the Block 16 pattern (user-JWT `insert().select()` against the base table) **cannot** be copied: a teacher has no SELECT grant on `assignments`, so `insert().select()` would not be able to return the created row, and adding a teacher SELECT policy would weaken the hard-deny stance the design requires.

**Decision: Block 19 writes through two SECURITY DEFINER RPCs that return only sanitized fields. It adds NO teacher SELECT/INSERT/UPDATE RLS policy on `assignments`. The hard-deny SELECT stance is preserved exactly.**

- `public.teacher_create_assignment(p_title, p_subject, p_description)` → inserts a `draft` row (storage paths NULL) and returns `(assignment_id, title, status)` only — never the storage paths or extraction JSON.
- `public.teacher_record_assignment_material(p_assignment_id, p_file_kind, p_storage_path)` → ownership- and plan-checked, records the path in the correct column, returns `(assignment_id, file_kind, storage_path, status)`.

Both RPCs re-derive identity from `private.current_teacher_id()` and require `private.teacher_has_active_plan(...)` — exactly the primitives Block 10/16 already use. They run on the **user JWT client**, so a missing/expired/cross-teacher caller is denied inside the RPC. This is the same shape as `teacher_rotate_batch_join_code` (Block 16) and `teacher_respond_to_enrollment` (Block 17): the raw table stays hard-denied, the controlled RPC is the only write surface, and it returns a deliberately minimal projection.

**Migration added by this block:** `supabase/migrations/018_assignment_create_material.sql` — (1) two private storage buckets, (2) drops NOT NULL on the two storage-path columns, (3) the two RPCs above. **No new table, no change to Block 11 policies/triggers, no teacher base-table SELECT policy.**

---

## 1. Mini-spec

**What:** Two authenticated **teacher** API endpoints that let an active-plan teacher create a reusable draft assignment and attach its two PDFs (question paper + mark scheme) to private storage via short-lived signed upload URLs.

- `POST /api/v1/assignments` — create a `draft` assignment (title/subject/description). Returns the assignment id.
- `POST /api/v1/assignments/:id/upload-material` — for the **owning** teacher, provision a signed upload URL for one `file_kind`, record the deterministic storage path on the assignment row, and return the URL so the client PUTs the PDF bytes directly to Supabase Storage.

Both endpoints are teacher-only (active plan required), Bearer-authenticated, idempotent, and rate limited. RLS + the two security-definer RPCs are the authority on ownership and active-plan gating; the route does not re-implement those checks. The storage bucket is private; PDF MIME and the 20 MB size cap are enforced by the bucket configuration at upload time.

**Input:**
```ts
// POST /api/v1/assignments            (Authorization: Bearer <teacher JWT>, Idempotency-Key required)
interface CreateAssignmentRequest { title: string; subject: string; description?: string }

// POST /api/v1/assignments/:id/upload-material  (Authorization: Bearer <teacher JWT>, Idempotency-Key required)
// :id is the assignment UUID and MUST equal body.assignment_id.
interface UploadMaterialRequest {
  assignment_id: string;                          // must match the :id path param
  file_kind: "question_paper" | "mark_scheme";
}
```
Validation (Zod, new `packages/contracts/src/assignments.ts`): `title` 1–200 chars, `subject` 1–80 chars, `description` optional ≤2000 chars (all trimmed, unknown keys stripped); `assignment_id` a UUID; `file_kind` the two-value enum. A body whose `assignment_id` ≠ `:id` → `VALIDATION_FAILED`.

**Output:**
```ts
// 201 Created
interface CreateAssignmentResponse {
  assignment_id: string;
  title: string;
  status: "draft";          // assignments.status; always 'draft' at creation
}

// 200 OK
interface UploadMaterialResponse {
  assignment_id: string;
  file_kind: "question_paper" | "mark_scheme";
  storage_path: string;     // object key recorded on the row, e.g. teachers/<tid>/assignments/<aid>/question-paper/<fid>.pdf
  status: "uploaded";        // literal per build-order contract: "material slot provisioned + path recorded"; see note below
  upload: {                  // signed upload URL fields for the two-step direct-to-storage PUT
    bucket: string;          // "assignment-question-papers" | "assignment-mark-schemes"
    path: string;            // same as storage_path
    signed_url: string;      // Supabase signed upload URL
    token: string;           // token for supabase.storage.from(bucket).uploadToSignedUrl(path, token, file)
  };
}
```
Response is the bare resource (no `{data}` wrapper). Every response carries `X-Request-Id` and `X-RateLimit-*`; 429 also carries `Retry-After`.

**Decisions baked into the contract:**
- **`UploadMaterialResponse.status: "uploaded"` is a fixed literal that describes the operation result** — "the material slot is provisioned and its path is recorded on the assignment" — **not** `assignments.status` (which stays `draft` until Block 21 confirms questions / Block 22 publishes). The wording is kept verbatim from the build-order contract. The PDF **bytes** are uploaded by the client to `upload.signed_url` after this response; this endpoint records the path at intent time and hands back the URL in one round trip (no separate confirm endpoint — see §7/§8).
- **No `sha256` / `file_size_bytes` written in Block 19.** `qp_sha256` / `ms_sha256` / `qp_file_size_bytes` / `ms_file_size_bytes` stay NULL. They are populated and **verified** by the Block 28 grading worker, which (per `docs/ai/compass/storage.md`) must fetch bytes, compute SHA-256, and compare before grading. Block 19 deliberately does not trust a client-supplied hash or size.
- **MIME + size are enforced by the bucket, not app code.** Both buckets are created with `allowed_mime_types = ['application/pdf']` and `file_size_limit = 20 MiB`; Supabase Storage rejects a non-PDF declared content-type or an oversized PUT at upload time. (Known V1 limitation, flagged for the Kimi pass: storage checks the *declared* content-type, not the actual bytes; a teacher could declare `application/pdf` and send other bytes. Block 20 extraction fails on non-PDF and Block 28 hash-verifies, so this residual is accepted for trusted paying teachers in V1.)

**Done when (acceptance):**
1. An active-plan teacher `POST /api/v1/assignments` → **201** with `status: "draft"`; the row exists (verified via service client) with `qp_storage_path` and `ms_storage_path` both NULL.
2. The owning teacher `POST /api/v1/assignments/:id/upload-material` for `question_paper` → **200** with a `storage_path` under `teachers/<teacher_id>/assignments/<assignment_id>/question-paper/` and a usable `upload.signed_url` + `upload.token`.
3. Client PUTs a small PDF to the signed URL (`uploadToSignedUrl`) and it succeeds; repeating for `mark_scheme` succeeds.
4. **After both uploads** the `assignments` row has **both** `qp_storage_path` and `ms_storage_path` non-NULL, each matching the owner/assignment path prefix.
5. **Files are private:** an anonymous GET of the stored object (public object URL and unauthenticated object URL) does **not** return 200 (Supabase returns 400/404 for a private bucket). An anonymous `download()` fails.
6. **Cross-teacher denial:** teacher B calling `upload-material` on teacher A's assignment → **404 ASSIGNMENT_NOT_FOUND** (existence-hiding, not 403).
7. Unauthenticated → **401**; authenticated student → **403**; teacher **without an active plan** → **403** on both create and upload-material (RPC raises plan-not-active → `FORBIDDEN`).
8. Missing/invalid `Idempotency-Key` → **400**; same key + same body replays the original response; same key + different body → **422**.
9. A `file_kind` outside the enum, missing `assignment_id`, or `assignment_id` ≠ `:id` → **400 VALIDATION_FAILED**. A PDF over 20 MB or non-PDF content-type is rejected by Storage at PUT time (not a JSON 4xx from these endpoints).
10. Local validation commands (§9) pass, including the new `apps/web/tests/assignments.test.ts`, `pnpm rls:11` regression, `pnpm db:types`, and `pnpm check:docs`.

---

## 2. Error table (Failure Taxonomy)

Every 4xx/5xx uses the standard envelope `{ error: { code, message, request_id, details? } }`. `code` is SCREAMING_SNAKE from `apps/web/src/lib/api/errors.ts`.

| HTTP | code | When | caller_fault | retryable | Notes / do_not_leak |
|---|---|---|---|---|---|
| 400 | `VALIDATION_FAILED` | Body fails Zod: create (missing/empty `title`/`subject`, over length); upload-material (`assignment_id` not a UUID, `file_kind` not in enum, or `assignment_id` ≠ `:id`). | yes | no (until body fixed) | `details[]` lists field errors. Never echo raw DB/storage errors. |
| 400 | `IDEMPOTENCY_KEY_REQUIRED` | `Idempotency-Key` header missing or malformed (len 8–200, printable ASCII). | yes | no (resend **with** a valid key) | Same code for missing and malformed. |
| 401 | `UNAUTHORIZED` | No/empty Bearer token, or token resolves to no app role. | yes | yes (after re-auth) | Do not leak token contents or whether an email exists. |
| 403 | `FORBIDDEN` | Authenticated but not a teacher, or teacher **without active plan** (RPC raises `42501` "teacher plan is not active" / "not authorized"). | yes | no (until plan active / correct role) | Message: "Only teachers with an active plan can manage assignments." |
| 404 | `ASSIGNMENT_NOT_FOUND` | upload-material target does not exist **or** is not owned by the caller. Mapped from RPC `42501`/"assignment not found". | yes | no | Ownership failures are reported as 404, not 403, to avoid leaking other teachers' assignment existence. |
| 409 | `IDEMPOTENCY_IN_PROGRESS` | A request with the same key is still `in_flight`. | no | yes (after `Retry-After: 1`) | Concurrency, not a permanent error. |
| 422 | `IDEMPOTENCY_KEY_REUSED` | Same key replayed with a **different** request body hash. | yes | no (use a fresh key) | Prevents replaying a cached response for a different request. |
| 429 | `RATE_LIMIT_EXCEEDED` | Per-IP limit exceeded (create 30/min, upload-material 60/min). | yes | yes (after `Retry-After`) | Standard envelope + `Retry-After`, `X-RateLimit-*`. |
| 503 | `STORAGE_UPLOAD_URL_FAILED` | Service-role `createSignedUploadUrl` failed (Storage transient/unavailable) **after** the path was recorded. | no | yes (retry — a fresh key mints a new path + URL) | Generic message; never surface the Storage SDK error or bucket internals. |
| 500 | `INTERNAL_ERROR` | Unexpected throw (DB down, malformed RPC result, etc.). | no | yes | Generic message only — never surface stack traces, SQL, storage paths, or env values. |

Terminal non-retryable 4xx and 503/500 written via `finishIdempotentRequest(..., "failed", ...)` are cached under the idempotency key so a same-key replay returns the same outcome. Pre-idempotency failures (401/403 auth, 429 rate limit, 400 missing-key) occur **before** the idempotency begin and are not cached.

---

## 3. Allowed paths

Composer may create/edit **only** these. Everything else — especially Block 11 migrations, `assignment_questions`/`assignment_deliveries`, extraction, and publish — is out of scope.

```
packages/contracts/src/assignments.ts                   # NEW: Create/UploadMaterial request+response, Zod parsers, FILE_KIND enum, ASSIGNMENT_MATERIAL constants
packages/contracts/src/index.ts                         # re-export assignments contracts

apps/web/src/lib/api/errors.ts                          # add ASSIGNMENT_NOT_FOUND, STORAGE_UPLOAD_URL_FAILED codes
apps/web/src/lib/assignments/assignments.ts             # NEW: handleCreateAssignment / handleUploadMaterial + helpers (mirror classrooms/batches.ts)
apps/web/src/lib/assignments/create-assignment-rpc.ts   # NEW: typed wrapper over teacher_create_assignment
apps/web/src/lib/assignments/record-material-rpc.ts     # NEW: typed wrapper over teacher_record_assignment_material
apps/web/src/lib/assignments/storage.ts                 # NEW: bucket/path helpers + service-role createSignedUploadUrl
apps/web/src/app/api/v1/assignments/route.ts            # NEW: POST → handleCreateAssignment
apps/web/src/app/api/v1/assignments/[id]/upload-material/route.ts  # NEW: POST → handleUploadMaterial

supabase/migrations/018_assignment_create_material.sql  # NEW: 2 private buckets + DROP NOT NULL + 2 SECURITY DEFINER RPCs

apps/web/tests/assignments.test.ts                      # NEW: Block 19 behavioral tests (real Supabase Auth JWT clients + storage)
```

Reuse without modifying: `apps/web/src/lib/api/http.ts`, `idempotency.ts`, `rate-limit.ts`, `supabase.ts` (`createServiceSupabaseClient`), `require-bearer-session.ts` (`requireBearerTeacherSession`), and all Block 11 helpers/policies. A teacher-home "create assignment / upload PDFs" UI may be wired under `apps/web/src/app/teacher/**` if desired, but UI is **not** required for Block 19 acceptance (the contract is the API).

Docs edited **after** acceptance are listed in §10 (those edits are expected and allowed).

---

## 4. Non-goals

Do **not** build, touch, or pre-stage:

- **Question / mark-scheme extraction from PDFs** — Block 20 (`extractMaterials()`, `assignment_questions` population, the 30-page cap, `ai_provider_calls`). Block 19 enforces only 20 MB + `application/pdf` MIME; it does **not** read or parse PDF contents and does **not** count pages.
- **Teacher confirms questions** — Block 21. No `POST /api/v1/assignments/:id/confirm-questions`, no `assignment_questions` writes.
- **Publish / deliver** — Block 22 (`assignment_deliveries`, `questions_snapshot`, `delivery_grading_snapshot`). Block 19 must not create a delivery or trip the Block 11 freeze triggers.
- **Student or self-practice upload** — Blocks 24/25/42. No student-facing upload, no `answer-images`/`self-practice-materials` buckets here.
- **Signed *download/read* URLs** — student delivered-QP context (Block 23/31) and worker mark-scheme reads (Block 28) are out of scope. Block 19 mints signed **upload** URLs only.
- **sha256 / file size capture + content sniffing** — deferred to Block 28 (hash verify) / Block 20 (page + content checks). Columns stay NULL.
- **Public bucket / broad storage RLS.** Buckets are private; no `storage.objects` policy grants anon or authenticated direct read/write. All byte access is mediated by service-role-minted signed URLs.
- **Teacher base-table SELECT on `assignments`** and any sanitized assignment-list view (`teacher_assignment_list`) — reserved for a later read block. Block 19 adds no teacher SELECT policy.
- **Orphan cleanup job** — the design's "delete files older than 24h with no metadata row" cleanup is a later scheduled-job block. Block 19 accepts the orphan-on-abandon residual (path recorded but client never PUTs) and documents it.
- **Any change to `assignment_questions`, `assignment_deliveries`, or Block 11 RLS/triggers.** Migration `018` changes only the two storage-path columns' nullability and adds buckets + RPCs.
- **Service-role key in any client/UI surface.** The service-role client is server-only and used solely for the idempotency cache and `createSignedUploadUrl`. The teacher JWT client performs the RLS-governed RPC calls.

---

## 5. Auth / RLS assumptions

- **Bearer JWT, not cookies.** Both routes authenticate via `Authorization: Bearer <jwt>` using `requireBearerTeacherSession` (allows roles `teacher`, `admin`; resolves `teachers.id`). Unauthorized → 401; wrong role / no teacher profile → 403. An admin without a teacher profile cannot create/upload (→ 403).
- **RLS + RPCs are the authority** (Block 11 hard-deny stance preserved, do not weaken):
  - **Create** calls `public.teacher_create_assignment(...)` (SECURITY DEFINER) on the **user JWT client**. The RPC requires `private.current_teacher_id()` non-null and `private.teacher_has_active_plan(...)`; otherwise it raises `42501` → mapped to 403. It inserts the `draft` row (paths NULL) and returns only `(assignment_id, title, status)`.
  - **Upload-material** calls `public.teacher_record_assignment_material(...)` (SECURITY DEFINER) on the **user JWT client**. It re-derives `current_teacher_id()`, requires active plan, selects the assignment constrained to `teacher_id = caller`, and (guardrail) asserts the supplied `p_storage_path` begins with `teachers/<caller>/assignments/<assignment_id>/`. Not-owner / not-found → `42501` "assignment not found" → mapped to **404 ASSIGNMENT_NOT_FOUND**; plan-inactive → distinct message → **403 FORBIDDEN**. It sets the correct column (`qp_storage_path` for `question_paper`, `ms_storage_path` for `mark_scheme`).
  - **Raw `assignments` SELECT stays hard-denied** for teachers. The route never does `auth.supabase.from("assignments").select(...)`; everything goes through the two RPCs' sanitized projections. The service client is used only for the idempotency cache + signed-URL minting, never to read back assignment content into a response.
- **Path-prefix guardrail** (`design/12-rls-design.md` §"Signed URL functions" step 6, and lines ~105/2236): the storage path is computed **server-side** from the authenticated `teacher_id` + `assignment_id`; the RPC additionally asserts the prefix. The client never supplies a raw path. This makes "wrong teacher writes under another teacher's prefix" impossible.
- **Block 11 immutability is respected:** recording a path on a draft assignment with **no delivery** is a legal pre-delivery mutation; the freeze triggers only engage once a delivery exists (Block 22). Block 19 never creates a delivery.

---

## 6. Idempotency decision

Both endpoints are **state-changing POSTs that require `Idempotency-Key`** — consistent with the Block 16 batch-create precedent and the API conventions (resource-creating and resource-mutating POSTs carry a key).

| Route | Scope | Body hash | Success resource |
|---|---|---|---|
| `POST /api/v1/assignments` | `POST:/api/v1/assignments` | parsed body `{title,subject,description}` | `assignments` + assignment id |
| `POST /api/v1/assignments/:id/upload-material` | `POST:/api/v1/assignments/{assignmentId}/upload-material` | `{assignment_id, file_kind}` | `assignments` + assignment id |

- **Assignment-scoped + kind-scoped upload key:** the body hash includes `file_kind`, so the same key cannot satisfy a `question_paper` and a `mark_scheme` request. Same key + different hash → 422 `IDEMPOTENCY_KEY_REUSED`.
- **Lifecycle:** `beginIdempotentRequest` inserts `in_flight`; `finishIdempotentRequest` stores the terminal status + response (`succeeded`/`failed`) for 24h. Replays return the cached status+body verbatim. Concurrent same-key → 409 `IDEMPOTENCY_IN_PROGRESS` with `Retry-After: 1`.
- **Why upload-material is idempotent too:** each fresh call mints a new `file_id`, a new storage path, and a new signed URL — i.e. it is **not** naturally idempotent. The key guarantees a retried network call returns the **first** call's path + URL rather than re-minting and overwriting the recorded path. (Replaying overwrites nothing because the cached response is returned without re-running the RPC.)
- **Accepted V1 caveats (document, do not fix here):**
  1. The signed upload URL in a **replayed** response may have expired by the time of replay. The contract is "replay returns the original terminal response"; a client that needs a fresh URL after expiry must use a **fresh** `Idempotency-Key` (same rule the Block 16 surfaces document for retryable failures).
  2. The path is recorded by the RPC **before** the client PUTs bytes. If the client never uploads, the row points at a non-existent object (orphan). Cleanup is a later scheduled-job block; Block 19 accepts the residual.
  3. As in Block 16, the idempotency cache write happens after the RPC commits; a crash between commit and `finishIdempotentRequest` leaves the key `in_flight` (caller sees 409 until the 24h TTL) even though the path was recorded. Out of scope to make the RPC + cache write one transaction.

---

## 7. Storage design (buckets, paths, TTL, finalize)

**Buckets (created in migration `018`, both private):**

| Bucket | Holds | `public` | `allowed_mime_types` | `file_size_limit` |
|---|---|---|---|---|
| `assignment-question-papers` | teacher question-paper PDFs (`question_paper`) | `false` | `['application/pdf']` | `20971520` (20 MiB) |
| `assignment-mark-schemes` | teacher mark-scheme PDFs (`mark_scheme`) | `false` | `['application/pdf']` | `20971520` (20 MiB) |

Two buckets (not one) per `design/12-rls-design.md` §"Recommended buckets": mark schemes have stricter downstream read rules (students must **never** read them), so the bucket boundary makes that guarantee structural. `file_kind → bucket` is a fixed server-side map; the client never chooses a bucket.

**No `storage.objects` policies are added.** Neither `anon` nor `authenticated` gets direct object read/write. The bucket is fully private; every byte transfer is mediated by a **service-role-minted signed upload URL** (write, this block) and, later, service-role-minted signed download URLs (read, Blocks 25/28). This is why anonymous GET fails (acceptance #5): there is no public flag and no anon policy.

**Path convention** (matches `design/12-rls-design.md` §"Path conventions" verbatim; object **key** stored in the column, bucket implied by the column/kind):

```text
teachers/{teacher_id}/assignments/{assignment_id}/question-paper/{file_id}.pdf   → assignment-question-papers, qp_storage_path
teachers/{teacher_id}/assignments/{assignment_id}/mark-scheme/{file_id}.pdf      → assignment-mark-schemes,    ms_storage_path
```
`{file_id}` is a server-generated UUID (`node:crypto.randomUUID()`). The path is **computed server-side** from the authenticated teacher id + assignment id; the client cannot influence it. The RPC asserts the prefix as a guardrail (§5). Paths are stored as the bare object key (no bucket prefix), mirroring `answer_upload_images.storage_path`.

**Signed upload URL TTL / who enforces what:**
- **MIME + size** are enforced by the **bucket** at PUT time (`allowed_mime_types`, `file_size_limit`). No app-side finalize/inspection step.
- **sha256 + byte size** are **not** captured in Block 19 (columns NULL); the **Block 28 grading worker** computes SHA-256 from the actual bytes and verifies before grading (mandatory pre-grading hash check, `docs/ai/compass/storage.md`). This is the deliberate "finalize/verify" owner.
- The signed **upload** token authorizes a single PUT to one pre-authorized, teacher-owned key — it grants no read of sensitive bytes — so its validity window is the Supabase upload-token default; this is acceptable for V1 (the tight 1–5 min TTL class in the design applies to sensitive **download** URLs, which are a later block). Keep the value as the SDK default; do not invent a custom long TTL.

**Post-upload finalize step:** there is **none** in Block 19 by design. The path is recorded at intent (inside the RPC); MIME/size are bucket-enforced; hash/size verification is Block 28's job. This keeps the block minimal and avoids a second endpoint the build-order contract does not define. The trade-off (path recorded before bytes confirmed → possible orphan) is the §6 caveat handled by a later cleanup job.

---

## 8. Upload flow (chosen: backend-minted signed upload URL) + client steps

**Chosen pattern:** backend-minted signed upload URL (`design/12-rls-design.md` §"Uploads" option 1), **not** a direct multipart body to the API and **not** a direct Storage-RLS path-prefix INSERT. Rationale: keeps the service-role key server-side, keeps the bucket hard-private (no per-user storage RLS), lets Supabase enforce MIME/size, and offloads the bytes from the Next.js route. One API round trip returns both the recorded path and the signed URL.

**Route internals for `POST /api/v1/assignments/:id/upload-material`:**
1. Rate-limit (per-IP) → 429 if exceeded.
2. `requireBearerTeacherSession` → `teacherId` (401/403 on failure).
3. Parse body; enforce `body.assignment_id === :id` and `file_kind` enum → 400 on failure.
4. Begin idempotency (scope + `{assignment_id,file_kind}` hash); handle missing/reused/in-flight/replay.
5. Compute `file_id = randomUUID()`, `key = teachers/{teacherId}/assignments/{id}/{kindDir}/{file_id}.pdf`, `bucket = bucketFor(file_kind)`.
6. Call `teacher_record_assignment_material(p_assignment_id, p_file_kind, p_storage_path=key)` on the **user JWT client**. Map RPC errors (404/403/500).
7. Service-role client: `storage.from(bucket).createSignedUploadUrl(key)` → `{ signedUrl, token, path }`. On failure → 503 `STORAGE_UPLOAD_URL_FAILED` (terminal/cached).
8. `finishIdempotentRequest("succeeded", 200, body, "assignments", id)`; return `UploadMaterialResponse`.

**Client steps (used by the test and any UI):**
```ts
// 1. create
const create = await POST("/api/v1/assignments", { title, subject }, { "Idempotency-Key": k1 });
const { assignment_id } = create;                       // status: "draft"

// 2. provision QP upload
const qp = await POST(`/api/v1/assignments/${assignment_id}/upload-material`,
  { assignment_id, file_kind: "question_paper" }, { "Idempotency-Key": k2 });

// 3. PUT the PDF bytes directly to storage (no service-role key on the client)
await supabase.storage.from(qp.upload.bucket)
  .uploadToSignedUrl(qp.upload.path, qp.upload.token, pdfBytes, { contentType: "application/pdf" });

// 4. repeat steps 2–3 for file_kind: "mark_scheme" with k3 / k4
// 5. (assert) service client: assignments row has qp_storage_path AND ms_storage_path set
// 6. (assert) anonymous GET of the object URL is NOT 200
```

---

## 9. Validation commands (PowerShell, from `D:\bujhchi`)

Local Supabase must be running (`pnpm db:start`, Docker up). Apply migration `018` with a reset so the buckets + RPCs + nullability change land.

```powershell
pnpm exec supabase db reset --workdir .   # re-applies all migrations incl. 018 (buckets, DROP NOT NULL, RPCs)
pnpm db:types                              # regen generated types (new RPC signatures + nullable storage paths)

# Block 19 API tests (real Supabase Auth JWT clients + real storage PUT) — primary gate
$status = pnpm exec supabase status -o json | ConvertFrom-Json
$env:SUPABASE_SERVICE_ROLE_KEY = $status.SERVICE_ROLE_KEY
$env:SUPABASE_ANON_KEY = $status.ANON_KEY
$env:NEXT_PUBLIC_SUPABASE_URL = $status.API_URL
$env:NEXT_PUBLIC_SUPABASE_ANON_KEY = $status.ANON_KEY
pnpm --filter apps-web test                # includes apps/web/tests/assignments.test.ts

# Regression + repo-wide gates
pnpm rls:11                                # Block 11 assignment RLS unchanged (regression guard)
pnpm typecheck
pnpm --filter @bujhchi/db typecheck        # catches broken generated types (nullable columns + RPC rows)
pnpm check:docs                            # doc-drift checker — must stay green after §10 edits
git diff --check
```

RLS note: this block adds **no** RLS policy and no new table, so the Block 11 harness is not *extended*; `pnpm rls:11` runs as a regression guard that migration `018` did not disturb assignment policies/triggers or the hard-deny SELECT. Cross-teacher denial, plan denial, and anonymous-read denial for the new surfaces are asserted by `assignments.test.ts`. If `018` is changed to touch a Block 11 policy/trigger, that is out of scope — escalate.

---

## 10. Docs / registry updates after acceptance

- `design/99999-build-order.md` — confirm Block 19's contract; note the resolved decisions (storage paths nullable; RPC-mediated writes; two private buckets; sha256 deferred to Block 28). Flag any wording that implied a separate finalize endpoint. (Build-order edits that override source-of-truth require Monir's sign-off.)
- `docs/ai/block-status.md` — flip Block 19 to 🏁 with key output (`POST /api/v1/assignments`, `POST /api/v1/assignments/:id/upload-material`, migration `018`); add `018_assignment_create_material.sql` to the migrations table (no-table row) and to the Functions/triggers/buckets list (two buckets, two RPCs, DROP NOT NULL on the two storage-path columns); move "Current position" to Block 20.
- `AGENTS.md` — update current-state to record Block 19 complete and set Next = Block 20; add a Block 19 validation line.
- `docs/ai/compass/assignments.md` — bump `last_verified` to `@ block-19`; under `public_surface` add the two endpoints and the two RPCs; record that draft assignments have NULL storage paths until upload; record the hard-deny-SELECT-preserved decision.
- `docs/ai/compass/storage.md` — bump `last_verified`; flip lifecycle from `planned` to active for Block 19; document the two private buckets, the path convention, MIME/size enforced by bucket config, signed-upload-URL pattern, and sha256 deferred to Block 28.
- `docs/ai/consumer-registry.yaml` — register new stable surfaces: `api:POST /api/v1/assignments`, `api:POST /api/v1/assignments/:id/upload-material`, `db:teacher_create_assignment`, `db:teacher_record_assignment_material`, `contracts:parseCreateAssignmentRequest`, `contracts:parseUploadMaterialRequest`, and the two buckets; list Block 20 (extraction) and the teacher home as consumers. Bump the header "Last updated".
- `apps/web/README.md`, `packages/db/README.md` if their documented surfaces changed.
- Run `pnpm check:docs` green.

Do **not** commit unless Monir explicitly asks.

---

## 11. RPCs (behavioral summary)

### `public.teacher_create_assignment(p_title text, p_subject text, p_description text)` → `(assignment_id uuid, title text, status text)`
SECURITY DEFINER, `set search_path = ''`, granted to `authenticated`, revoked from `public`/`anon`.
1. `v_teacher := private.current_teacher_id()`; null → raise `42501` "teacher is not authorized" → **403**.
2. `private.teacher_has_active_plan(v_teacher)` false → raise `42501` "teacher plan is not active" → **403**.
3. `INSERT INTO public.assignments (teacher_id, title, subject, description, status, extraction_status)` `VALUES (v_teacher, p_title, p_subject, p_description, 'draft', 'pending')` — `qp_storage_path`/`ms_storage_path` left NULL (now allowed).
4. `RETURN` `(new id, p_title, 'draft')` only. **Never** returns storage paths or extraction JSON.

### `public.teacher_record_assignment_material(p_assignment_id uuid, p_file_kind text, p_storage_path text)` → `(assignment_id uuid, file_kind text, storage_path text, status text)`
SECURITY DEFINER, `set search_path = ''`, granted to `authenticated`, revoked from `public`/`anon`.
1. `v_teacher := private.current_teacher_id()`; null → `42501` "teacher is not authorized" → **403**.
2. `private.teacher_has_active_plan(v_teacher)` false → `42501` "teacher plan is not active" → **403**.
3. Validate `p_file_kind in ('question_paper','mark_scheme')`; else `22023` "invalid file_kind".
4. `SELECT ... FOR UPDATE` the assignment where `id = p_assignment_id AND teacher_id = v_teacher`; not found → `42501` "assignment not found" → **404** (existence-hiding).
5. Guardrail: assert `p_storage_path` starts with `'teachers/' || v_teacher || '/assignments/' || p_assignment_id || '/'`; else `42501` "storage path prefix mismatch" → **404/500** (treat as not-authorized).
6. `UPDATE public.assignments SET qp_storage_path = p_storage_path` (for `question_paper`) **or** `ms_storage_path = p_storage_path` (for `mark_scheme`), `updated_at = now()` where id matches. (Legal pre-delivery; Block 11 freeze triggers do not fire with no delivery.)
7. `RETURN` `(p_assignment_id, p_file_kind, p_storage_path, 'uploaded')`.

`mapRpcError(message)` in `assignments.ts` matches the raise strings: `/plan is not active|not authorized/` → 403 `FORBIDDEN`; `/assignment not found|prefix mismatch/` → 404 `ASSIGNMENT_NOT_FOUND`; `/invalid file_kind/` → 400 `VALIDATION_FAILED`; else 500 `INTERNAL_ERROR`. Keep these matches in sync with the SQL `raise` strings.

---

## 12. Test plan (`apps/web/tests/assignments.test.ts`)

Real Supabase Auth JWT clients (two teachers + one student), service client for assertions, real storage PUTs via `uploadToSignedUrl`. Mirror `batches.test.ts` setup (`createTeacher({withPlan})`, `authedClient`, `serviceClient`). A tiny in-memory PDF (`%PDF-1.4\n...%%EOF`) is sufficient.

1. **Create happy path:** active-plan teacher → 201 `status:"draft"`; service client confirms the row exists with both storage paths NULL.
2. **Upload both materials → both paths set (acceptance #4):** owning teacher provisions QP then MS, PUTs bytes to each signed URL (expect 200), then service client asserts `qp_storage_path` and `ms_storage_path` are non-NULL and match `teachers/<tid>/assignments/<aid>/{question-paper|mark-scheme}/`.
3. **Anonymous cannot read bytes (acceptance #5):** after upload, an unauthenticated `fetch` of the public object URL (`/storage/v1/object/public/<bucket>/<key>`) and the plain object URL is **not** 200 (expect 400/404); anon `storage.from(bucket).download(key)` returns an error. Assert bytes are not retrievable without authorization.
4. **Wrong teacher cannot upload (acceptance #6):** teacher B `upload-material` on teacher A's assignment → 404 `ASSIGNMENT_NOT_FOUND`; assert the row's paths are unchanged.
5. **Expired-plan teacher denied:** `createTeacher({withPlan:false})` → create → 403 `FORBIDDEN`; and (using an assignment created by an active teacher, attempted by the no-plan teacher) upload-material → 403/404.
6. **Student denied:** student JWT → create → 403; upload-material → 403.
7. **Unauthenticated:** no Bearer → 401 on both.
8. **Validation:** missing `title` → 400; `file_kind:"answer"` → 400; `assignment_id` ≠ `:id` → 400.
9. **Idempotency:** missing key → 400; same key + same body → identical replay (same `storage_path`); same key + different `file_kind` → 422.
10. **MIME/size (bucket-enforced):** PUT of a >20 MB body or a non-`application/pdf` content-type to the signed URL is rejected by Storage (assert the upload call errors), proving the bucket cap is live.

---

## 13. Implementer / reviewer notes

- **One write surface for `assignments`: the two RPCs.** Never `auth.supabase.from("assignments").insert()/.update()/.select()` — the table is hard-denied for teachers (Block 11) and must stay so. The service client must not read assignment content into any response either.
- **Path is server-derived and prefix-asserted.** The client never supplies a storage path; the route computes it from the authenticated teacher id + assignment id and the RPC re-asserts the prefix. This is the structural defense against cross-teacher writes.
- **Existence-hiding:** all ownership/not-found RPC failures map to 404 `ASSIGNMENT_NOT_FOUND`, never a 403 that confirms another teacher's assignment exists.
- **Private bucket is the whole point.** Do not add a `public` bucket, do not add an anon/authenticated `storage.objects` policy, do not return a public URL. Anonymous GET must fail (acceptance #5).
- **No raw error leakage:** the top-level `try/catch` returns generic `INTERNAL_ERROR`; never surface Storage SDK errors, SQL, storage internals, tokens, or emails. The signed-URL value is returned only to the authenticated owner in the success body.
- **Kimi review focus (Safety pass):** (1) can a non-owner or expired-plan teacher create/record/upload? (2) is the bucket truly private — does any anon path return bytes? (3) is the service-role key ever reachable from the client, or only used server-side for the idempotency cache + `createSignedUploadUrl`? (4) can a client influence the storage path or write under another teacher's prefix? (5) does a same-key replay ever re-mint a path/URL or overwrite a recorded path? (6) is the Block 11 hard-deny SELECT on `assignments` still intact (no new teacher SELECT policy, RPCs return only sanitized fields)? (7) does any error path echo SQL/storage/token/email?
```
