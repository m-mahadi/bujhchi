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
- students participate through teacher assignments from the July teacher launch and may pay for independent self-practice from the August student-practice launch;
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
- from the August student-practice launch, recommend full-paper practice to students / batches without making it a teacher-funded assignment;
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
- see a Practice Papers coming-soon surface before the student-practice launch;
- from the August student-practice launch, receive teacher-recommended full-paper practice;
- from the August student-practice launch, buy self-practice paper packs separately;
- from the August student-practice launch, practice full past papers independently and receive immediate feedback;
- from the August student-practice launch, choose whether to share a self-practice paper / result with a teacher.

Important student-account principles:

- a student is **not owned by one teacher**;
- the same student account should support teacher-linked work first and independent self-practice once the August student-practice launch activates;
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

### Parent / guardian as payer — August student-practice launch

Even though parent / guardian is not an active V1 role, the product should assume that a parent may often be the real payer for student self-practice.

The August student-practice launch should therefore support a **payer ≠ user** flow for student purchases:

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
- **Assignment asset** such as uploaded question paper and mark scheme

### Student-owned

- **Student**
- **Self-practice paper**
- **Self-practice result**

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
- the student may selectively share a paper / result with a teacher.

## Permission boundaries

### Teacher visibility

Teachers may see:

- students in their own batches;
- assignment performance from their own batches;
- batch-level and student-level weak-point tracking generated from their own assignments;
- self-practice results only when a student explicitly shares them.

Teachers may **not** see:

- the student's performance in another teacher's batches;
- private self-practice that the student has not shared.

Teachers should also be able to inspect individual assignment results when needed.

Routine assignment-grade overrides are **not** part of the V1 product stance:

- assignments are low-stakes practice;
- the system should be good enough that teacher review is exceptional rather than expected;
- if Bujhchi later adds higher-stakes mock-exam workflows, those may need a separate review / override model designed for that context.

### Student visibility

Students may see:

- their own assignment results;
- their own self-practice history;
- their own feedback and weak points;
- which teachers, if any, they have shared a self-practice result with.

If a student can share a self-practice result with a teacher, they should also be able to revoke that sharing later.

### Admin visibility

Admins should have only the operational access needed to resolve payment and support issues, with actions auditable where practical.

## Payment ownership in V1

### Teacher-side economics

Teachers pay for:

- the platform / tracking layer;
- assignment grading capacity.

Teacher-assigned work is free to students.

### Student-side economics — August student-practice launch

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
6. What should happen to a teacher's batches and assignments if that teacher leaves the platform?
7. How should Bujhchi prevent or resolve duplicate student identities while preserving the promise of one global student account?
8. If mock exams are added later, what separate review / override permissions should exist for that higher-stakes workflow?



