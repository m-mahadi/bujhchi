# Bujhchi — Release Staging and Scope Cuts

## Purpose

This note records the first major V1 scope cut.

Bujhchi is still a two-sided assessment product, but it should not activate both paid sides on the same day.

The launch should be staged:

1. **July 23, 2026 — Teacher Beta / Private Teacher Launch**
2. **August 15, 2026 — Student Practice Launch**

The reason is simple:

> The teacher assignment → grading → Class Diagnosis loop is the core proof. Student paid self-practice is strategically important, but it is a second commercial surface and should launch after the teacher loop has real usage behind it.

## Scope vocabulary

Use these terms consistently across the design set:

| Term | Meaning |
|---|---|
| July teacher beta / private teacher launch | The July 23, 2026 active product: teacher-led assignments, student assignment feedback, teacher insight, teacher payments/credits, web + Expo teacher/student clients, and minimal admin/payment support. |
| August student-practice launch | The August 15, 2026 student-paid surface: paper packs, trial, full-paper self-practice, external payer checkout, teacher-recommended full-paper practice, and student-controlled sharing with connected teachers. |
| Staged V1 | The combined July 2026 + August 2026 product plan. It is still a narrow V1, not a broad platform. |
| Future / post-V1 | Anything after the staged V1 proof loop, such as parent accounts, mock-exam operations, targeted question-set practice, generated assignments, rich exports, or multi-admin roles. |

When a doc says "V1", read it as **staged V1** unless the section explicitly says July 2026-only or August 2026-only.

## Core staging decision

### Internal prelaunch slice — before July 23, 2026

Before the private teacher launch, the core loop must be proven end-to-end internally or with a very small controlled pilot:

1. one teacher creates one batch;
2. one student joins that batch;
3. the teacher creates one simple assignment;
4. the student uploads an answer;
5. AI grades it against the mark scheme;
6. the student sees useful feedback;
7. the teacher sees the result and the student's tracking record updates.

This slice exists to answer whether grading quality is good enough, whether teachers trust the result, and where the workflow breaks outside a design document. It is the prerequisite to the July 23, 2026 private launch — not an optional warm-up.

The prelaunch slice does not need every July launch feature. It needs only the thin vertical core.

**Exit criteria — all must be met before declaring the prelaunch slice passed:**

- At least 3 distinct teachers have run the full 7-step loop end-to-end on their own (not founder-driven walk-throughs).
- At least 1 teacher has run two assignments through the loop within a 14-day window (proves the loop is not a one-time novelty).
- Grading quality on the prelaunch answers meets the same golden-eval threshold required for the July launch (see July quality gates). If the threshold is not yet defined, defining it is the first prelaunch task.
- No critical workflow-breaking bug remains open at the end of the slice. "Critical" means a bug that prevents a teacher or student from completing their step of the loop without manual intervention.

If any exit criterion fails, the July 23 date moves. The prelaunch slice is the gate, not the schedule.

### July 23, 2026 — active product

July 23 should actively ship the teacher-led classroom loop:

- web and Expo teacher/student clients for the teacher-led loop;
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
- minimal admin/payment support (see definition below).

**Definitions of "minimal" used in this doc:**

- **Minimal admin/payment support** means the admin can: look up a user by email or ID; view a user's payment history and credit ledger; issue a manual credit grant or paper-pack grant; mark a payment as refunded and trigger the corresponding revocation; resolve a stuck fulfillment. It does not require dashboards, charts, bulk operations, or analytics views.
- **Minimal Batch Progress / accumulated weak-point history** means a single screen per batch showing the top recurring weak-point tags across that batch's completed assignments, sorted by frequency, with a count of assignments contributing and a count of students affected. It does not require trend lines, time-series charts, comparative views, or drill-throughs beyond linking back to the source assignments.

Admin/support remains web-only. Teacher monitoring, result-ready notifications, Class Diagnosis, Full Results, and student progress should be available on mobile; heavy assignment/material setup may be web-recommended but should use mobile-capable API contracts.

### July 23, 2026 — visible but inactive student practice shell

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

July 2026 should not expose student paper packs, self-practice upload, trial, result sharing, teacher-recommended practice, external payer links, or student-practice Apple IAP as active user flows.

Any active iOS in-app digital purchase must use Apple IAP. If teacher Apple IAP SKUs are not ready for July 2026, the iOS app must omit teacher purchase/top-up CTAs entirely. "Omit" means stripped at build time via a build flag — not conditionally rendered behind a runtime feature flag. Code that constructs an external web-checkout link must not be present in the iOS bundle, because Apple's review process detects such code and an extracted bundle is sufficient evidence of a guideline violation regardless of whether the link is rendered.

### August 15, 2026 — active student practice launch

**August 15 is a target date, not a guaranteed ship date.** It remains contingent on the July teacher loop proving stable enough — real teachers completing full assignment loops, grading quality holding under live traffic, and no critical reliability issues unresolved. If the teacher loop is weak at the end of July, the student practice launch should be delayed until it is not.

August 15 should activate the student practice side:

- student paper packs;
- full-paper self-practice;
- one lifetime two-question trial;
- trial-to-paid continuation;
- parent / external payer flow;
- subject-organized practice history;
- teacher-recommended full-paper practice;
- optional student-controlled result sharing with connected teachers.

Teacher-recommended practice remains **full-paper only**.

It should be positioned as exam-season revision guidance, not as a cheaper substitute for teacher-funded assignments.

## Marketing logic

### Teacher wave — July 23, 2026 to August 15, 2026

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

### Student wave — August 15, 2026 onward

The second wave is public and student-facing.

Message:

> Practice full past papers and get instant mark-scheme feedback before exams.

The launch can credibly say:

> Already used by real teachers and students in real batches.

This creates two distinct marketing stories instead of one overloaded launch.

### Launch learning gates

These are the conditions to assess before committing to the August 15, 2026 student-practice launch. The founder makes this call at the end of July 2026 based on real usage from the private teacher beta. If any of the first three signals is weak, the August date should move.

**Decision owner and timing:** The founder makes the August 15 go/no-go call no later than August 1, 2026, based on data from the July 23 — August 1 private-beta window. The decision is recorded with the values observed for each blocking signal. If the call is "go," it must explicitly state which blocking thresholds were met. If "no-go," the new target date is set in the same decision record.

**Blocking signals — proposed thresholds:**

| Signal | Definition | Proposed threshold for "go" |
|---|---|---|
| Repeat teacher loop rate | % of activated teachers who completed a second assignment loop within 30 days of activation | ≥ 40% |
| Grading quality incidents | Teacher-reported grading errors or support tickets per 100 graded answers | ≤ 2 per 100 |
| Student feedback open rate | % of submitting students who open their feedback view within 7 days of release | ≥ 60% |

Thresholds are proposals to be confirmed by the founder before July 23, 2026 once the team agrees on what counts as a "loop" and what counts as a "grading error." If two of three blocking signals are met and one is not, the founder must explicitly accept the risk of launching August 15 in writing, or move the date.

**Informing signals (weak = improve before widening acquisition, not necessarily delay):**
- teacher activation funnel from signup to first insight viewed;
- unreadable/upload failure rate;
- credit top-up friction and held-batch resolution;
- cost per graded answer vs pricing assumptions;
- included-credit utilization and first top-up conversion;
- whether founder discounts or manual grants are distorting early pricing signals;
- qualitative teacher feedback on whether Class Diagnosis changed what they noticed.

If teacher loop completion is weak, improve the teacher workflow before widening student acquisition. If teacher loop completion is strong but student feedback engagement is weak, improve the student result surface before paid self-practice marketing.

## Scope cuts from July 23, 2026

Move these out of the July 23, 2026 active product:

- paid student self-practice;
- student paper-pack checkout;
- student free trial;
- trial-to-paid conversion;
- parent-as-payer checkout link / QR;
- teacher-recommended practice;
- student self-practice result sharing;
- student practice history folders;
- student-practice Apple IAP / paper-pack IAP handling;
- teacher iOS purchase parity unless matching Apple IAP SKUs are ready;
- rich interactive teacher onboarding simulation if it threatens schedule.

These are not cancelled. They are staged for August 15, 2026 or later.

## What must not be cut from July 23, 2026

Do not cut the teacher magic moment, and do not cut the plumbing it depends on.

**The core loop — non-negotiable in full:**

- batch creation;
- student join and accept flow;
- assignment creation with question paper and mark scheme upload;
- student photo submission per question;
- deadline and auto-submit behavior;
- real AI grading against the mark scheme;
- structured weak-point extraction;
- Class Diagnosis as the first teacher result view;
- evidence drill-down through Full Results / answer feedback;
- basic progress over repeated assignments.

If any step in this chain is cut, Class Diagnosis has no valid data and the magic moment cannot occur. The visible UX features cannot be preserved by cutting the upstream data collection steps.

If this loop is weak, the product loses its reason to exist.

## Quality gates for July 23, 2026

The July 2026 teacher beta should not launch only because the UI is ready. It should launch when the risky paths have automated proof.

Minimum July 2026 gates:

- Launch subjects are fixed, confirmed, and named before July 23, 2026. "Confirmed" means, for each launch subject: (a) the subject is named in writing in this design set; (b) golden prompt evals exist for that subject and meet the grading-quality threshold; (c) at least one full assignment loop has been run end-to-end on a real mark scheme for that subject during the prelaunch slice. A subject that lacks any of (a)–(c) is not a launch subject regardless of what the marketing copy says. After July 23, adding a new subject requires re-running (a)–(c) for that subject — it is a named scope decision, not a quiet feature flag flip.
- Grading quality clears an acceptable threshold on golden prompt evals for all launch subjects before any live paid grading traffic is enabled. "Good enough" must be defined as a specific pass rate on the golden eval set, not left to judgment at launch time.
- RLS test matrix passes for teacher, student, admin, service role, expired teacher, suspended user, and anonymous/external actors.
- Payment sandbox/webhook replay proves one successful payment creates exactly one fulfillment and one credit/plan grant.
- Payment support tests prove refunds, revocations, manual grants, and credit restores are ledgered and audited rather than hand-edited.
- Credit spend + batch processing enqueue is atomic and idempotent under retry.
- Fake/local worker E2E proves teacher create/deliver -> student join/upload -> process -> release -> Class Diagnosis.
- Signed upload and signed URL tests prove sensitive files are private, short-lived, rate-limited, and authorized through metadata.
- Prompt registry static checks and golden evals pass for production grading prompts.
- Data-quality checks pass for tag normalization, analytics eligibility, class diagnosis denominators, and stale snapshots.
- AI provider calls are cost-instrumented in staging before real paid grading traffic.
- Purchase order snapshots preserve price-book version, discount, granted credits, validity window, and channel before any live payment flow is enabled.
- Basic load test covers join-code spikes, deadline uploads, processing pickup, and released-feedback signed URL bursts.
- Mobile-capable API contracts are verified for the teacher-facing surfaces that must work on Expo: result-ready notifications, Class Diagnosis, Full Results, and Student Progress. These surfaces must not depend on web-only delivery mechanisms.
- Backup/restore drill and credential-rotation runbook are complete before paid usage. This is a blocking gate for live payments, not a post-launch cleanup item.

## Quality gates for August 15, 2026

August 2026 should add gates for the student-paid surface:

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

Build the July 2026 product so the August 2026 product can attach cleanly, but do not build hidden August 2026 complexity unless it is cheap and structurally necessary.

Good July 2026 foundations:

- global Student account;
- payment abstractions that can later grant PaperPacks;
- provenance on graded work;
- separation between teacher-funded assignments and future student-funded practice.

Bad July 2026 overbuild:

- complete paper-pack state machine before public student launch;
- parent-payer flow before student commerce is active;
- result-sharing UI before self-practice exists;
- unsupported iOS purchase CTAs before the matching Apple IAP flow exists;
- deep analytics dashboards, polished progression reports, or reteaching-plan surfaces beyond Class Diagnosis and the basic weak-point view — these require more assignment history than the July beta will have produced.

## Summary principle

> July 2026 proves teacher trust. August 2026 monetizes student exam urgency.

The product should feel alive to students in July 2026 through assignments and feedback, but student-paid independent practice becomes the second launch moment, not the first.
