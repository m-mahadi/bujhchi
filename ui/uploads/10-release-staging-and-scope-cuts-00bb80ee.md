# Bujhchi — Release Staging and Scope Cuts

## Purpose

This note records the first major V1 scope cut.

Bujhchi is still a two-sided assessment product, but it should not activate both paid sides on the same day.

The launch should be staged:

1. **July 23, 2026 — Teacher Beta / Private Teacher Launch**
2. **August 15, 2026 — Student Practice Launch / V1.1**

The reason is simple:

> The teacher assignment → grading → Class Diagnosis loop is the core proof. Student paid self-practice is strategically important, but it is a second commercial surface and should launch after the teacher loop has real usage behind it.

## Core staging decision

### July 23 — active product

July 23 should actively ship the teacher-led classroom loop:

- teacher signup and activation;
- teacher payment / active plan;
- teacher credit balance and top-ups;
- batch creation;
- student join flow;
- assignment creation;
- question paper and mark scheme upload;
- teacher question selection / confirmation;
- student photo submission for assignments;
- deadline and auto-submit behavior;
- batch processing;
- student assignment feedback;
- Full Results;
- Class Diagnosis;
- basic per-batch Student Progress;
- minimal Batch Progress / accumulated weak-point history;
- held-batch behavior for insufficient credits or inactive plan;
- minimal admin/payment support.

### July 23 — visible but inactive student practice shell

Student self-practice should exist only as a visible shell / coming-soon surface.

Students may see:

- their assignment dashboard;
- assignment feedback;
- their teacher-linked history;
- a **Practice Papers — Coming Soon** entry point.

The coming-soon surface may collect interest signals such as:

- subject;
- board;
- paper type;
- notify-me intent.

It should not yet require building the full self-practice commerce, trial, parent-payer, or result-sharing system.

### August 15 — active student practice launch

August 15 should activate the student practice side:

- student paper packs;
- full-paper self-practice;
- one lifetime two-question trial;
- trial-to-paid continuation;
- parent / external payer flow;
- subject-organized practice history;
- teacher-recommended full-paper practice;
- optional student-controlled result sharing.

Teacher-recommended practice remains **full-paper only**.

It should be positioned as exam-season revision guidance, not as a cheaper substitute for teacher-funded assignments.

## Marketing logic

### Teacher wave — July 23 to August 15

The first wave is founder-led teacher selling.

Message:

> Bujhchi helps teachers with large batches see exactly where students are struggling after assignments.

This wave should produce proof points before the public student push:

- number of teachers onboarded;
- number of batches created;
- number of students joined;
- number of answers checked;
- examples of class weak points detected.

Better proof points:

- teachers who completed at least one full learning loop;
- teachers who completed a second assignment loop within 14 or 30 days;
- average students joined per activated teacher;
- student submission rate per delivered assignment;
- teachers opening Class Diagnosis / Full Results after processing;
- teachers opening weak-point drill-downs, answer evidence, or Student Progress;
- held-insufficient-credit batches that converted to top-up and processing;
- grading quality/support issues per 100 graded answers.

### Student wave — August 15 onward

The second wave is public and student-facing.

Message:

> Practice full past papers and get instant mark-scheme feedback before exams.

The launch can credibly say:

> Already used by real teachers and students in real batches.

This creates two distinct marketing stories instead of one overloaded launch.

### Launch learning gates

Before leaning harder into the public student push, review:

- teacher activation funnel from signup to first insight viewed;
- repeat teacher loop rate;
- student assignment feedback open rate;
- unreadable/upload failure rate;
- credit top-up friction and held-batch resolution;
- cost per graded answer vs pricing assumptions;
- included-credit utilization and first top-up conversion;
- whether founder discounts or manual grants are distorting early pricing signals;
- qualitative teacher feedback on whether Class Diagnosis changed what they noticed.

If teacher loop completion is weak, improve the teacher workflow before widening student acquisition. If teacher loop completion is strong but student feedback engagement is weak, improve the student result surface before paid self-practice marketing.

## Scope cuts from July 23

Move these out of the July 23 active product:

- paid student self-practice;
- student paper-pack checkout;
- student free trial;
- trial-to-paid conversion;
- parent-as-payer checkout link / QR;
- teacher-recommended practice;
- student self-practice result sharing;
- student practice history folders;
- iOS in-app-purchase handling;
- rich interactive teacher onboarding simulation if it threatens schedule.

These are not cancelled. They are staged for August 15 or later.

## What must not be cut from July 23

Do not cut the teacher magic moment.

July 23 must preserve:

- real assignment grading;
- structured weak-point extraction;
- Class Diagnosis as the first teacher result view;
- evidence drill-down through Full Results / answer feedback;
- basic progress over repeated assignments.

If this loop is weak, the product loses its reason to exist.

## Quality gates for July 23

The July teacher beta should not launch only because the UI is ready. It should launch when the risky paths have automated proof.

Minimum July gates:

- RLS test matrix passes for teacher, student, admin, service role, expired teacher, suspended user, and anonymous/external actors.
- Payment sandbox/webhook replay proves one successful payment creates exactly one fulfillment and one credit/plan grant.
- Credit spend + batch processing enqueue is atomic and idempotent under retry.
- Fake/local worker E2E proves teacher create/deliver -> student join/upload -> process -> release -> Class Diagnosis.
- Signed upload and signed URL tests prove sensitive files are private, short-lived, rate-limited, and authorized through metadata.
- Prompt registry static checks and golden evals pass for production grading prompts.
- Data-quality checks pass for tag normalization, analytics eligibility, class diagnosis denominators, and stale snapshots.
- AI provider calls are cost-instrumented in staging before real paid grading traffic.
- Purchase order snapshots preserve price-book version, discount, granted credits, validity window, and channel before any live payment flow is enabled.
- Basic load test covers join-code spikes, deadline uploads, processing pickup, and released-feedback signed URL bursts.
- Backup/restore drill and credential-rotation runbook are complete before paid usage.

## Quality gates for August 15

August should add gates for the student-paid surface:

- paper-pack purchase and fulfillment replay;
- student pack snapshots preserve pack size, expiry rule, price-book version, discount, and purchase channel;
- trial creation and trial-to-paid conversion;
- self-practice upload/material parsing/grading;
- external payer token access without raw table reads;
- result sharing and revocation with connected-teacher-only visibility;
- self-practice signed URL rules for question papers, mark schemes, and answer images;
- self-practice data-quality checks stay separate from teacher assignment analytics;
- prompt evals for self-practice grading and paper-structure extraction.

## Build principle

Build the July product so the August product can attach cleanly, but do not build hidden August complexity unless it is cheap and structurally necessary.

Good July foundations:

- global Student account;
- payment abstractions that can later grant PaperPacks;
- provenance on graded work;
- separation between teacher-funded assignments and future student-funded practice.

Bad July overbuild:

- complete paper-pack state machine before public student launch;
- parent-payer flow before student commerce is active;
- result-sharing UI before self-practice exists;
- full iOS payment strategy before student monetization starts.

## Summary principle

> July proves teacher trust. August monetizes student exam urgency.

The product should feel alive to students in July through assignments and feedback, but student-paid independent practice becomes the second launch moment, not the first.
