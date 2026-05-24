# Bujhchi — Rough Domain Model

## Purpose of this note

This note captures the **rough staged V1 product-domain model** for Bujhchi:

- the core entities the system needs to remember;
- who owns what;
- the most important relationships;
- the invariants that should stay true as implementation begins.

It is intentionally not yet:

- a final database schema;
- a migration plan;
- an API design;
- a complete event model;
- a post-V1 architecture.

The goal is to preserve the important product truths without over-modeling the future.


## Release staging note

The domain model includes both the July 23, 2026 teacher beta and the August 15, 2026 student-practice launch.

For July 23, 2026, the active implementation can ship the teacher-assignment subset first:

- Teacher;
- Student;
- Batch;
- Enrollment;
- Assignment;
- AssignmentQuestion;
- AssignmentDelivery;
- BatchProcessingRun;
- Submission;
- SubmissionAnswer;
- AnswerUpload;
- GradeResult;
- TeacherPlanPeriod;
- CreditLot;
- PurchaseOrder / PaymentAttempt / Fulfillment for teacher purchases;
- minimal AdminUser.

The following entities are staged for the August 15, 2026 student-practice launch and do not need full active UI in July 2026:

- PaperPack;
- SelfPracticeSession;
- SelfPracticeAnswer;
- PracticeRecommendation;
- ResultShare;
- student PaperPack fulfillment.

The July 2026 app should still preserve foundations that make these easy to add: global Student identity, provenance on graded work, and payment abstractions that can grant different purchased benefits.
## Modeling stance

Bujhchi V1 should separate the parts of the system that have genuinely different ownership and lifecycle:

1. **Student identity is separate from teacher ownership**
2. **Assignment content is separate from assignment delivery**
3. **Student paper packs are separate from student self-practice sessions** *(August 15, 2026 activation)*
4. **Teacher tracking is a projection over grading facts, not a separate user-authored object**
5. **Recommended practice is not an assignment**

These separations matter more than any individual table name.

## Core staged V1 entities

### 1. Teacher

Represents the teacher / tutor account.

Owns:

- batches;
- assignments;
- teacher plan periods;
- teacher credit lots;
- practice recommendations.

Does **not** own students directly.

### 2. Student

Represents one global student account.

Owns:

- self-practice sessions;
- paper packs;
- result-sharing actions;
- student trial entitlement.

A student may:

- join multiple batches;
- join batches from multiple teachers;
- join multiple batches under the same teacher.

### 3. AdminUser

Internal operator role for:

- payments;
- support;
- refunds / manual adjustments;
- account remediation.

Admin exists operationally, but is not part of the learner-facing domain loop.

### 4. Batch

A teacher-owned classroom group.

Batch is the first-class operating unit for:

- students;
- assignment delivery;
- processing;
- teacher-side tracking.

Examples:

- “Physics Saturday 4 PM”
- “Maths Revision Batch”

### 5. Enrollment

The relationship between a Student and a Batch.

Suggested lifecycle:

- `requested`
- `active`
- `left`
- `rejected`

Important rule:

- if a student leaves a batch, historical work in that batch remains visible to that teacher;
- no new work can be added under that batch after the student leaves.

### 6. Assignment

A reusable teacher-owned assignment content object.

Contains:

- the teacher-uploaded topic-wise question paper;
- the teacher-uploaded topic-wise mark scheme;
- the auto-extracted available questions;
- the teacher-selected subset to assign;
- the rendered assignment preview.

Before the first delivery is published, the teacher may correct extraction mistakes such as:

- question structure;
- embedded subpart split;
- max marks.

Important V1 choice:

- **do not add a separate `AssignmentSource` entity yet**;
- keep the uploaded topic materials folded into `Assignment`;
- if the same teacher later needs many assignments from one reusable topic source, introduce a separate source entity later.

### 7. AssignmentQuestion

A question selected into an Assignment.

Contains the grading-relevant structure for one answerable full question:

- display order;
- max marks;
- embedded subpart structure;
- rubric references;
- topic / subtopic / grading metadata as needed.

Important V1 choice:

- subparts do **not** need to be first-class top-level entities yet;
- they may live as embedded structure inside the assignment question and grading output.
- extracted assignment-question structure is editable before first delivery and should be treated as fixed for any delivered snapshot afterward.

### 8. AssignmentDelivery

Represents one Assignment sent to one Batch.

Owns the batch-specific lifecycle:

- deadline;
- published state;
- open / closed state;
- processing state;
- batch-level credit requirement;
- completion state;
- its generated ClassDiagnosis snapshot after processing.

The ClassDiagnosis snapshot belongs to this AssignmentDelivery, not to the reusable Assignment.

The same Assignment may have many AssignmentDeliveries with different:

- batches;
- deadlines;
- processing outcomes.

This is the Canvas-like separation between:

- reusable assignment content;
- one concrete classroom release of that content.

### 9. BatchProcessingRun

Represents one actual attempt to process one AssignmentDelivery after its deadline closes.

Contains:

- submitted answer-check count;
- required credit count;
- processing state such as:
  - `held_inactive_plan`
  - `held_insufficient_credits`
  - `ready_to_evaluate`
  - `processing`
  - `completed`
  - `failed_system_error`
- actual credits consumed for chargeable answer checks.

This is the atomic teacher-side grading event.

### 10. Submission

Represents one Student’s work for one AssignmentDelivery.

Contains:

- student;
- assignment delivery;
- submission state;
- submitted timestamp;
- one SubmissionAnswer slot per assigned full question.

### 11. SubmissionAnswer

Represents one student's per-question answer slot for one assigned full question inside one Submission.

Contains:

- assignment question;
- answer state such as:
  - `not_started` (pre-created slot, no upload yet)
  - `uploaded` (upload exists, awaiting grading)
  - `blank` (deadline passed with no upload)
  - `graded`
  - `input_unreadable` (grading attempted; submitted image unusable — billable)
  - `system_failure` (infrastructure/model failure — not billable)
- automatic blank score where relevant;
- zero or one logical AnswerUpload.

SubmissionAnswer slots should be materialized when an assignment delivery is created for active enrolled students, and through late-join backfill only for still-open deliveries, so missed / blank / uploaded outcomes can all be tracked consistently later.

Important V1 rule:

- every assigned question gets a SubmissionAnswer slot even if the student uploads nothing;
- this is what lets Bujhchi distinguish:
  - unattempted / blank;
  - attempted and wrong;
  - unreadable;
  - question never assigned.

### 12. AnswerUpload

Represents one logical handwritten answer submission for one assigned full question.

This is the smallest teacher-side **billable grading unit**.

Important V1 rule:

- one logical AnswerUpload maps to one full assignment question;
- one logical AnswerUpload may contain **multiple image files** when a long answer spans more than one page;
- Bujhchi does not rely on bulk photo dumps in the happy path.
- **1 teacher credit = 1 AnswerUpload graded**

In teacher-facing business language elsewhere in the notes, one **answer check** means one graded logical `AnswerUpload`.

### 13. GradeResult

Represents the AI-produced grading result for one AnswerUpload.

Contains:

- awarded marks;
- student-facing feedback;
- lost-mark reasons;
- problem-area tags;
- subpart-level breakdown;
- confidence / model metadata where useful.

The grading / billing model must distinguish:

- input-side unreadable outcomes, which still consume teacher credit;
- system-side failures, which do not consume credit or require credit restoration.

Important V1 choice:

- assignment overrides are **not** part of the core V1 model;
- assignments are low-stakes practice;
- any future mock-exam review / override workflow should be modeled separately later.

### 14. TeacherPlanPeriod

Represents one paid 30-day teacher platform period.

Controls:

- whether the teacher workspace is active;
- access to tracking and teacher tools;
- included monthly credits for that period.

### 15. CreditLot

Represents one bucket of teacher answer-check credits.

Examples:

- included monthly credits from a TeacherPlanPeriod;
- purchased top-up credits.

Important fields:

- origin: `included`, `topup`, or `admin_granted`;
- granted amount;
- remaining amount;
- granted date;
- expiry date.

Important rules:

- included credits expire with the 30-day plan period;
- top-up credits expire 90 calendar days from purchase;
- included credits spend before top-ups;
- top-ups remain unusable while the teacher plan is inactive.

### 16. PaperPack *(August 15, 2026 student-practice launch)*

Represents a student purchase of paper unlocks.

Contains:

- number of paper unlocks purchased;
- number remaining;
- purchase date;
- 30-day expiry;
- price.

Important rule:

- unused paper unlocks expire;
- papers already successfully set up remain available permanently.

### 17. SelfPracticeSession *(August 15, 2026 student-practice launch)*

Represents one student-owned private practice instance built from:

- a student-uploaded full question paper;
- a student-uploaded full mark scheme.

Contains:

- private paper setup state;
- extracted question structure;
- immediate-practice state;
- permanent revision-library access after successful setup;
- whether it was funded by:
  - a paid PaperPack;
  - the one-time free trial;
  - or an audited admin grant.

The Student itself should carry whether the one-lifetime free trial has already been used.

Admin-granted self-practice sessions are support/founder operations, not a normal student purchase path. They do not reset or consume the one-lifetime trial and should be tagged separately in analytics.

Trial rule:

- one lifetime free trial per student account;
- trial allows only the first two questions of one paper;
- after that, paid paper packs are required.

If the student buys a pack while continuing that same trial session and proceeds to question 3:

- the existing trial session converts into a paid unlocked paper;
- one paper from the purchased pack is consumed.

If the student instead starts a different paid paper:

- the old trial session remains in history labeled `trial`;
- it does not consume a paid paper unlock;
- if still unconverted 30 days after trial-session creation, it becomes archived rather than active.

Important product rule:

- user-facingly, the student still uploads their own paper materials;
- internally, Bujhchi may recognize a repeated paper and reuse cached parsed artifacts to save cost;
- that cache is an implementation optimization, not a public paper library.

### 18. SelfPracticeAnswer *(August 15, 2026 student-practice launch)*

Represents one student answer inside one SelfPracticeSession.

Contains:

- the handwritten answer image set;
- the same grading-result shape used by teacher-side GradeResult;
- feedback;
- subpart breakdown;
- weak-point tags.

### 19. PracticeRecommendation *(August 15, 2026 student-practice launch)*

A lightweight teacher-created pointer recommending a **full paper** for practice.

May target:

- one student;
- or one batch.

Contains:

- teacher;
- target;
- paper identity fields:
  - board;
  - subject;
  - paper code;
  - session / year;
- optional teacher note.

Does **not**:

- transfer content;
- create an assignment;
- make the teacher pay;
- reveal student results automatically.

### 20. ResultShare *(August 15, 2026 student-practice launch)*

Represents a student-issued permission to share one self-practice result with one connected teacher.

Important rules:

- one self-practice result may be shared with multiple connected teachers;
- sharing is optional;
- sharing is revocable;
- sharing exposes the student-facing result/evidence surface, not the raw self-practice mark scheme file;
- a share can create a simple teacher-side notification:
  - “Student X shared this result with you.”

### 21. PurchaseOrder

Represents the immutable intent to buy something.

May represent purchase of:

- a teacher plan period;
- a teacher credit top-up;
- a student paper pack.

Important V1 rule:

- the beneficiary account is snapshotted on the order;
- payer identity may differ from beneficiary;
- the order may have multiple payment attempts;
- order fulfillment may complete later than payment success.

### 22. PaymentAttempt

Represents one concrete attempt to pay one PurchaseOrder through one provider.

Examples:

- one SSLCOMMERZ checkout attempt;
- one Apple in-app-purchase attempt.

Important rule:

- one PurchaseOrder may have many PaymentAttempts;
- SSLCOMMERZ attempts require unique provider transaction identifiers;
- retries create new PaymentAttempts rather than mutating the order itself.

### 23. Fulfillment

Represents delivery of the purchased benefit after a PurchaseOrder is paid.

May grant:

- a TeacherPlanPeriod;
- a CreditLot;
- a PaperPack.

Important rule:

- fulfillment must be idempotent;
- payment success and fulfillment success are related but not identical.

### 24. PaymentRefund

Represents an admin-approved refund or reversal decision for a paid PurchaseOrder.

Important rule:

- refunds are manual in V1 but still ledgered;
- refund eligibility is snapshotted at decision time;
- provider refund evidence is preserved separately from user-facing receipts;
- revoking the fulfilled benefit must happen through service/admin tooling and audit logs, not silent row edits.

## What should **not** exist yet in V1

Do not introduce these as first-class domain entities yet:

- Parent / Guardian account;
- Institution / Coaching Center;
- Teaching Assistant / Assistant Marker;
- MockExam;
- MockSession;
- dedicated manual-review / override workflow for assignments;
- global public question bank;
- global public past-paper library;
- cross-teacher reusable question source library;
- rich managed Topic / Subtopic taxonomy;
- dedicated WeakPointRecord entity;
- generic multi-role User account.

Some of these may appear later. They should not shape the first implementation prematurely.

## Relationship sketch

```mermaid
erDiagram
    TEACHER ||--o{ BATCH : owns
    BATCH ||--o{ ENROLLMENT : has
    STUDENT ||--o{ ENROLLMENT : joins

    TEACHER ||--o{ ASSIGNMENT : owns
    ASSIGNMENT ||--o{ ASSIGNMENT_QUESTION : contains
    ASSIGNMENT ||--o{ ASSIGNMENT_DELIVERY : delivered_as
    BATCH ||--o{ ASSIGNMENT_DELIVERY : receives

    ASSIGNMENT_DELIVERY ||--o{ BATCH_PROCESSING_RUN : processed_by
    ASSIGNMENT_DELIVERY ||--o{ SUBMISSION : collects
    STUDENT ||--o{ SUBMISSION : makes
    SUBMISSION ||--o{ SUBMISSION_ANSWER : has
    ASSIGNMENT_QUESTION ||--o{ SUBMISSION_ANSWER : answered_by
    SUBMISSION_ANSWER ||--o| ANSWER_UPLOAD : may_have
    ANSWER_UPLOAD ||--|| GRADE_RESULT : produces

    TEACHER ||--o{ TEACHER_PLAN_PERIOD : has
    TEACHER ||--o{ CREDIT_LOT : holds

    STUDENT ||--o{ PAPER_PACK : buys
    STUDENT ||--o{ SELF_PRACTICE_SESSION : owns
    PAPER_PACK ||--o{ SELF_PRACTICE_SESSION : funds
    SELF_PRACTICE_SESSION ||--o{ SELF_PRACTICE_ANSWER : contains
    SELF_PRACTICE_SESSION ||--o{ RESULT_SHARE : shared_via

    TEACHER ||--o{ PRACTICE_RECOMMENDATION : creates
    PRACTICE_RECOMMENDATION }o--o| STUDENT : targets
    PRACTICE_RECOMMENDATION }o--o| BATCH : targets
    TEACHER ||--o{ RESULT_SHARE : receives

    PURCHASE_ORDER ||--o{ PAYMENT_ATTEMPT : paid_via
    PURCHASE_ORDER ||--o| FULFILLMENT : fulfilled_by
    PURCHASE_ORDER ||--o{ PAYMENT_REFUND : may_have
    FULFILLMENT }o--o| TEACHER_PLAN_PERIOD : grants
    FULFILLMENT }o--o| CREDIT_LOT : grants
    FULFILLMENT }o--o| PAPER_PACK : grants
```

## Key invariants

1. **Student is global**
   - no direct Student → Teacher ownership;
   - the bridge is Enrollment through Batch.

2. **Batch is first-class**
   - assignments are delivered to batches;
   - teacher tracking is scoped through batches;
   - classroom batch processing is all-or-hold.

3. **Assignment content is separate from delivery**
   - Assignment is reusable teacher-owned content;
   - AssignmentDelivery owns deadline and processing lifecycle.

4. **AssignmentDeliveries snapshot their assignment shape**
   - later assignment edits should not silently mutate work already delivered to students.

5. **Teacher billing happens on real grading attempts**
   - estimated maximum checks are shown before publishing;
   - actual credits are consumed after deadline from chargeable AnswerUploads only;
   - blank SubmissionAnswers consume no credit;
   - input-side unreadable outcomes consume credit;
   - system-side failures do not consume credit or require credit restoration.

6. **Classroom batch processing is atomic**
   - one batch is fully processed or held for insufficient credits;
   - no partial grading of only some students inside the same classroom batch.

7. **Credit spending must be atomic**
   - simultaneous batch closures must not double-spend the same credits;
   - required credits should be checked and consumed transactionally through the BatchProcessingRun.

8. **Teacher credits have distinct expiries**
   - included monthly credits expire with the plan period;
   - top-up credits expire 90 calendar days from purchase;
   - the top-up expiry clock does not pause while the teacher plan is inactive.

9. **Inactive teacher plan locks access, not data**
   - data remains preserved;
   - workspace and tracking are inaccessible until renewal.

10. **Self-practice sessions outlive paper packs**
   - pack balance expires;
   - already-set-up self-practice sessions remain available permanently.

11. **One lifetime student trial**
   - one student account may receive one free two-question trial only.

12. **Self-practice is private by default**
   - teacher visibility requires ResultShare;
   - one result may be shared with multiple connected teachers;
   - each share is student-controlled and revocable.

13. **Recommended practice is not assignment**
   - full-paper pointer only;
   - student pays;
   - no automatic teacher visibility.

14. **Tracking is derived**
   - longitudinal student progress and batch progress are projections over submissions, grade results, tags, and time;
   - do not prematurely persist a rigid `WeakPointRecord` model.

15. **Payer may differ from user**
   - PurchaseOrder must remember the beneficiary;
   - PaymentAttempt may belong to a different real-world payer.

## Important projections / read models

These are central product experiences, but they do not need to be modeled as their own first-class write entities yet:

- student progress over time;
- batch progress over time;
- ClassDiagnosis snapshot for one AssignmentDelivery;
- repeated weak-point view;
- top weak concepts by batch;
- student revision history.

They should be built from the underlying facts:

- GradeResult;
- SelfPracticeAnswer;
- AssignmentQuestion metadata;
- Submission timing;
- ResultShare;
- Enrollment history.

Student paper-history views may group SelfPracticeSessions by inferred subject to keep the revision library navigable without making Subject a heavy managed entity in V1.

Missed-assignment tracking for students who never open an assignment is derived from Enrollment plus the absence of final submission activity for the relevant AssignmentDelivery.

## Modeling traps to avoid

1. **Treating Batch as a tag**
   - it is a real domain root.

2. **Conflating Assignment with AssignmentDelivery**
   - doing so breaks reuse, per-batch deadlines, and batch-specific processing.

3. **Creating a global public paper library accidentally**
   - internal caching is fine;
   - public hosted-paper semantics are not part of V1.

4. **Building a global question bank too early**
   - V1 questions are scoped to assignments or self-practice sessions.

5. **Promoting every subpart into its own top-level entity**
   - embedded subpart structure is sufficient for V1.

6. **Treating tracking as manually stored truth**
   - preserve raw grading facts; derive the intelligence layer.

7. **Unifying teacher credits and student paper packs**
   - they are different products with different user meaning and expiry logic.

8. **Modeling recommendations as assignments**
   - they differ in payer, privacy, and obligation.

9. **Letting enrollment deletion erase history**
   - use state, not destructive removal.

10. **Pre-building mock-exam review logic into assignment grading**
   - future mocks may need override and review;
   - assignments do not need that burden in V1.

11. **Ignoring concurrency in credit spending**
    - if two batches close at the same time, one shared credit balance must not be spent twice.

12. **Treating refunds as order status only**
    - refund decisions need a ledger row, eligibility snapshot, provider reference where available, and admin audit trail.

## Open questions to revisit later

1. If teachers later want many assignments from one reusable topic source, when should `AssignmentSource` become a separate entity?
2. When should internal repeated-paper caching become a more explicit artifact model rather than an invisible optimization?
3. Should future mocks reuse assignment entities or get their own high-stakes domain objects?
4. When should Topic / Subtopic become normalized entities instead of flexible tags?
5. If chat is added later, how should it relate to PracticeRecommendation and ResultShare without polluting the current model?
6. If parent / guardian becomes active later, how should GuardianLink connect to Student without weakening the current privacy model?
