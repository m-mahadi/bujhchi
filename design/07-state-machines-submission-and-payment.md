# Bujhchi — State Machines: Submission and Payment

## Purpose of this note

This note defines the two V1 state machines that are most important to get right early:

1. **Teacher-assignment submission**
2. **Payment / purchase fulfillment**

It is intentionally limited to those two areas.

It does **not** yet define:

- self-practice retries in detail;
- assignment-delivery lifecycle beyond the V1 synchronization rules below;
- notification state machines;
- refund operations beyond the minimum payment implication;
- mock-exam review flows.


## Release staging note

For the July 23, 2026 teacher beta, the active payment state machine only needs to support:

- teacher plan purchase / renewal;
- teacher credit top-up;
- fulfillment of TeacherPlanPeriod and CreditLot.

Student PaperPack purchase, parent / external payer links, QR checkout, and Apple IAP handling are part of the August 15, 2026 student-practice launch. They remain designed here so the payment model does not need to be reinvented, but they do not need to be active in July 2026.

## What a state machine means here

A state machine is a way to describe:

- what state an object is currently in;
- what events are allowed next;
- which transitions are legal;
- what terminal states exist.

For Bujhchi, that matters because the system must behave predictably when:

- students work before a deadline;
- assignments close;
- teachers lack credits or an active plan;
- payments succeed, fail, retry, expire, or fulfill late.

## Part 1 — Teacher-assignment submission

## Product stance

Teacher assignments in V1 are:

- low-stakes practice;
- completed question by question using handwritten photo uploads;
- formally submitted by the student;
- forgiving if a student forgets the final submit button;
- processed after the deadline, not live.

The student should understand:

> **“I can work on my answers, submit when done, reopen before the deadline if I need to change something, and after the deadline Bujhchi grades whatever final work exists.”**

## Core submission objects involved

### Submission

One student's overall work for one assignment delivery.

### AnswerUpload

One logical handwritten answer submission for one assigned full question.

It may contain multiple image files when a long answer spans more than one page.

### BatchProcessingRun

One attempt to process one classroom batch after the deadline.

The submission state machine belongs mainly to **Submission**, while per-answer grading outcomes belong to **AnswerUpload / GradeResult**, and post-deadline affordability belongs to **BatchProcessingRun**.

## Submission states

Schema representation note:

- The long-lived `submissions.status` values are `not_started`, `in_progress`, `submitted`, `locked_for_processing`, `results_ready`, and `missed_not_submitted`.
- `reopened` is a transition/product marker. In the schema it returns the row to `in_progress` and is tracked by `reopen_count` and `last_reopened_at`.
- `auto_submitted_at_deadline` is also a transition marker. In the schema it is tracked by `auto_submitted_at`, then the row moves to `locked_for_processing`.

### 1. `not_started`

The student has opened the assignment but has not yet uploaded any answer.

If the deadline arrives while the submission is still in this state, the student is treated as having **not done / not submitted** the assignment.

A student who never opens the assignment at all produces the same teacher-facing **missed / not submitted** outcome, derived from Enrollment plus the absence of final submission activity.

### 2. `in_progress`

The student has uploaded at least one answer and is still editing before the deadline.

### 3. `submitted`

The student has pressed **Submit assignment**.

Important rule:

- this is the student's explicit declaration that the current answers are ready;
- the assignment may still be reopened before the deadline.

### 4. `reopened`

The student previously submitted, then chose **Resubmit / edit submission** before the deadline.

During this edit phase:

- answers may be replaced;
- answers may be deleted;
- the student is expected to press **Submit assignment** again when done.

If they forget, Bujhchi will still auto-submit the final work at the deadline.

### 5. `auto_submitted_at_deadline`

The deadline arrives while the student has some work present but is not currently in `submitted`.

This includes:

- `in_progress`;
- `reopened`.

Bujhchi automatically freezes the answers that exist at the deadline.

### 6. `locked_for_processing`

The deadline has passed and the student's final answer set is frozen for downstream grading.

At this point:

- answered questions are eligible for grading;
- unanswered questions are retained as blank / unattempted;
- the student can no longer edit or resubmit in V1.

### 7. `results_ready`

All answer-level outcomes relevant to this submission are available to show the student.

This may include a mix of:

- graded answers;
- blank answers auto-scored `0`;
- unreadable / unscorable answers.

### 8. `missed_not_submitted`

The deadline arrived and the student had uploaded no work at all.

This is not converted into an invented all-blank submission. It should be surfaced to the teacher as:

- did not do assignment;
- not submitted;
- or equivalent product language.

This is a terminal teacher-facing outcome for that assignment delivery; it does not proceed into grading or `results_ready`.

## Submission transitions

```mermaid
stateDiagram-v2
    [*] --> not_started
    not_started --> in_progress: first answer uploaded
    not_started --> missed_not_submitted: deadline arrives with no work
    in_progress --> submitted: student presses submit
    submitted --> in_progress: student resubmits/edits before deadline (reopen_count++)
    in_progress --> submitted: student presses submit again
    in_progress --> locked_for_processing: deadline with work present (auto_submitted_at set)
    in_progress --> missed_not_submitted: deadline arrives with all answers deleted
    submitted --> locked_for_processing: deadline arrives
    locked_for_processing --> results_ready: processing outcomes available
    missed_not_submitted --> [*]
    results_ready --> [*]
```

## Important submission rules

### Explicit submit exists

There is a real **Submit assignment** action.

Students should not feel that silent background autosave is the same thing as handing work in.

### Auto-submit is a safety net, not the main interaction

If a student forgets to submit but has work present at the deadline, Bujhchi submits what exists.

This avoids throwing away real student work because of one missed button press.

`auto_submitted_at_deadline` is a recorded transition marker, not a long-lived resting state. It should immediately continue into `locked_for_processing`.

The database should not store `status = 'auto_submitted_at_deadline'`; it should set `auto_submitted_at` and then store `status = 'locked_for_processing'`.

If a student has reopened and deleted all their uploaded answers, no work remains at the deadline. That submission must transition to `missed_not_submitted`, not `locked_for_processing`. "Work present" means at least one non-deleted `answer_uploads` row exists for this submission.

**Race condition guard:** The deadline-close job (`close_assignment_delivery`) and the student-initiated submit action must both acquire a `SELECT FOR UPDATE` lock on the `submissions` row before reading status and writing the new state. Without this lock, a submit that arrives in the same millisecond as the deadline-close job can produce an undefined final state. The RPC that closes submissions must iterate rows with `FOR UPDATE` and the student submit RPC must also lock the submission row before transitioning it.

### Reopening is explicit

After a student has submitted, they do **not** silently mutate the official submission in place.

They choose **Resubmit / edit submission**, which moves the submission back into an editable state.

The database should not store `status = 'reopened'`; it should store `status = 'in_progress'` with `reopen_count` incremented and `last_reopened_at` set.

This allows:

- replacing an answer;
- deleting an answer;
- re-submitting when finished.

There is no V1 cap on how many times a student may reopen before the deadline. The deadline is the only forcing function.

### Blank questions

At deadline:

- unanswered questions remain part of the final submission as **blank / unattempted**;
- they receive automatic `0`;
- they do **not** consume teacher grading credits because no AI check occurs.

Blank / unattempted must remain distinct from:

- attempted and incorrect;
- unreadable / unscorable.

That distinction matters for tracking.

If a student never uploads any answer at all, that is **not** a blank submission. It is a missed / not-submitted assignment.

### Unreadable answers

If an uploaded answer cannot be graded after the normal internal attempt:

- that individual answer becomes **unreadable / unscorable**;
- the rest of the classroom batch continues processing;
- the student sees that no grade could be produced for that answer;
- there is **no resubmission path after the deadline** in V1;
- the teacher still spends the relevant credit because Bujhchi incurred the AI check cost.

This applies to **input-side unreadable** outcomes such as blurry, cropped, wrong, or genuinely unreadable submitted answer images.

It does **not** apply to **system-side failures** such as infrastructure or model-processing errors before Bujhchi produces a real verdict. Those should not consume a teacher credit, or the credit should be restored automatically.

A submission with one or more unreadable answers still reaches `results_ready` once all other answers are graded and the `unreadable / unscorable` verdict is recorded for the affected answers. `unreadable / unscorable` is a terminal grade-result state for that individual answer; it does not block the submission from reaching `results_ready`.

### No post-deadline student retry in assignment V1

Teacher assignments are closed after the deadline.

If Bujhchi later allows limited retries, that belongs more naturally to:

- student self-practice;
- or future higher-touch workflows.

It is not part of assignment V1.

## Batch-level processing overlay

Submission finalization and batch processing are related but not the same thing.

At the deadline, Bujhchi first freezes student submissions. Then, for each classroom batch, it decides whether the batch can actually be processed.

### Batch processing states relevant to V1

#### `ready_to_evaluate`

Deadline has passed and final submissions are frozen.

The transition from `ready_to_evaluate` to `processing` must verify that every submission in this batch is in `locked_for_processing` or `missed_not_submitted` before the processing run begins. If the `close_assignment_delivery` job is still running (large batch, slow lock sweep), the batch must remain in `ready_to_evaluate` until the sweep is confirmed complete. Starting the processing run while any submission is still `in_progress` or `submitted` is a correctness violation.

#### `held_inactive_plan`

The teacher plan is inactive when processing would otherwise begin.

Rules:

- all student work remains preserved;
- no grading runs;
- after renewal, the teacher may manually press **Process now**.

#### `held_insufficient_credits`

The teacher does not have enough credits to process the whole classroom batch.

Rules:

- Bujhchi does not partially grade only some students inside the same batch;
- teacher may top up;
- after top-up, teacher manually presses **Process now**;
- no automatic resume after payment in V1.

#### `processing`

The full classroom batch is actively being graded.

#### `completed`

The classroom batch finished processing.

Some individual answers may still be unreadable / unscorable.

#### `failed_system_error`

The classroom batch could not complete because of a system failure unrelated to:

- teacher plan state;
- teacher credit state;
- individual unreadable answers.

This state is retriable and should not be confused with a student-facing grading result.

After a configurable maximum retry count (tracked in `batch_processing_runs.retry_count`), the batch must stop auto-retrying and remain in `failed_system_error` awaiting an explicit admin or service operator retry. Admin-triggered retries bypass the automatic counter. This prevents infinite retry loops from masking a persistent infrastructure failure.

## Batch processing transitions

```mermaid
stateDiagram-v2
    [*] --> ready_to_evaluate: deadline closes
    ready_to_evaluate --> held_inactive_plan: teacher plan inactive
    ready_to_evaluate --> held_insufficient_credits: active plan but balance too low
    ready_to_evaluate --> processing: active plan + enough credits
    held_inactive_plan --> ready_to_evaluate: teacher renews and presses process now
    held_insufficient_credits --> ready_to_evaluate: teacher tops up and presses process now
    processing --> completed: batch processing finishes
    processing --> failed_system_error: batch-level system failure
    failed_system_error --> processing: retry
```

If both hold reasons are true at once, `held_inactive_plan` takes precedence because no processing may occur without an active plan even if enough credits exist.

Held batches do not auto-resume in V1, but the product must keep the required teacher action difficult to miss:

- persistent dashboard banner;
- unresolved in-app notification;
- post-top-up success prompt with **Process now** when a held batch has become affordable.

## Assignment delivery status overlay

`assignment_deliveries.status` is the teacher-facing aggregate state for one assignment delivered to one batch. It must not drift from the latest active `batch_processing_runs` row.

V1 delivery states:

- `draft` — delivery is being prepared and is not visible as active work.
- `published` — students can see and work on the assignment before the deadline.
- `closed` — deadline has passed and submissions are frozen, but processing has not started.
- `held` — the latest active processing run is held because the teacher plan is inactive or credits are insufficient.
- `processing` — grading/aggregation work is underway.
- `completed` — results and Class Diagnosis are ready.
- `failed` — batch-level system failure requires service/admin retry.

Delivery transitions:

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> published: teacher publishes delivery
    published --> closed: deadline closes
    closed --> held: latest run held for plan/credits
    closed --> processing: latest run starts
    held --> processing: teacher resolves hold and presses process now
    processing --> completed: run completes and results release
    processing --> failed: batch-level system failure
    failed --> processing: service/admin retry
```

Synchronization rule:

- When the latest active `batch_processing_runs.status` moves into a held state, update the owning `assignment_deliveries.status = 'held'` in the same service transaction.
- When that run moves out of a held state and into processing, update the delivery to `processing` in the same transaction.
- When processing completes, update the delivery to `completed` only after result release and Class Diagnosis snapshot generation are durable.
- Do not let teacher-facing delivery status be updated by client-side application code alone.

**Delivery `held → processing` and the batch machine:** The delivery diagram shows a direct `held → processing` edge, but the batch machine passes through `ready_to_evaluate` first (where the plan-active and credits-sufficient check is re-run). These are the same path at different granularities. The `held → processing` transition in the delivery machine must re-validate plan status and credit sufficiency before advancing the batch run, exactly as `ready_to_evaluate → processing` does in the batch machine. Skipping the re-check at this step is a correctness violation — the teacher's plan or credit balance may have changed between the original hold and the "Process now" press.

**Concurrent held-batch release — locking requirement:** When a teacher has multiple held batches and presses "Process now" on more than one in quick succession (or when an automated post-top-up trigger releases multiple at once), the re-validation check above is not safe under concurrency without explicit locking. Two batch-release transactions can both read the credit balance, both pass the sufficiency check, and both deduct — leaving the teacher's balance negative.

The held-release RPC must therefore:

1. Acquire `SELECT FOR UPDATE` on the teacher's credit balance / wallet row before reading available credits;
2. Within the same transaction, re-validate plan status, re-validate that the required credit amount fits within the locked balance, deduct from the appropriate FIFO credit lots, and advance the batch run state to `processing`;
3. Commit the transaction. The lock releases on commit; any concurrent release transaction sees the post-deduction balance and must either succeed against the remaining credits or transition the batch back to `held_insufficient_credits` with the freshly observed balance.

The lock scope is the credit balance row, not the batch row, because the contention is over the shared credit pool. This is the same locking pattern used for normal `ready_to_evaluate → processing` credit consumption — held-release must not take a shortcut.

Enforcement:

- batch-run transitions should go through service-owned RPC/functions, not ad hoc table updates;
- those functions should lock the `assignment_deliveries` row and the latest active `batch_processing_runs` row together;
- a database trigger or invariant check should reject direct updates that would leave the delivery status inconsistent with the latest active run status;
- tests must cover held-to-processing, processing-to-completed, and failed-to-retry paths.

## Publish-time credit behavior

Bujhchi should **not** block assignment publishing merely because the teacher lacks enough credits for the estimated maximum usage.

At publish time:

- show the estimated maximum answer-check usage;
- show current available credits;
- show any possible shortfall clearly;
- allow publishing anyway.

At deadline:

- compute actual submitted answer checks;
- process if the teacher can afford the actual amount;
- otherwise hold the classroom batch for credits.

This avoids forcing teachers to pre-fund non-submitting students while still preventing unpaid grading.

## Part 2 — Payment / purchase fulfillment

## Product stance

Bujhchi V1 has multiple purchase types but one underlying payment model:

- teacher 30-day plan;
- teacher top-up credits;
- student paper pack.

The payment system should therefore separate:

1. **what the user is trying to buy**;
2. **how a specific payment attempt proceeds**;
3. **whether the purchased benefit has been fulfilled yet**.

The right product model is:

> **one common payment flow, different fulfillment outputs.**

## Core payment objects

### PurchaseOrder

Represents the intent to buy something.

Examples:

- teacher buys a 30-day plan;
- teacher buys 1,500 top-up credits;
- student buys a 5-paper pack.

Important fields:

- beneficiary account;
- purchase type;
- immutable item / amount snapshot, including at minimum `price_book_version`, product code, purchase channel, list price, discount, net amount, currency, and fulfillment-specific fields as defined in `11-database-schema.md` under `purchase_orders`;
- created time;
- expiry time;
- optional share token for student-to-parent payment flow;
- current order state;
- fulfillment state.

### PaymentAttempt

Represents one concrete try with one provider.

Examples:

- one SSLCOMMERZ checkout try;
- one Apple IAP purchase attempt.

Important rule:

- one order may have many attempts;
- each SSLCOMMERZ attempt must use its own unique gateway transaction identifier.

### Fulfillment

Represents the actual delivery of the thing bought:

- TeacherPlanPeriod granted;
- CreditLot granted;
- PaperPack granted.

Payment success and fulfillment success are related but not identical.

## Channel stance

### Web

Web is the main commerce surface. In July 2026 this mainly means teacher plans and top-ups; in August 2026 it also means student paper packs.

For August 2026 student purchases, web supports:

- same-device payment;
- 24-hour shareable payment link;
- QR code to the same shareable payment page;
- payer different from beneficiary, such as parent paying for student.

### Native iOS

Native iOS may still exist for product reasons such as using VisionKit, but student purchase handling is part of the August 2026 student-practice launch rather than the July 2026 teacher beta.

Inside the iOS app:

- external payment links / QR are not shown;
- if packs are sold in-app, they use Apple IAP;
- students may still access paper packs bought elsewhere after logging into the same account.

Outside the app:

- web marketing and web checkout may promote bKash / SSLCOMMERZ normally.

The account-level entitlement is shared across platforms even when the payment provider differs.

## PurchaseOrder states

### 1. `pending`

The order exists, is unpaid, and may accept payment attempts.

### 2. `paid`

At least one payment attempt has been successfully validated.

The order is financially paid, but fulfillment may still be pending.

### 3. `expired`

The order reached its expiry before a successful payment.

Rules:

- no new payment attempts may be created;
- the old link / QR leads to an expired page;
- the user must create a new order.

### 4. `cancelled`

The order was intentionally abandoned or replaced before payment.

A user (student or teacher) may cancel an explicitly created order. Creating a new order for the same product type and beneficiary should automatically void any existing `pending` orders for that same product (auto-cancel), so the user cannot accidentally fulfill an old order after starting a new checkout. Admin may also cancel an order stuck in `pending` beyond the normal expiry window. A `paid` order cannot be cancelled — only `refunded`.

### 5. `refunded`

The order was manually refunded by Admin under the V1 refund rules.

This is not part of the ordinary user flow, but it should exist for accurate payment history.

## PaymentAttempt states

### 1. `initiated`

A concrete attempt has been created, but no final gateway result is known yet.

### 2. `pending_gateway`

The user has been sent to the provider / checkout session and the attempt is awaiting outcome.

### 3. `succeeded`

The provider reports success and Bujhchi has validated it.

### 4. `failed`

The provider returns a definitive failure.

### 5. `cancelled`

The payer abandons or cancels the attempt.

### 6. `expired`

The attempt itself expires before completion.

### 7. `superseded`

Another attempt on the same order succeeded first, so this attempt can no longer fulfill the order.

## Fulfillment states

### 1. `not_started`

No successful payment yet.

This is a conceptual pre-row state. In the schema, no `fulfillments` row exists until the order is paid; real fulfillment row statuses begin at `pending_fulfillment`.

### 2. `pending_fulfillment`

Money has been confirmed, but the benefit has not yet been granted successfully.

The user-facing message should be honest:

> “Payment received. We are activating your purchase now.”

### 3. `fulfilled`

The purchased benefit has been granted.

### 4. `failed_needs_admin`

Automatic fulfillment still failed after retrying and needs operator intervention.

### 5. `revoked`

The benefit had previously been fulfilled, then was withdrawn because Admin approved a valid manual refund before meaningful use occurred.

## Payment state sketch

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> paid: first validated successful attempt
    pending --> expired: order expiry reached unpaid
    pending --> cancelled: user abandons/replaces order
    paid --> refunded: admin approves manual refund
```

```mermaid
stateDiagram-v2
    [*] --> initiated
    initiated --> pending_gateway: user redirected to provider / checkout session opened
    initiated --> cancelled
    initiated --> expired
    pending_gateway --> succeeded
    pending_gateway --> failed
    pending_gateway --> cancelled
    pending_gateway --> expired
    pending_gateway --> superseded: another attempt on this order succeeded
```

```mermaid
stateDiagram-v2
    [*] --> not_started
    not_started --> pending_fulfillment: order becomes paid
    pending_fulfillment --> fulfilled: benefit granted
    pending_fulfillment --> failed_needs_admin: retries exhausted
    failed_needs_admin --> fulfilled: admin resolves and grants benefit
    fulfilled --> revoked: order manually refunded before meaningful use
```

## Payment rules

### One order, many attempts

If a payment fails or is cancelled:

- the same unexpired order remains alive;
- the user may retry;
- Bujhchi creates a new PaymentAttempt;
- each gateway attempt receives a new provider transaction ID.

### Orders are immutable once checkout begins

The order should snapshot:

- product type;
- quantity;
- amount;
- discount;
- beneficiary.

If the buyer wants a different product, create a new order.

### Fulfillment must be idempotent

If multiple provider callbacks arrive:

- Bujhchi must grant the benefit exactly once;
- duplicate callbacks must not create duplicate credits, duplicate paper packs, or duplicate plan periods.

A validated successful `PaymentAttempt` is what moves its `PurchaseOrder` from `pending` to `paid`.

The successful attempt that won the order must be recorded. If another attempt later reports success for the same order, the system should:

- mark the later attempt as `superseded` if it is still `pending_gateway`; avoid granting any second benefit;
- preserve enough provider evidence for support to decide whether a provider-side refund is needed.

`superseded` can only be set from `pending_gateway`. A `succeeded` attempt cannot be marked `superseded` after the fact. If a provider webhook reports success for an attempt that the system has already recorded as `succeeded`, or if two separate attempts both reach `succeeded`, do not silently reconcile — escalate to admin review. This condition may indicate a provider-side double charge that requires a provider-level refund investigation.

### Webhook replay and reconciliation

Webhook delivery can be duplicated, delayed, or arrive out of order.

Rules:

- verify provider signature / validation before mutating order or entitlement state;
- derive a provider-specific idempotency key before processing fulfillment;
- insert or upsert the webhook event under a unique `(provider, idempotency_key)` constraint;
- return success for already-processed duplicates without running fulfillment again;
- keep failed processing events visible for retry / admin repair;
- make webhook replay tests part of the July 2026 payment gate.

The replay path should be able to re-run safely from stored provider references and local rows. It must not require hand-editing balances or fulfillment targets.

### Shareable payment link expiry

Student-to-parent web payment links expire after:

> **24 hours**

After expiry:

- the old link and QR are no longer payable;
- a fresh order / fresh link is required.

### Receipt experience after success

After a successful payment, Bujhchi should show a receipt-slip experience:

- same core visual language across teacher plan, teacher top-up, and student paper-pack purchases;
- animated "issued receipt" / "tear off" delight;
- followed by the appropriate unlocked benefit.

The user-facing receipt shows purchase summary fields only (product, amount, date, last-4 of payment method if available, support contact). It must NOT embed an admin-only receipt URL, QR code, or anything that, if photographed/screenshotted, would let a holder of the image reach an internal lookup surface.

Support lookup is an admin-side tool, not a customer-facing artifact:

- Admin support staff use the admin dashboard's "Find purchase by order ID / beneficiary email / provider transaction ID" feature.
- The admin lookup page is reachable only from within the authenticated admin UI and is never linked from a user receipt.
- If a user needs help with a purchase, they share their order ID via the support flow (chat/email), and the admin operator pastes it into the admin dashboard.

This avoids a security surface where a leaked receipt screenshot exposes a stable admin-lookup URL even if Admin authentication is the gate — the URL itself, the order ID it embeds, and any future misconfiguration are unnecessary risks for zero user benefit.

## Manual refund rules in V1

Refunds are:

- admin-only;
- manual;
- allowed only within **3 days** of payment;
- denied once the relevant purchase has been used.

### Teacher plan refund eligibility

Refundable within 3 days if:

- no real assignment has been published under that plan period;
- no held classroom batch has been processed under that plan period;
- no included teacher credits from that plan period have been consumed.

These do **not** count as use:

- logging in;
- onboarding walkthrough;
- creating batches;
- inviting / accepting students;
- exploring the workspace.

### Teacher top-up refund eligibility

Refundable within 3 days only if:

- none of the credits from that specific top-up lot have been spent.

### Student paper-pack refund eligibility

Refundable within 3 days only if:

- none of the paid paper unlocks from that pack have been consumed.

## Trial interaction with payment

The student free trial exists only before the student has ever paid.

Trial behavior:

- one lifetime trial per student account;
- first two questions of one paper;
- after the student buys a pack, there is no future trial eligibility.

If the student pays after using the first two trial questions and then continues to question 3 on the same paper:

- the existing trial session converts into a paid unlocked paper;
- one paper from the purchased pack is consumed;
- the student keeps continuity instead of starting again.

That conversion counts as paid-pack usage and therefore ends refund eligibility for that pack.

For V1, "continues the same trial paper" means the same existing trial session, not merely the same exam paper uploaded again later.

If the student buys a pack while a trial session exists, Bujhchi should ask whether they want to:

- continue the trial paper;
- or start a different paid paper.

If they start a different paid paper:

- the old session remains in history labeled `trial`;
- it consumes no paid paper unlock;
- if still unconverted 30 days after trial-session creation, it transitions to archived / inactive history.

Trial session states (`active`, `converted`, `archived`) and the full self-practice session state machine are deferred to a dedicated self-practice state machine document. The conversion trigger and 30-day archival deadline above are the authoritative rules; that document must implement them.

**Trial atomicity (authoritative; required before the August 15, 2026 student-practice launch):** Trial session creation and the `students.has_used_trial = true` flag must be set in the same Postgres transaction. The full ordering and locking rule lives in `11-database-schema.md` under `self_practice_sessions` → "Trial atomicity rule." Setting the flag before insertion (which would burn the trial on transaction abort) or after commit (which would allow a parallel request to start a second trial) are both forbidden. Setup failure on a trial session does NOT reset `has_used_trial`; recovery is admin-only via an `admin_granted` session.

## Key invariants

1. **Students explicitly submit assignments, but Bujhchi rescues forgotten submissions at deadline if work exists.**
2. **Blank, incorrect, and unreadable are different outcomes.**
3. **A classroom batch is processed whole or held whole.**
4. **Publishing is allowed even if estimated maximum credits exceed current balance; actual affordability is checked at deadline.**
5. **Held batches do not auto-resume after top-up or renewal; the teacher manually chooses Process now.**
6. **Unreadable teacher-assignment answers still consume credits.**
7. **One payment model supports many purchase types.**
8. **One PurchaseOrder may have many PaymentAttempts.**
9. **Order amount and benefit are snapshotted before payment attempts begin.**
10. **Payment success does not imply fulfillment success yet.**
11. **Fulfillment must be exactly-once from the user's perspective.**
12. **The winning successful PaymentAttempt is recorded on the paid order.**
13. **Webhook replay is safe and cannot create a second fulfillment.**
14. **Student web payment links expire after 24 hours.**
15. **Refunds are manual, time-limited, and denied after meaningful use.**
16. **Manual grants are auditable support actions, not hidden paid purchases.**
17. **Trial exists only before first payment, but can roll into a paid paper if the student continues that same session.**

## Open questions to revisit later

1. Should student self-practice allow exactly one unreadable-answer retry, and what should its state machine be?
2. Should late teacher-assignment submissions ever exist after the first product loop is proven?
3. Should Bujhchi eventually support automatic resume after top-up if teachers request it?
4. If native iOS demand becomes meaningful, what exact Apple IAP pack ladder should mirror the web paper-pack ladder?
5. Should the receipt-support QR later become a broader public receipt verification flow or remain admin-only?
