# Bujhchi - API and Service Architecture

## Purpose

This document defines the API and service boundary for Bujhchi after the whole-system architecture.

It answers:

- how web and Expo mobile clients talk to Bujhchi;
- when clients may call Supabase directly;
- when clients must call Bujhchi HTTP route handlers;
- when backend code must use Supabase RPCs/security-definer functions;
- which operations are service-role only;
- what contract conventions every API must follow;
- how upload, payment, async processing, push notification, and admin-support surfaces fit together.

It does not define a full endpoint inventory. Route names, exact request payloads, and screen-by-screen API shapes should be designed after these boundaries are stable.

## Inherited and newly confirmed decisions

This document inherits these decisions from the earlier design set:

- Supabase-first modular monolith plus worker.
- Supabase Auth is the identity system for web and Expo mobile.
- Strict RLS and sanitized Pattern B RPCs/views remain the data boundary.
- Sensitive files use private Storage plus signed URLs.
- Payment providers are adapters behind a common order/attempt/fulfillment model.
- Worker jobs are internal; clients never call workers directly.

This API pass confirms these additional decisions:

- Web and Expo mobile launch together for July 2026/August 2026 teacher/student surfaces.
- Teacher and student product workflows should be close to parity across web and mobile.
- Admin/support tooling is web-only in V1.
- No tRPC in V1.
- Typed HTTP route handlers plus shared Zod contracts are the primary product API.
- Server actions are allowed only for low-risk, web-only UI conveniences.
- Web and Android payments use SSLCOMMERZ.
- iOS in-app digital purchases use Apple IAP when purchase UI is active.
- API contracts use lightweight `/api/v1` versioning from day one.

## Non-goals

Do not use this document to design:

- a full route inventory;
- full OpenAPI specs;
- public/partner APIs;
- GraphQL;
- tRPC;
- mobile-only product APIs separate from web APIs;
- Realtime subscription contracts;
- exact rate-limit numbers;
- detailed PGMQ message schemas;
- prompt templates beyond API-facing references;
- new product roles such as parent accounts, TA, institution admin, or reviewer.

## Interface Contract integration

This document defines API lanes, contracts, and service boundaries. The multi-model development workflow defined in `999. Workflow.md` produces and consumes these boundaries through a specific artifact stack.

Every new API surface (endpoint, RPC, event, exported function) must have an **Interface Contract** written before implementation begins. The Interface Contract is the primary seam artifact — it defines the public surface, error taxonomy, allowed/forbidden dependencies, implementer scope, blast radius, rollout plan, and rollback plan. Full format is specified in `999. Workflow.md`.

**Relationship to this document:**
- Lane assignments (A through F) defined here determine which Interface Contract fields are required. A Lane C route handler needs full input/output schemas, error taxonomy, idempotency rules, and rate-limit classification. A Lane A direct Supabase read needs only the RLS test matrix.
- The error envelope defined below must align with the Failure Taxonomy in each Interface Contract. Every error code in the Failure Taxonomy must map to a code in the error families below.
- The shared contracts in `packages/contracts/` are the runtime enforcement of the Interface Contract schemas. Zod schemas must match the Interface Contract's declared input/output shapes.
- The **Consumer Registry** (`docs/ai/consumer-registry.yaml`, maintained per `999. Workflow.md`) tracks which modules consume each API surface and which fields they depend on. Before modifying any endpoint, check the Consumer Registry for blast radius.

**Stability classification:**

Every endpoint described in an Interface Contract must carry a stability class:

| Class | Meaning | Compatibility rule |
|---|---|---|
| `stable` | Production contract. Consumers may depend on it. | Additive changes only. Breaking changes require `/api/v2` or deprecation window. |
| `beta` | Functional but may change. | Breaking changes require 14-day notice to known consumers. |
| `experimental` | May be removed without notice. | No compatibility guarantee. Do not depend on from other modules. |

Admin/support endpoints default to `beta` in V1 unless explicitly promoted. Teacher/student product endpoints shipping at July 2026 launch must be `stable` before launch.

## Client platforms

Bujhchi has three first-party clients in the staged V1:

| Client | Scope |
|---|---|
| Web app | Teacher, student, and admin/support UI |
| Expo Android app | Teacher and student UI; SSLCOMMERZ payments |
| Expo iOS app | Teacher and student UI; Apple IAP where required |

Teacher/student API contracts should be shared across web and mobile. Platform differences should be explicit request fields or client behavior, not separate product APIs.

Common platform fields:

```txt
client_platform: web | android | ios           # required on all authenticated Lane C requests
app_version: semver/string                     # required
build_number: string                           # required
device_id: opaque client install identifier    # optional — send where available
```

Route handlers must reject authenticated product requests with a missing `client_platform`. `device_id` is optional and must never be treated as an identity assertion.

The API must tolerate older app builds during a compatibility window. Expo OTA updates can change JavaScript/UI and server-driven behavior, but native SDK/payment/permission changes still require app-store updates.

## Release staging note

This document covers the staged V1 API boundary across July 23, 2026 and August 15, 2026.

July 2026 launches web plus Expo teacher/student clients for the teacher-led assignment loop. Admin/support remains web-only.

August 2026-only active surfaces include:

- student paper packs;
- self-practice setup and grading;
- self-practice trial-to-paid continuation;
- external payer token redemption;
- teacher-recommended full-paper practice;
- self-practice result sharing/revocation;
- student-practice Apple IAP flows.

If an iOS in-app digital purchase is active, it must use Apple IAP. If a matching Apple IAP SKU and price-book mapping is not ready for a teacher plan, teacher top-up, or student pack, the iOS app must hide that purchase CTA rather than sending users to web checkout from inside the app.

## API lane model

Bujhchi uses six lanes. New operations must be assigned to one lane before implementation.

### tRPC decision

V1 does not use tRPC for product workflows.

Reason:

- web and Expo mobile launch together;
- mobile needs stable HTTP/RPC contracts;
- Bujhchi already relies on Supabase Auth, RLS, RPCs, and shared Zod contracts;
- critical operations need idempotency, rate limits, and webhook/payment boundaries that should not be hidden inside a web-only interface.

tRPC may be revisited later as an internal web convenience only if it does not become the source of truth for mobile/product contracts.

### Lane A - Direct Supabase client reads

Client uses Supabase anon key + user JWT directly.

Allowed only when:

- the table/view is row-safe under RLS;
- RLS predicates enforce suspension/blocked-user rules where the table is exposed directly;
- the response has no mixed-sensitive columns;
- the operation is read-only;
- mobile and web can safely share the same RLS semantics;
- tests prove unauthorized actors cannot read rows or columns.

Examples:

- own profile summary;
- own role bootstrap;
- own safe submission status;
- simple own notification list only if the base table never stores sensitive payload keys and the client shape is allowlisted;
- other simple owned reads explicitly approved by RLS tests.

Do not use Lane A for:

- teacher dashboards;
- Class Diagnosis;
- Full Results;
- Student Progress;
- payment/receipt internals;
- signed URL issuance;
- upload metadata finalization;
- result sharing;
- self-practice shared-teacher surfaces;
- rate-limited or abuse-sensitive surfaces that must pass through Redis-backed route handlers;
- raw `grade_results`, `answer_uploads`, `ai_provider_calls`, payment, or provider tables;
- any table with raw model/provider/payment/storage-path columns.

### Lane B - Client-callable sanitized RPCs/views

Client calls Supabase views/RPCs with the user JWT, but the database returns a narrow, product-safe shape.

Use for product-value reads where RLS row access alone is not enough:

- teacher assignment list;
- teacher delivery navigation;
- teacher batch students;
- teacher assignment results;
- teacher grade-result details;
- student delivered assignment;
- student assignment results;
- teacher locked-workspace summary;
- payment receipt summary;
- shared self-practice result surfaces.

Default to Pattern B security-definer RPCs/views for mixed-sensitive surfaces, as defined in `12-rls-design.md`.

Pattern B RPCs and sanitized views must gate on account suspension. A suspended teacher or student must receive no rows and no product data from Lane B surfaces even if their JWT is still valid. The RPC or view must check `account_status = 'active'` (or `status = 'active'` for admin) before returning data; do not rely solely on RLS row filtering here.

### Lane C - Bujhchi HTTP route handlers

Primary shared API for web and Expo mobile.

Use Next.js route handlers under `/api/v1` for authenticated product workflows and narrow unauthenticated/token flows:

- all important mutations;
- upload-init and upload-finalize;
- signed URL issuance;
- payment checkout creation;
- Apple IAP transaction handoff to a server-side verifier;
- external payer token flows;
- join-code preview before login/signup;
- enrollment join/activation orchestration;
- assignment delivery actions;
- result sharing/revocation;
- app config;
- Expo push token registration;
- routes that require rate limits, idempotency keys, or stable mobile contracts.

Route handlers validate request shape with Zod contracts from `packages/contracts`, resolve the Supabase user from the JWT, resolve the product role, then call Supabase RPCs or trusted server modules.

### Lane D - Web-only server actions

Server actions are allowed only for low-risk web-only conveniences.

Allowed examples:

- dismiss a local notification;
- update a UI preference;
- submit Practice Papers coming-soon interest;
- lightweight onboarding feedback.

Not allowed for:

- payment;
- upload;
- signed URL issuance;
- assignment/submission state transitions;
- result sharing;
- self-practice session creation;
- admin mutations;
- anything mobile must call;
- anything that needs idempotency or a stable HTTP contract.

Server actions still require session verification. Every server action must verify the authenticated session and product role before executing. The restriction on server actions is about contracts and mobile-readiness, not a relaxation of auth enforcement.

### Lane E - Database RPCs and triggers

Use Supabase/Postgres RPCs, triggers, and constraints for ACID-sensitive state changes.

Use for:

- enrollment activation with late-join backfill;
- assignment delivery publication;
- answer upload metadata finalization;
- submit/reopen transitions;
- credit spend plus processing intent;
- delivery/run status transitions;
- payment fulfillment;
- result release;
- admin repair operations;
- audit-trigger actor-context enforcement.

These functions must be tested with real migrations/RLS/grants. Security-definer functions must set `search_path = ''` and schema-qualify objects.

### Lane F - Service-role internal surfaces

Only trusted server/worker/admin runtimes may call these.

Includes:

- payment webhook verification and fulfillment;
- credit grants/spends/restores/expiry;
- AI grading result writes;
- batch processing state updates;
- worker job retry/dead-letter;
- push notification fanout;
- admin refunds/manual grants;
- orphan storage cleanup;
- audit-sensitive support reads/mutations.

No browser or mobile client may receive service-role credentials, service-role output shapes, raw provider payloads, raw prompts, or raw storage paths.

## Auth and role resolution

Web and Expo mobile use Supabase Auth directly.

Admin/support users use the same Supabase Auth system, then resolve through admin role tables/flags. Do not introduce a separate admin identity provider in V1.

For `/api/v1` route handlers:

1. client sends Supabase access token;
2. route verifies token;
3. route resolves product role through profile/role tables;
4. route rejects suspended users before dispatch;
5. route calls user-scoped RPCs or service-owned orchestration as appropriate.

Every route must distinguish:

- anonymous;
- authenticated teacher;
- authenticated student;
- admin/support;
- external payer token holder;
- service/worker.

External payer token holders are not normal authenticated users. Their token grants only the intended checkout action and no raw beneficiary or student table access.

External payer tokens are August 2026-only. They should be opaque, signed, short-lived tokens issued from a student-owned route for one intended purchase/order context. Token validation belongs to a narrow Lane C route with its own rate limits and audit trail; it does not create a Supabase session and must not expose student profile, assignment, practice, or payment-history rows.

Anonymous exceptions are narrow:

- app config may be fetched before login;
- join-code preview may run before signup/login;
- external payer checkout pages may validate one payer token.

All anonymous/token routes still need validation, throttling, and redacted logs.

## Shared contracts

Shared request/response contracts live in:

```txt
packages/contracts/
  src/
    api/
    errors/
    pagination/
    ids/
    platform/
```

Rules:

- Zod schemas are the source of truth for route request/response validation.
- Web and Expo mobile import generated/shared types from the same contracts.
- The contracts package must be tested early inside Expo/Metro so shared code does not rely on Node-only modules.
- API route handlers must validate input before calling domain/database code.
- Domain modules may expose business schemas, but route schemas shape API transport.
- Do not leak database row shapes as API response shapes for mixed-sensitive tables.

## Versioning

Use URL path versioning:

```txt
/api/v1/...
```

V1 compatibility rules:

- additive response fields are allowed;
- Lane B RPC/view response shapes follow the same additive-only compatibility rule;
- removing/renaming fields is breaking;
- changing field type is breaking;
- changing enum meaning is breaking;
- new enum values require old-client fallback behavior or a compatibility note;
- mobile clients send `client_platform`, `app_version`, and `build_number` where practical;
- breaking changes require a compatibility window or a future `/api/v2`;
- the normal mobile compatibility window should be at least 30 days or one teacher billing cycle, whichever is longer.

Provider webhooks are not part of `/api/v1`. They should use provider-specific raw-body routes such as `/api/webhooks/...` because signature verification and replay semantics are provider contracts, not first-party client contracts.

Server actions are not URL-versioned. If a server action becomes important to mobile, idempotency, or long-lived compatibility, promote it to Lane C.

## Response envelope

Success responses should use a consistent envelope:

```json
{
  "data": {},
  "meta": {
    "request_id": "req_...",
    "server_time": "2026-05-21T00:00:00Z"
  }
}
```

For list responses:

```json
{
  "data": [],
  "page": {
    "next_cursor": "opaque-or-null",
    "has_more": true
  },
  "meta": {
    "request_id": "req_...",
    "server_time": "2026-05-21T00:00:00Z"
  }
}
```

Use cursor pagination for growing lists. Offset pagination is acceptable only for small admin/internal lists where ordering is stable and performance is proven.

Cursors must be based on stable, immutable columns — typically `(created_at, id)` or pure `id` — so repeated queries with the same cursor return consistent results regardless of concurrent inserts. Do not cursor on mutable columns such as `status` or `updated_at`.

The JSON examples in this document are illustrative. Exact runtime shapes are governed by the shared Zod contracts.

Every request that reaches Bujhchi server code should carry or receive a `request_id`/correlation ID that appears in logs, worker jobs, payment attempts, and support tooling where practical.

## Error envelope

Error responses:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": []
  },
  "meta": {
    "request_id": "req_...",
    "server_time": "2026-05-21T00:00:00Z"
  }
}
```

Rules:

- clients key behavior from `error.code`, not message text;
- messages are safe for user display only when explicitly marked or chosen for product surfaces;
- details must not include raw SQL errors, provider payloads, storage paths, signed URLs, raw prompts, or payment secrets;
- every error response includes `request_id`;
- server logs may include richer context, but only after redaction; fields that must be redacted before logging include: student/teacher names, answer content, email addresses, payment amounts and provider references, provider payloads, storage paths, signed URLs, raw prompt content, mark scheme content, and raw model or AI outputs.

**Failure Taxonomy alignment:**

Every error code below must have a corresponding entry in the relevant Interface Contract's Failure Taxonomy (see `999. Workflow.md`). The Failure Taxonomy entry specifies `caller_fault`, `retryable`, `behavioral_description`, and `do_not_leak` fields. The `do_not_leak` field lists terms that must never appear in error messages, failure summaries, or client-visible responses — this prevents internal structure from leaking through error translation layers. When adding a new error code to any endpoint, add the corresponding Failure Taxonomy entry in the Interface Contract first.

Starting error code families:

| Family | Example codes |
|---|---|
| Auth | `AUTH_REQUIRED`, `TOKEN_INVALID`, `ACCOUNT_SUSPENDED`, `ROLE_NOT_ALLOWED` |
| Validation | `VALIDATION_ERROR`, `INVALID_ID`, `UNSUPPORTED_FILE_TYPE`, `UPLOAD_TOO_LARGE` |
| State | `DEADLINE_PASSED`, `SUBMISSION_LOCKED`, `RESULTS_NOT_READY`, `SHARE_REVOKED` |
| Payment/credits | `PLAN_INACTIVE`, `INSUFFICIENT_CREDITS`, `PAYMENT_PENDING`, `PAYMENT_FAILED`, `FULFILLMENT_PENDING` |
| Upload/files | `UPLOAD_INTENT_NOT_FOUND`, `UPLOAD_INTENT_EXPIRED`, `UPLOAD_NOT_FINALIZED`, `SIGNED_URL_DENIED`, `FILE_NOT_FOUND` |
| Async | `PROCESSING_HELD`, `PROCESSING_FAILED_RETRYABLE`, `PROCESSING_FAILED_NEEDS_ADMIN` |
| Idempotency | `IDEMPOTENCY_CONFLICT` |
| Rate limit/version | `RATE_LIMITED`, `CLIENT_OUTDATED` |
| Server | `INTERNAL_ERROR`, `SERVICE_UNAVAILABLE`, `PROVIDER_UNAVAILABLE` |

## Idempotency

Risky POST-like operations must be idempotent.

Use `Idempotency-Key` for client-initiated risky operations:

- upload-init;
- upload-finalize;
- assignment publish/deliver;
- close assignment delivery (teacher-triggered delivery closure);
- enrollment join;
- payment checkout creation;
- process-now;
- result sharing create/revoke;
- self-practice session creation;
- external payer checkout start.

Rules:

- key should be a client-generated UUID or stable operation UUID;
- key is scoped by authenticated actor or external payer token holder, route group, and relevant resource ID;
- repeated request with same key and same normalized body returns the original result;
- repeated request with same key and different normalized body returns `IDEMPOTENCY_CONFLICT`;
- idempotency records must not store sensitive payloads;
- server-derived idempotency is used for payment webhooks, worker jobs, credit transactions, and fulfillment.

## Rate limiting and abuse response

Rate limits are server-enforced with Redis/Upstash and platform/firewall support where needed.

Risky surfaces:

- login/signup-adjacent flows;
- join-code preview/join;
- upload-init;
- upload-finalize;
- signed URL issuance;
- payment checkout creation;
- process-now triggers (AI grading is computationally expensive and credit-consuming; must prevent double-trigger and credit double-spend);
- external payer token redemption;
- self-practice trial start;
- push token registration spam.

Rate-limit response:

```json
{
  "error": {
    "code": "RATE_LIMITED",
    "message": "Too many attempts. Try again later.",
    "details": {
      "retry_after_seconds": 60
    }
  },
  "meta": {
    "request_id": "req_..."
  }
}
```

Use HTTP `429` and `Retry-After` where practical. Numeric limits are config, not hard-coded contract.

## Server-driven app config

Web and Expo clients need a server-driven app config contract.

App config is a pre-auth Lane C exception. It must be callable before login so older app builds can learn minimum-version, maintenance, and payment-availability state.

It should expose sanitized state such as:

- enabled launch surface flags;
- Practice Papers coming-soon vs active;
- minimum supported app versions by platform;
- recommended update message;
- payment provider availability by platform;
- upload limits and accepted MIME types;
- maintenance/kill-switch states;
- support contact hints;
- polling interval hints.

It must not expose:

- privileged flags;
- internal rollout notes;
- service-role state;
- provider secrets;
- raw storage paths;
- raw pricing experiments not intended for users.

The server/worker must enforce flags. Client config is only a UX hint.

Minimum supported app versions are hard-enforced on state-changing route handlers. When a client is too old, return HTTP `426` or another deliberate product-approved status with `CLIENT_OUTDATED`. The app config route itself should keep responding so old clients know what to do.

## Upload architecture

Use direct-to-Supabase Storage uploads after backend authorization.

Flow:

1. client requests upload intent through `/api/v1`;
2. route verifies actor, workflow state, deadline/lock state, file kind, and rate limit;
3. route returns signed upload details and upload intent ID;
4. client preprocesses and uploads directly to private Storage;
5. client calls finalize with upload intent ID and file metadata;
6. backend verifies metadata, hashes/path ownership, deadline/lock state, and creates/replaces DB metadata;
7. backend enqueues or marks durable processing intent only through RPC/service logic.

Client preprocessing:

- Expo/web should normalize orientation;
- compress/resize images within documented limits;
- preserve enough quality for grading;
- never be trusted as the final validation layer.

Server/worker validation:

- MIME/type;
- size;
- page/image count;
- path prefix against metadata owner IDs;
- hash/metadata;
- deadline and submission lock;
- readability/classification where needed.

Offline/poor-network rules:

- upload intents have expiry;
- finalize is idempotent;
- clients may retry upload/finalize after app backgrounding;
- repeated finalize for the same successful upload returns the existing metadata result;
- replacement before deadline must go through a backend/RPC-owned transition;
- deadline and lock are checked at finalize, not only at upload-init.

If bytes reach Storage but finalize never succeeds, a cleanup job should remove orphaned objects after intent expiry. Cleanup must use metadata/path ownership checks and write enough logs for support investigation.

## Signed URL architecture

Signed URL APIs take row IDs, not raw paths.

Rules:

- route resolves caller role;
- route loads metadata row;
- route verifies ownership/share/delivery authorization;
- route asserts storage path prefix matches metadata owner IDs;
- route enforces file-kind rules;
- route enforces TTL and configurable batch-size caps;
- route returns short-lived signed URL;
- admin evidence URL issuance writes audit logs.

Batch signed URL issuance must reject oversized ID arrays rather than silently truncating.

Shared self-practice teachers may not receive signed URLs for raw self-practice mark scheme files. Self-practice file-kind enforcement must distinguish question paper, answer image, derived feedback artifact, and mark scheme; shared teachers get only the derived result surfaces the student explicitly shared.

## Async status and polling

Clients never call workers directly.

APIs should return durable IDs and explicit status fields for async workflows:

- upload setup/finalize;
- assignment processing;
- payment verification/fulfillment;
- self-practice setup;
- self-practice grading;
- result sharing.

Polling rules:

- use backoff;
- stop at terminal state;
- do not poll heavy teacher analytics at high frequency;
- app config may provide polling hints;
- push notifications can wake clients for result-ready states;
- "held" states are first-class product states, not generic processing.

Common status shape:

```json
{
  "status": "processing",
  "is_terminal": false,
  "next_poll_after_seconds": 10,
  "user_message_key": "RESULTS_PROCESSING"
}
```

`user_message_key` is a stable product key for client copy/localization decisions, not free-form server text.

Terminal states should distinguish:

- completed;
- missed/not submitted;
- held for inactive plan;
- held for insufficient credits;
- failed retryable;
- failed needs admin;
- cancelled/expired;
- revoked.

## Payment API boundary

V1 providers:

| Platform | Provider |
|---|---|
| Web | `sslcommerz` |
| Android Expo app | `sslcommerz` |
| iOS Expo app digital purchases | `apple_iap` |

SSLCOMMERZ is the web/Android aggregator for local rails such as bKash/Nagad. Do not model bKash/Nagad as separate V1 payment providers.

iOS purchase availability must be explicit per product. Student paper-pack IAP is an August 2026 surface. Teacher plan/top-up IAP requires matching Apple SKUs and price-book mapping before the iOS app may expose that purchase UI.

Payment flow:

1. authenticated client creates purchase order/checkout intent through `/api/v1`;
2. route validates product, beneficiary, platform, and provider availability;
3. route creates order/attempt using item snapshot;
4. provider completes payment or returns receipt/webhook;
5. provider adapter verifies payment evidence;
6. common fulfillment path grants plan, credit lot, or paper pack;
7. sanitized receipt/status is returned through a safe surface.

Provider-specific verification/idempotency formulas belong in billing implementation notes, but `14` requires:

- one shared order/attempt/fulfillment model;
- provider adapters for `sslcommerz` and `apple_iap`;
- replay-safe webhook/receipt processing;
- exactly-once fulfillment;
- no provider payload exposure to clients;
- modular provider replacement later without changing product contracts.

SSLCOMMERZ Android flow should use an external browser or Expo WebBrowser flow with an app/deep-link return. The return URL is only a UX signal; the webhook/server verification path is authoritative.

Webhook routes are raw HTTP route handlers, not server actions and not `/api/v1` client routes. They must verify signatures against the exact raw body bytes before parsing, store replay/idempotency evidence, and call the common fulfillment path.

Apple IAP is not treated like a normal client-trusted receipt. The iOS client hands transaction evidence to a Lane C route, the server verifies with Apple through a trusted adapter, and fulfillment is exactly-once. If Apple server notifications are used, they are provider webhook routes with JWS verification.

## Push notifications

Push is part of the API/service boundary for V1, scoped mainly to result-ready and high-value workflow events.

Use Expo push token registration APIs for native Expo apps. Web push is out of V1; web can use polling and in-app notifications.

Minimum API surfaces:

- register/update Expo push token;
- delete/revoke device token;
- record platform/app version/build;
- read/dismiss in-app notification;
- server/worker trigger for result-ready notification.

Device tokens are bound to `auth_user_id`, product role, platform, `device_id` where available, app version, and last-seen timestamp. Token refresh/re-registration must be idempotent.

Initial event classes:

- teacher: batch results ready;
- teacher: batch held for plan/credits;
- student: assignment feedback ready;
- student: self-practice feedback ready after August 2026 launch;
- student/teacher: shared self-practice result event after August 2026 launch.

Push payloads must be sanitized:

- no marks;
- no feedback excerpts;
- no student, teacher, or payer names;
- no storage paths;
- no signed URLs;
- no payment/provider details;
- no raw diagnosis text if it could expose sensitive student data.

Push should deep-link to a screen that fetches fresh authorized data. Push is not the source of truth.

Before dispatch, the server/worker must re-check that the account is active/not suspended and that the target user is still authorized to see the referenced result.

## Admin/support boundary

V1 admin/support is web-only.

Normal support actions should go through admin UI/service tooling.

Manual Supabase Studio/DB operations are emergency fallback only:

- use a runbook;
- prefer predefined repair RPC/SQL;
- record incident/support note;
- preserve ledger/audit rows;
- never silently edit money, credits, refunds, grading outcomes, storage paths, or provider payloads;
- reconcile manual emergency action into `admin_audit_logs` or an equivalent audit trail as soon as possible.

Admin mutation APIs must require actor context and audit-trigger enforcement.

## Workflow surface map

This map is illustrative. It assigns workflow categories to lanes without freezing endpoint names.

| Workflow | Primary lane | Notes |
|---|---|---|
| Auth/login/session | Supabase Auth + Lane C for role bootstrap where needed | Clients authenticate with Supabase directly |
| App config | Lane C | Shared web/Expo config, feature flags, minimum app version |
| Teacher batch/assignment safe reads | Lane B | Sanitized dashboards; no raw student private data |
| Heavy teacher assignment setup | Lane C + Lane E | Web-recommended UX, mobile-capable API |
| Student assignment dashboard | Lane A or B | Lane A only if row/column-safe; otherwise sanitized |
| Student answer upload | Lane C + Storage + Lane E | Upload intent, direct Storage upload, finalize |
| Signed evidence/material URLs | Lane C | Row IDs only; short TTL; rate-limited |
| Deadline close/process now | Lane C + Lane E + Lane F | Clients trigger durable state; worker does processing |
| Class Diagnosis / Full Results / Progress | Lane B | Teacher web/mobile first-class |
| Payment checkout | Lane C + Lane E | SSLCOMMERZ web/Android; Apple IAP iOS only where active |
| Payment webhook/transaction verification | Lane F | Provider adapters, raw webhook routes, exactly-once fulfillment |
| Self-practice setup/grading | Lane C + Lane E + Lane F | August 2026 active surface |
| Result sharing/revocation | Lane C + Lane E | Connected teachers only |
| Push notifications | Lane C + Lane F | Register tokens; worker/server triggers |
| Admin support | Lane C + Lane F | Web-only, audited |

## Testing and release gates

API/service work is not done until:

- route input/output schemas have tests;
- auth/role/suspension behavior is tested;
- RLS tests prove direct reads are safe where allowed;
- Pattern B surfaces prove sensitive columns are absent;
- idempotency behavior is tested for risky POSTs;
- rate-limit response shape is tested for risky surfaces;
- upload retry/finalize behavior is tested;
- orphan Storage cleanup after unfinalized uploads is tested;
- signed URL authorization and TTL behavior is tested;
- payment replay/duplicate fulfillment tests pass;
- SSLCOMMERZ raw-body signature and Android return/deep-link behavior are tested;
- Apple IAP server verification and duplicate transaction handling are tested where active;
- Expo app config, Metro shared-contract compatibility, and minimum-version behavior are tested;
- Expo Supabase refresh-token/session handling is tested;
- push token refresh, suspension checks, and payload redaction are tested;
- admin mutation audit context is tested.

## Decisions to revisit later

Revisit these only after launch evidence:

- tRPC as an optional internal web convenience;
- GraphQL for mobile bandwidth;
- Realtime subscriptions;
- public/partner API;
- separate mobile BFF;
- full API gateway;
- external queue contracts;
- public API documentation.

## Summary stance

Bujhchi's V1 API should be explicit, typed, mobile-ready, and boring.

The core rule:

> Direct Supabase only for simple safe reads; typed HTTP route handlers for shared product workflows; Postgres RPCs for atomic state; service role only for money, grading, worker, admin, and file-risk paths.

This keeps web and Expo mobile aligned without creating a premature public API or hiding critical state transitions inside UI-specific code.
