# Bujhchi — Roles

## Role stance

**Bujhchi V1 should stay focused on the teacher–student loop.**

The first version should have two real external product roles:


1. **Teacher**
2. **Student**

And one internal operating role:

3. **Admin / platform operator**

**Parent / guardian is important to the long-term ecosystem, but should be deferred from the active V1 product** so the first release can prove the core teacher-led assessment loop without adding a third major surface too early.

The design should still preserve clean hooks for adding guardians later.

## Why these roles fit the product

Bujhchi is not trying to become a generic classroom platform. Its launch thesis is narrower:

- teachers adopt because they need a better way to assign work and understand who is weak where;
- students participate through teacher assignments from the July 2026 teacher launch and may pay for independent self-practice from the August 2026 student-practice launch;
- the same assessment data should eventually support a broader ecosystem around the learner.

The role design therefore needs to preserve two truths at once:

1. **Teacher is the launch wedge.**
2. **Student is a durable global identity, not merely a child object inside one teacher account.**

## V1 roles

### 1. Teacher

The teacher is the primary adoption and revenue driver in V1.

Teachers should be able to:

- create and manage batches / classes;
- have students join those batches;
- create assignments once and reuse them across multiple batches;
- upload the relevant question papers and mark schemes for assignments;
- view student results and progress for their own batches;
- inspect where individual students and whole batches are struggling;
- from the August 2026 student-practice launch, recommend full-paper practice to students / batches without making it a teacher-funded assignment;
- pay a platform fee for the tracking system;
- buy assignment-grading capacity based on answer / question volume.

The teacher value proposition is not only faster checking.

It is:

> **Bujhchi lets a teacher with many large batches finally see which student is weak in what, without relying on fragmented manual checking.**

That matters because in the current market, a teacher can often hire a student or assistant to help mark homework. Bujhchi becomes more defensible when it turns the resulting assessment stream into structured, persistent learning intelligence.

### 2. Student

The student is one global account across the whole product.

Students should be able to:

- create a free account;
- join multiple batches from multiple teachers;
- belong to multiple batches even under the same teacher, such as different subjects or revision groups;
- receive and submit teacher assignments for free;
- receive feedback on assigned work after batch processing;
- see a Practice Papers coming-soon surface before the August 2026 student-practice launch;
- from the August 2026 student-practice launch, receive teacher-recommended full-paper practice;
- from the August 2026 student-practice launch, buy self-practice paper packs separately;
- from the August 2026 student-practice launch, practice full past papers independently and receive immediate feedback;
- from the August 2026 student-practice launch, choose whether to share a self-practice result / evidence surface with a connected teacher.

Important student-account principles:

- a student is **not owned by one teacher**;
- the same student account should support teacher-linked work first and independent self-practice once the August 2026 student-practice launch activates;
- after self-practice launches, it is **private by default**;
- if a student wants a teacher to see a self-practice result, the student should explicitly share it.

### 3. Admin / platform operator

Admin is an internal V1 role, needed because money is live from launch.

Admins should be able to handle at least:

- payment issues;
- refunds;
- manual credit / pack adjustments when payment flows fail;
- basic account support and recovery;
- operational troubleshooting where needed.

This role should exist from the beginning so the founder or support operator does not need to edit the database directly for ordinary payment failures.

## Roles intentionally not in V1

### Parent / guardian

Parents are important in this market and likely become a meaningful product role later because they often:

- pay for student products;
- care deeply about progress;
- may manage multiple children;
- may want cross-subject visibility that no single teacher has.

However, **parent / guardian should not be an active V1 role** because the first product must stay focused on proving the teacher–student loop.

Adding parents properly would require:

- a third onboarding flow;
- guardian-link permissions;
- multi-child management;
- a parent-facing progress view;
- guardian-specific payment management and purchase history.

Those are worthwhile later, but they add substantial scope before the core wedge is proven.

### Parent / guardian as payer — August 2026 student-practice launch

Even though parent / guardian is not an active V1 role, the product should assume that a parent may often be the real payer for student self-practice.

The August 2026 student-practice launch should therefore support a **payer ≠ user** flow for student purchases:

- the student initiates the self-practice purchase;
- an external payer such as a parent can complete the payment;
- the purchased paper pack lands on the student's account.

This should be handled as a payment-flow decision, not by introducing a full parent account in V1.

### Guardian-ready design decisions to preserve now

Even though parents are deferred, V1 should avoid choices that make them painful to add later.

Preserve these assumptions in the data model and product thinking:

- students are global accounts, not nested under teachers;
- guardian should eventually be a separate account type;
- one guardian may later manage multiple students;
- guardian access should be **opt-in and student-approved**, not automatic;
- guardian views should eventually be able to span the student's broader learning history, unlike teacher views;
- student-paid practice packs may later need to be purchasable by a guardian on the student's behalf.

### Teaching assistant / assistant marker

Do not include a TA role in V1.

TAs exist in the current ecosystem, but Bujhchi is not trying to digitize the TA workflow. It is trying to replace its weakest limitation: human checking without durable learning visibility.

Adding TA roles too early would pull the product toward a Gradescope-like system rather than the differentiated Bujhchi thesis.

### Dedicated reviewer / human grading operator

Do not include a separate reviewer role in V1.

Assignments are low-stakes enough that the product should not depend on routine teacher review, and the grading system should instead be good enough that uncertain cases are rare.

Teachers may still inspect results when needed, but assignment-grade override is not part of the V1 product stance. If Bujhchi later adds higher-stakes mock workflows, those may need their own review / override model.

### Coaching-center / school / institution admin

Do not include an institution role in V1.

In the launch market, the real buyer is usually the individual tutor / teacher, even if they teach inside a coaching center. Coaching centers are not yet the primary unit of product adoption or billing.

### Multi-role user account

Do not support one account acting as both teacher and student in V1.

If an unusual real person needs both, they can use separate accounts. Keeping teacher and student accounts distinct makes onboarding, pricing, permissions, and product surfaces much simpler.

## Core V1 entities implied by the role design

### Teacher-owned

- **Teacher**
- **Assignment**
- **Assignment question** (extracted and teacher-confirmed question structure; this is a separate child entity of Assignment. The source question-paper and mark-scheme files are stored on the Assignment, but the extracted question rows — including subpart structure, max marks, and teacher corrections — are distinct records owned by the teacher.)
- **Practice recommendation** (teacher-created, student-visible; teacher owns and can delete it; student can only read and dismiss it; it does not consume teacher credits or impose any obligation on the student)

### Student-owned

- **Student**
- **Self-practice session** (one student-owned full-paper practice session)
- **Self-practice answer** (one graded answer within a session)

### Shared / relational

- **Batch / class**
- **Enrollment**
- **AssignmentDelivery**
- **Submission**
- **Shared self-practice result**

## Key relationship rules

### Teacher ↔ Batch

- one teacher can own many batches;
- a batch belongs to one teacher;
- batches are first-class because they are the teacher's real operating unit.

### Student ↔ Batch

- one student can join many batches;
- one batch contains many students;
- the same student may appear in multiple batches under the same teacher.

### Teacher ↔ Assignment

- one teacher owns many assignments;
- one assignment can be reused across multiple batches;
- the batch is the delivery context, not the assignment owner.

### Student ↔ Self-practice

- self-practice belongs to the student;
- it is private by default;
- the student may selectively share a result / evidence surface with a **connected teacher**. **Connected teacher rule (inline canonical, identical to doc 11 `result_shares` section):** the student must have at least one `enrollments` row in a batch owned by that teacher where `joined_at IS NOT NULL` — meaning the enrollment reached `active` at least once. `enrollments.status` does not need to be `active` at share time; past activation is sufficient. `requested` and `rejected` enrollments (no `joined_at`) do not qualify. This rule is enforced at insert time on `result_shares` via a security-definer RPC that performs the enrollment lookup, not by client-side validation. Students cannot share with arbitrary teacher accounts;
- raw self-practice mark scheme files are not shared with teachers in V1.

## Permission boundaries

### Teacher visibility

Teachers may see:

- connected student names inside their own batches;
- assignment performance from their own batches, including individual submission answers and uploaded images;
- batch-level and student-level weak-point tracking generated from their own assignments;
- self-practice results only when a student explicitly shares them with that connected teacher.

Teachers may **not** see:

- student email, phone, trial usage, payment state, or global account metadata — these are column-level protections on the student profile, not just row-level filtering;
- the student's performance in another teacher's batches, even if the same student appears in both teachers' batches;
- private self-practice that the student has not shared.

A teacher's access to batch content is independent of that teacher's own account status. However, a suspended teacher cannot publish new assignments or trigger new processing — they retain read access to historical results only.

Teachers should also be able to inspect individual assignment results when needed.

Routine assignment-grade overrides are **not** part of the V1 product stance:

- assignments are low-stakes practice;
- the system should be good enough that teacher review is exceptional rather than expected;
- if Bujhchi later adds higher-stakes mock-exam workflows, those may need a separate review / override model designed for that context.

### Student visibility

Students may see:

- their own assignment results and uploaded answer images, regardless of the teacher's current account status — a lapsed teacher plan does not revoke a student's access to their own historical submission data;
- their own self-practice history;
- their own feedback and weak points;
- which teachers, if any, they have shared a self-practice result with.

If a student can share a self-practice result with a connected teacher, they should also be able to revoke that sharing later.

Students cannot remove themselves from a teacher batch in V1. Batch roster changes such as accept, reject, or mark-left are teacher-controlled so historical assignment access and teacher progress records stay explicit.

**Enrollment state and access:**

- `pending` enrollment: student has no access to batch assignments or content until the teacher accepts.
- `active` enrollment: full access to assignments in that batch.
- `left` enrollment (student-initiated departure): student retains read-only access to their own historical submissions in that batch but receives no new assignments. The voluntary nature of the departure means the student keeps access to their own past work.
- `removed` enrollment (teacher-initiated removal): student retains read-only access to their own historical submissions by default, but the teacher may flag the removal as `with_access_revoked = true` when removing the student. In that case the student loses read access to submissions in that batch from the moment of removal. This option exists for cases such as documented academic dishonesty where the teacher has cause to revoke access; it is not the default. The flag and the timestamp of removal are recorded on the enrollment row for auditability.

### Admin visibility

Admin operations require service-role database access, which bypasses RLS. This creates two non-negotiable implementation rules:

1. **Service-role keys must never reach a client.** Service-role credentials must not appear in any browser bundle, mobile bundle, client environment variable, analytics payload, or log line visible to the client. The admin interface — whether web or otherwise — must call server-side route handlers or edge functions that hold the service-role key server-side and authenticate the admin user via session before issuing privileged queries. Direct browser-to-database calls using a service-role key are prohibited, including in the admin surface.

2. **Admin authorization is a separate check on top of session authentication.** Server-side admin endpoints must verify both that the session is valid *and* that the session belongs to an `admin_users` row with `status = 'active'` before issuing any service-role query. Session validity alone does not grant admin access.

Admins can technically read any row through the database, but the admin interface should be limited to the surfaces that correspond to the operational access listed above.

Every admin mutation — manual credit grant, refund, account recovery, pack adjustment — must write a corresponding record to `admin_audit_logs` in the same transaction. High-risk admin actions must fail closed if the actor context is missing rather than proceeding silently.

Admin should not be able to read raw AI grading payloads, provider confidence scores, or student mark-scheme files through the product interface. Those are accessible at the database level if needed for incident response, but the admin surface should not expose them routinely.

### Admin product UI specification (V1)

The admin product surface is a web-only UI inside `apps/web` under an `/admin` route, gated by `private.is_admin()` plus an active `admin_users.status = 'active'` row. Surfaces required before the July 23, 2026 teacher launch:

1. **Account lookup** — find a teacher or student by email, phone, or ID. Shows profile (sanitized — no JWT, no raw `auth.users` row), account status, current plan/credits (for teachers), pack balances and trial status (for students).
2. **Purchase support** — find a purchase by order ID, beneficiary email, or provider transaction ID. Shows order, attempts, fulfillment, refund history. Provides: "Issue manual refund" (within eligibility window), "Grant credits" (audited, creates a new `credit_lots` row with `origin = 'admin_granted'`), "Grant paper pack" (audited, August 15, 2026 only, creates a new `paper_packs` row), "Retry fulfillment" (idempotent: reuses the existing `fulfillments` row keyed by `purchase_order_id` and re-runs only the grant step using the order's frozen `item_snapshot`; if the row's `status = 'fulfilled'` already, the action is a no-op that returns the current state; never creates a second `fulfillments` row or a duplicate benefit).
3. **Processing support** — find a `batch_processing_runs` row by ID or assignment delivery. Shows status, retry count, last error, related submissions/answer counts. Provides: "Retry processing" (admin-triggered, bypasses automatic retry cap, audited), "Regenerate Class Diagnosis" (creates a new snapshot, audited).
4. **Account suspension** — set `teachers.account_status` or `students.account_status` to `suspended` / `active`. Audited. Suspended accounts immediately lose access to sensitive surfaces because product helper functions (`private.current_teacher_id`, `private.current_student_id`) check `account_status = 'active'`. They also lose signed-URL issuance, file upload init, payment/order creation, RPC writes, and any view/RPC routed through those helpers.

   Surfaces that read `auth.uid()` directly without going through a product helper (notably the `notifications` self-policy) are NOT automatically gated by suspension. Two complementary mitigations are required before launch:

   a. **RLS hardening (preferred):** route the `notifications` self-policy and any other direct-`auth.uid()` policy through a `private.current_active_auth_uid()` helper that returns `NULL` for suspended users. The doc 12 RLS spec must be updated accordingly before the July 23, 2026 teacher launch.

   b. **Session invalidation (defense in depth):** the suspension RPC commits the DB `account_status = 'suspended'` change in one Postgres transaction, then enqueues a `worker_jobs` row in the same transaction with `job_type = 'invalidate_user_sessions'`. A worker handler calls Supabase Auth admin session-invalidation (an HTTP API, not a SQL operation, so it cannot be inside the DB transaction itself) with retry/backoff. Failure to invalidate is logged for admin reconciliation but does not roll back the suspension.

   With (a) in place, suspended access is blocked at the policy layer regardless of JWT validity. With (b) in place, JWTs are also invalidated server-side within seconds. The combination bounds the residual access window to a few seconds for non-sensitive surfaces and zero for sensitive ones.
5. **Audit log viewer** — browse `admin_audit_logs` by actor admin, target entity, action type, time range. Read-only.
6. **Webhook replay** — for a failed `payment_webhook_events` row, re-run the processing path. Audited. Distinct from "Retry fulfillment" because webhook replay reprocesses the provider payload; fulfillment retry uses the already-validated payment attempt.

Surfaces explicitly NOT in the V1 admin UI:

- raw `payment_attempts.provider_response` JSONB (accessible only via database / restricted support tooling with secondary approval);
- raw `grade_results.raw_model_output` (database-only);
- raw `ai_provider_calls.error_message` / payload details (database-only);
- raw mark scheme file viewing or download (database-only emergency access);
- bulk export of any teacher or student data (deferred);
- direct table editing (all mutations go through audited RPCs).

Every mutation surface above must:

- write an `admin_audit_logs` row in the same transaction as the mutation;
- record the admin's `auth_user_id`, action type, target entity, and a structured `metadata` payload;
- fail closed if `is_admin()` is false or actor context is missing;
- show the admin a "this action is audited" confirmation before commit for irreversible operations (refunds, suspensions, credit grants).

The admin UI is built in `apps/web`. There is no separate `apps/admin` deployment in V1.

## Payment ownership in V1

### Teacher-side economics

Teachers pay for:

- the platform / tracking layer;
- assignment grading capacity.

Teacher-assigned work is free to students.

### Student-side economics — August 2026 student-practice launch

Students pay for:

- independent self-practice paper packs.

The student-facing unit should remain simple and legible, such as bundles of full papers rather than abstract credits.

## Product consequence

The V1 roles are intentionally lean, but not simplistic.

Bujhchi should launch as:

> **a teacher-led assessment product where teachers run batches and gain durable student intelligence, while students keep one global account that can support both classroom assignments and independent practice over time.**

That gives the product a focused first loop now, while preserving the path toward the larger ecosystem later.

## Open questions to revisit later

1. When should parent / guardian become an active product role?
2. Should student self-practice sharing later support recurring teacher visibility, or remain per-paper / per-result only?
3. When mock exams are added more seriously, should teacher-side scanning require any new operational role or remain inside the teacher workflow?
4. When should teacher-side progress add rolled-up per-student views across all batches taught by the same teacher, beyond the V1 per-batch view?
5. At what scale does Bujhchi need richer internal admin roles rather than one broad operator role?
6. What should happen to a teacher's batches and assignments if that teacher leaves the platform? **V1 stance:** teacher accounts should be suspended (not deleted) to preserve student submission history. Students in that teacher's batches retain read-only access to their own historical results. Hard deletion of teacher accounts is an admin-only action and should require explicit confirmation that no live student submissions exist.
7. How should Bujhchi prevent or resolve duplicate student identities while preserving the promise of one global student account?
8. If mock exams are added later, what separate review / override permissions should exist for that higher-stakes workflow?
