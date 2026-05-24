# Bujhchi — State Machines: Submission and Payment

## Purpose of this note

This note defines the two V1 state machines that are most important to get right early:

1. **Teacher-assignment submission**
2. **Payment / purchase fulfillment**

It is intentionally limited to those two areas.

It does **not** yet define:

- self-practice retries in detail;
- assignment-delivery lifecycle beyond what submission processing needs;
- notification state machines;
- refund operations beyond the minimum payment implication;
- mock-exam review flows.


## Release staging note

For the July 23 teacher beta, the active payment state machine only needs to support:

- teacher plan purchase / renewal;
- teacher credit top-up;
- fulfillment of TeacherPlanPeriod and CreditLot.

Student PaperPack purchase, parent / external payer links, QR checkout, and Apple IAP handling are part of the August 15 student-practice launch. They remain designed here so the payment model does not need to be reinvented, but they do not need to be active in July.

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

In this state:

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
    submitted --> reopened: student chooses resubmit/edit before deadline
    reopened --> submitted: student presses submit again
    in_progress --> auto_submitted_at_deadline: deadline arrives with work present
    reopened --> auto_submitted_at_deadline: deadline arrives with work present
    reopened --> missed_not_submitted: deadline arrives after all answers deleted
    submitted --> locked_for_processing: deadline arrives
    auto_submitted_at_deadline --> locked_for_processing
    locked_for_processing --> results_ready: processing outcomes available
```

## Important submission rules

### Explicit submit exists

There is a real **Submit assignment** action.

Students should not feel that silent background autosave is the same thing as handing work in.

### Auto-submit is a safety net, not the main interaction

If a student forgets to submit but has work present at the deadline, Bujhchi submits what exists.

This avoids throwing away real student work because of one missed button press.

`auto_submitted_at_deadline` is a recorded transition marker, not a long-lived resting state. It should immediately continue into `locked_for_processing`.

### Reopening is explicit

After a student has submitted, they do **not** silently mutate the official submission in place.

They choose **Resubmit / edit submission**, which moves the submission back into an editable state.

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
- immutable item / amount snapshot;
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

Web is the main commerce surface. In July this mainly means teacher plans and top-ups; in August it also means student paper packs.

For August student purchases, web supports:

- same-device payment;
- 24-hour shareable payment link;
- QR code to the same shareable payment page;
- payer different from beneficiary, such as parent paying for student.

### Native iOS

Native iOS may still exist for product reasons such as using VisionKit, but student purchase handling is part of the August student-practice launch rather than the July teacher beta.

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
    initiated --> pending_gateway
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

### Shareable payment link expiry

Student-to-parent web payment links expire after:

> **24 hours**

After expiry:

- the old link and QR are no longer payable;
- a fresh order / fresh link is required.

### Receipt experience after success

After a successful payment, Bujhchi should show a receipt-slip experience:

- same core visual language across teacher plan, teacher top-up, and student paper-pack purchases;
- animated “issued receipt” / “tear off” delight;
- followed by the appropriate unlocked benefit.

The receipt should include a QR code containing an **admin-only receipt URL**.

That admin page should show:

- purchase details;
- beneficiary;
- provider data;
- whether the purchase is still refund-eligible;
- why it is eligible or not.

The QR is for support / admin inspection, not for public payment. The URL must still require Admin authentication; if a non-admin opens it, they should see no sensitive purchase detail.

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
12. **Student web payment links expire after 24 hours.**
13. **Refunds are manual, time-limited, and denied after meaningful use.**
14. **Trial exists only before first payment, but can roll into a paid paper if the student continues that same session.**

## Open questions to revisit later

1. Should student self-practice allow exactly one unreadable-answer retry, and what should its state machine be?
2. Should late teacher-assignment submissions ever exist after the first product loop is proven?
3. Should Bujhchi eventually support automatic resume after top-up if teachers request it?
4. If native iOS demand becomes meaningful, what exact Apple IAP pack ladder should mirror the web paper-pack ladder?
5. Should the receipt-support QR later become a broader public receipt verification flow or remain admin-only?


