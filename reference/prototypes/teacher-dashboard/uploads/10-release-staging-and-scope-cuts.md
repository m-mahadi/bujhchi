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

### Student wave — August 15 onward

The second wave is public and student-facing.

Message:

> Practice full past papers and get instant mark-scheme feedback before exams.

The launch can credibly say:

> Already used by real teachers and students in real batches.

This creates two distinct marketing stories instead of one overloaded launch.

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
