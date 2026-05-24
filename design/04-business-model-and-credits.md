# Bujhchi — Business Model and Credits

## Current stance

**Bujhchi should monetize teachers and students differently because they buy different kinds of value.**

- **Teachers** pay for an active classroom system: batches, assignments, student tracking, and AI-assisted checking.
- **Students** pay for self-practice: full past papers they can unlock, complete, and keep for revision.

The two money systems should stay separate:

- teacher side uses **answer-check credits**;
- student side uses **paper packs**.

This is the first business-model hypothesis and should be revisited after real usage and cost data arrive. It is staged: teacher billing is active for the July 23, 2026 teacher launch; student paper packs activate in the August 15, 2026 student-practice launch.


## Release activation

### July 23, 2026 teacher beta / private launch

Active money system:

- teacher platform plan;
- included teacher answer-check credits;
- teacher top-up credits;
- held-batch behavior when credits or plan access are insufficient.

Student paid self-practice is **not active** in July 2026. Students may see a Practice Papers coming-soon surface, but they cannot yet buy paper packs or run independent paid practice.

### August 15, 2026 student practice launch

Active money system expands to include:

- student paper packs;
- one lifetime two-question trial;
- parent / external payer checkout path;
- teacher-recommended full-paper practice;
- optional student-controlled self-practice result sharing.

## Core pricing principle

### Pricing model decision

The V1 pricing model should stay a **clean hybrid**:

- teacher access is anchored by one simple 30-day platform plan;
- teacher AI checking is governed by answer-check credits;
- student self-practice is sold as paper packs, not question credits;
- Bujhchi measures real AI cost, credit usage, and conversion before adding more tiers.

This is intentionally not seat-based pricing. Teacher value does not scale cleanly with teacher seats, and student count alone does not capture AI cost. It is also not pure usage pricing, because teachers need a predictable classroom workspace and pure pay-per-answer could create bill shock before they trust the product.

The hybrid should be transparent:

- the plan buys access to the classroom intelligence system;
- credits buy completed teacher-side answer checks;
- paper packs buy student-controlled full-paper practice;
- no hidden overage should appear after a teacher thinks they bought a fixed package.

If usage data later shows a strong split between light and heavy teachers, Bujhchi can add a second teacher tier. V1 should avoid multi-tier packaging until real activation, top-up, and retention data exists.

### Teachers

Teachers are not paying only for grading and not only for software access.

They are paying for:

> **a system that checks assignments and turns those checks into usable student-progress intelligence.**

The business model should therefore combine:

1. a **30-day teacher platform plan**;
2. **included monthly checking credits**;
3. optional **top-up checking credits** for larger teachers or heavier use.

### Students

Students should not see question-level credits.

They think in:

> **full papers practiced**

So the student business model should sell:

1. **paper packs**;
2. with one paper consumed when a full paper is successfully unlocked / set up;
3. and permanent access to already-unlocked papers for later completion and revision.

## Teacher business model

### Teacher base plan

Initial V1 hypothesis:

> **Tk 2,000 for 30 days**

The plan includes:

- active teacher workspace;
- batch / class management;
- student tracking and weak-point visibility;
- assignment creation tools;
- access to historical teacher-side data while the plan is active;
- **500 included answer-check credits** for that 30-day period.

### What one teacher credit means

> **1 teacher credit = 1 completed AI check of 1 student answer item**

Examples:

- 10 graded answer items × 50 submitted students = **500 credits**
- 8 graded answer items × 37 submitted students = **296 credits**

The teacher-facing unit should be simple:

> **answer checks**

not raw API calls, tokens, or hidden model routes.

### What is included inside one teacher credit

One credit pays for one completed answer check, including the normal outputs produced from that check:

- grading result;
- student feedback;
- weak-point / problem-area tags;
- teacher-visible result;
- downstream analytics generated from that already-completed check.

If Bujhchi reaches an **input-side unreadable** verdict after attempting the check, the answer still consumes one teacher credit because a real grading attempt was performed against unusable submitted input.

Examples:

- blurry or cropped answer photo;
- wrong page;
- answer image genuinely too poor to interpret.

If Bujhchi suffers a **system-side failure** before delivering a real grading verdict, the teacher should not be charged for that failed check or the credit should be restored automatically.

The teacher should **not** pay extra for:

- viewing a result again later;
- viewing analytics based on already-checked work;
- internal system retries required to successfully complete the original promised check.

A **future** intentional extra AI check may cost another credit, such as optional re-grading or additional analysis introduced after V1. Routine assignment-grade override / re-grading is not part of the July 2026 teacher launch.

### When teacher credits are consumed

Teacher credits should be consumed **after an assignment deadline closes and submitted answers are batch-processed**, not when the assignment is created.

The system should show:

- an **estimated maximum usage** before publishing, based on assigned students × graded answer items;
- the **actual usage** after the deadline, based only on submitted answers that were graded.

Example:

- estimated maximum usage: 500 checks;
- actual submitted usage after deadline: 438 checks.

This is fairer to teachers and aligns billing with real completed work.

**What counts as a submitted answer:** for actual usage, only answer-uploads that exist at the deadline and reach AI grading are billable. Blank/unattempted questions and `missed_not_submitted` students do not consume credits. An unreadable input-side verdict does consume a credit (Bujhchi performed the check); a system-side failure does not.

**Plan-period attribution rule:** a credit spend attaches to the plan period that is active at the moment the batch begins processing, not at publish time. If a teacher publishes in plan period N but the deadline falls in plan period N+1 after renewal, the actual checks are billed against period N+1's included credits first, then period N+1's available top-up lots. Included credits from the prior period N do not retroactively cover later processing.

**Top-up spend order:** within a single processing run, included credits are consumed first, then top-up lots in **earliest-expiry-first** order (FEFO — First Expiry, First Out, by `expires_at` ascending). When two top-up lots share the same expiry, the lot with the earlier `created_at` is spent first, with `id` as a final deterministic tie-breaker. This is the authoritative ordering rule referenced in `11-database-schema.md` and the credit-ledger implementation. Note: this is FEFO, not classic FIFO by creation date. Earlier-purchased lots may be spent AFTER a later-purchased lot if the later lot expires sooner.

If one assignment is sent to multiple classroom batches, each classroom batch should be processed as a complete unit:

- Bujhchi may process Batch A if the teacher has enough credits for all submitted answers in Batch A;
- if the teacher does not have enough credits for Batch B, Batch B should be held until the teacher tops up;
- Bujhchi should **not** partially grade only some students inside the same classroom batch.

The teacher should be told clearly when a batch is held and exactly how many additional credits are needed to process it.

If a classroom batch is held for insufficient credits:

- Bujhchi should show a persistent, hard-to-miss dashboard banner;
- Bujhchi should keep an unresolved in-app notification visible until the hold is resolved;
- the banner should state the held batch and the missing credits;
- after a successful top-up, the teacher should still manually choose **Process now**;
- the post-top-up success flow should surface the now-affordable held batch and offer **Process now** immediately.

Students in a held classroom batch should not see an indefinite generic "processing" state, whether the hold is caused by insufficient credits or an inactive teacher plan. They should see a truthful delayed-results state such as:

> **Awaiting teacher processing**

so a teacher-side payment hold does not look like a Bujhchi system failure.

### Included monthly credits

The teacher plan includes:

> **500 credits per 30-day plan period**

These included credits:

- are part of the monthly plan;
- are consumed before any top-up credits;
- reset / expire when that 30-day plan period ends;
- do **not** roll over.

The 500-credit amount is intentional:

- large enough for one meaningful real assignment for one medium batch;
- small enough that the target teacher with 50–100 students and weekly assignments will usually need additional credits.

### Teacher top-up credits

Teachers may buy additional answer-check credits in top-up blocks.

Initial V1 hypothesis:

| Top-up credits | Price | Effective price per credit |
|---:|---:|---:|
| 500 | Tk 1,000 | Tk 2.00 |
| 1,500 | Tk 2,700 | Tk 1.80 |
| 3,000 | Tk 5,100 | Tk 1.70 |
| 5,000 | Tk 8,000 | Tk 1.60 |

This gives a modest volume discount while preserving strong teacher-side gross margins under the measured batch-processing cost assumptions.

Teachers should also be able to receive a **usage recommendation** during onboarding or purchase:

- number of students;
- number of batches;
- expected assignments per month;
- average graded answer items per assignment.

Bujhchi should calculate the expected monthly need, pre-fill a recommended top-up amount, and then let the teacher adjust upward or downward in **500-credit increments**.

### Teacher top-up expiry

Purchased teacher top-up credits should:

- remain valid for **90 calendar days from purchase**;
- not disappear at the end of the same month;
- be spent only after included monthly credits are used;
- remain unusable while the teacher platform plan is inactive.

This is better than monthly top-up expiry because:

- teacher usage can be bursty around holidays, exams, and calendar disruptions;
- bigger packs become safer to buy;
- remaining credits create a natural reason to renew the platform plan later.

The 90-day expiry clock does **not** pause while the teacher plan is inactive.

**Edge case — top-up expires while a batch is held:** A teacher may have a batch held for insufficient credits or inactive plan, top up to cover it, and then leave it held long enough for the top-up to expire on day 90. If the top-up lot expires before the teacher presses **Process now**, the credits are gone and the batch returns to held until the teacher tops up again. The product must warn the teacher in advance:

- show top-up expiry dates on held-batch banners;
- send a notification at T-7 days and T-1 day before any top-up expires while a held batch is unresolved;
- the post-top-up success prompt with **Process now** is intentional to minimize this scenario.

This is harsh on the teacher but matches the "credits expire on calendar, not on use" rule and prevents indefinite parking of held batches. If a teacher loses credits this way after acting in good faith, an admin manual-grant restoration is the supported recovery path, not a hidden refund.

### What happens when a teacher plan expires

When the 30-day teacher plan ends:

- **all active workspace access stops immediately**;
- the teacher cannot create new assignments;
- the teacher cannot use tracking dashboards;
- the teacher cannot access student progress views;
- the teacher cannot spend included or top-up credits.

However:

- nothing is deleted;
- batches, assignments, student history, and analytics remain preserved;
- unused top-up credits remain preserved until their normal 90-day calendar expiry;
- the teacher regains access by renewing the platform plan.

If a classroom batch was held while the plan was inactive, renewal alone does not automatically spend credits. The teacher must still press **Process now** for that batch after regaining access.

The principle is:

> **Bujhchi preserves the teacher's data, but access to the live classroom intelligence system requires an active plan.**

### Plan renewal timing edge cases

**Early renewal (before current period ends):** the new 30-day period begins when the current one ends, not immediately. The new 500 included credits become available at the rollover. A teacher who renews on day 28 of period N does not get 1,000 included credits for the remaining 2 days — included credits do not stack across periods.

**Late renewal (after a gap):** the lost included credits from the missed period are not restored. The teacher's preserved top-up credits become spendable again on renewal, subject to their unchanged 90-day expiry clock.

**Renewal with a queued held batch:** the held batch does not auto-process on renewal. Held-batch state is independent of plan renewal — the teacher must explicitly press **Process now** after renewing, and the batch's eligibility (active plan + sufficient credits) is re-validated at that moment.

### Account suspension

When a teacher account is suspended (ToS violation, payment fraud, or admin action):

- top-up credits remain on the ledger but are not spendable;
- in-flight batches are placed in a `held` state with a suspension reason;
- on un-suspension, any unexpired top-up credits become spendable again with the original expiry dates honored (the suspension period does not pause the 90-day clock);
- if suspension is permanent, any unspent credits are written off in the ledger as part of the suspension audit record — there is no automatic refund.

Suspension is distinct from plan expiry. A suspended teacher with an active plan still cannot use the workspace.

## Student business model — August 15, 2026 student-practice launch

### Student pricing unit

Students should buy:

> **paper packs**

not answer-check credits.

This is because:

- students naturally think in full papers;
- parents understand paper packs more easily than credits;
- papers are a better unit for revision planning;
- question-level student credits could run out mid-paper and create a hostile experience.

### Student paper packs

Initial V1 hypothesis:

| Pack | Price | Positioning |
|---:|---:|---|
| 3 papers | Tk 399 | starter pack |
| 5 papers | Tk 599 | most popular |
| 10 papers | Tk 999 | best value |

The 5-paper pack should be the default highlighted option because it maps naturally to roughly one paper per week plus one extra inside a 30-day practice cycle.

The larger packs receive a visible discount because:

- bigger purchases increase revenue per buyer;
- students and parents expect volume discounts;
- committed students should be rewarded for a larger monthly revision plan.

### Channel pricing

The web purchase ladder is the canonical V1 student pricing ladder for the Bangladesh market.

- web purchases may use local payment rails such as SSLCOMMERZ / bKash;
- native iOS may offer Apple in-app-purchase versions at higher store-compatible price points;
- regardless of purchase channel, the resulting paper-pack entitlement belongs to the same student account and is available across platforms after login.

**Pack equivalence across channels:** Apple IAP SKUs must map 1:1 to web pack sizes (3, 5, 10 papers). Different prices per channel are acceptable; different pack contents per channel are not. A 5-paper iOS pack and a 5-paper web pack must grant identical entitlements. Gross-margin tracking segments by channel so that the Apple-tax-inflated price points do not contaminate margin signal from the web ladder.

**Refund-by-payer rule:** when the parent / external payer paid via SSLCOMMERZ token redemption, refund requests within the 3-day window may be initiated by the student (account holder) or by the external payer using the original payment receipt. Apple IAP refunds always route through Apple's refund system, not Bujhchi support; the Apple-issued refund triggers a `revoked` fulfillment via webhook, not a Bujhchi-side manual refund.

### When a student paper is consumed

> **A paper is consumed when setup succeeds and one full student-supplied paper is activated for self-practice.**

It still counts as one paper even if the student later abandons it before completion.

This rule is appropriate because:

- setup itself creates value;
- it prevents abuse through unlimited paper setup and sampling;
- it gives the paper-pack model a clear definition.

### Fair exceptions to paper consumption

Two exceptions should exist:

1. **System failure**
   - if Bujhchi fails to set up the student-supplied paper correctly, the paper should not be consumed;
2. **Short undo window before use**
   - if the student realizes immediately that they uploaded the wrong paper, they may discard it within a short window such as 10 minutes **provided no answer has yet been submitted**.

### Student paper-pack expiry

Unused paper unlocks should expire after:

> **30 days**

The reason is not merely commercial. The product is meant to support an active revision rhythm, and a 30-day window encourages students to actually practice rather than hoard papers indefinitely.

However:

- once a student-supplied paper has been successfully set up, that paper remains available permanently;
- the student may pause it, finish it later, revisit feedback, and use it for revision even after the unused pack balance expires.

So the rule is:

| Item | Expiry |
|---|---:|
| Unused paper unlocks | 30 days after purchase |
| Already-set-up paper sessions | remain available for completion and revision |

### Student free trial

Before the student has ever paid, Bujhchi may offer:

- one lifetime free trial per student account;
- the first two questions of one paper only.

If the student buys a pack while continuing that same trial session and proceeds to question 3:

- the existing trial session converts into a paid unlocked paper;
- one paper from the purchased pack is consumed;
- after first payment, no future free-trial eligibility remains.

For V1, continuing the same trial paper means continuing the **same existing trial session**, not merely uploading the same exam paper again later.

If the student buys a pack while a trial paper exists, Bujhchi should ask whether they want to:

- continue that trial paper;
- or start a different paid paper.

If they start a different paid paper:

- the old trial paper remains in history labeled **Trial**;
- it does not consume a paid unlock;
- if still unconverted 30 days after trial-session creation, it moves to archive.

Student paper history should be organized automatically by subject so later revision papers remain easy to find.

### Parent as payer — August 15, 2026 student-practice launch

Parent / guardian is not an active V1 product role, but Bujhchi should assume that a parent may often be the real payer for student self-practice.

V1 should therefore support:

- student as user;
- external payer completing the payment;
- purchased pack landing on the student account.

The product should solve **payer ≠ user** without requiring a full parent account in V1.

## Recommended practice vs assignments — August 15, 2026 student-practice launch

Bujhchi should preserve a clean economic boundary:

### Teacher-funded assignment

- teacher selects topic-focused work or custom question sets;
- teacher pays using answer-check credits;
- students are expected to complete it;
- results automatically feed teacher tracking.

### Student-funded self-practice

- student chooses a full paper;
- student pays using a paper pack;
- private by default;
- may be shared later with a connected teacher.

### Teacher-recommended practice

- teacher may recommend a **full paper** for exam revision;
- student chooses whether to do it;
- student pays using their own paper pack;
- student may choose to share the result back with the connected teacher;
- because the student pays, the result is **private by default** and becomes visible to the teacher only if the student explicitly shares it;
- sharing does not expose the student's raw self-practice mark scheme file to the teacher;
- even when shared, it stays separate from teacher batch analytics and does not feed the teacher's assignment-tracking metrics.

Teacher-recommended practice should be limited to **full papers**, not arbitrary custom question sets, so it does not become a loophole that cannibalizes teacher-funded assignments.

## Pricing health metrics

Pricing should be treated as a product system. Bujhchi should review the following metrics weekly during beta and at least monthly after launch.

### SaaS metric definitions for V1

Use cohort-based definitions, not vanity totals:

| Metric | Definition | Primary decision it supports |
|---|---|---|
| Teacher activation | A teacher purchases or renews a paid plan. | Whether signup-to-purchase conversion and plan renewal are working. |
| Teacher repeat-use retention | Activated teacher completes a second learning loop within 14 and 30 days. | Whether the product is becoming a recurring classroom workflow. |
| Teacher churn | Teacher had a paid plan in the previous 30-day period and does not renew within the expected renewal window. | Whether pricing, trust, or workflow value is failing after first use. |
| Included-credit utilization | Included credits consumed / included credits granted in a plan period. Segment by whether the teacher has completed at least one learning loop. | Whether 500 included credits is too high, too low, or blocked by activation friction. |
| Top-up conversion | Teachers who buy at least one top-up / active paid teachers, with a separate first-top-up rate among activated teachers. | Whether heavy users accept the hybrid model. |
| Held-batch recovery | Held-insufficient-credit batches that become processed after top-up / held-insufficient-credit batches. | Whether credit friction is recoverable or killing value moments. |
| Teacher gross margin | (Realized teacher credit revenue - AI/provider cost for teacher checks) / realized teacher credit revenue. | Whether credit pricing and model routing are economically safe. |
| Student practice activation | Student completes a trial or paid self-practice answer and opens feedback. | Whether the August 2026 self-practice value moment works. |
| Paid student repeat practice | Paid student starts another paid paper within 14 and 30 days of first paid paper start. | Whether paper packs create repeat exam-prep behavior. |
| Student gross margin | (Paper-pack revenue recognized against completed papers - AI/provider cost for those papers) / recognized paper-pack revenue. | Whether pack prices cover real self-practice cost. |

For all revenue metrics, segment by signup/purchase cohort, acquisition channel, subject/board where useful, price-book version, discount/founder-offer cohort, and whether any admin grant or refund touched the account.

### Teacher pricing metrics

- teacher plan purchase rate after signup;
- first learning-loop completion rate after purchase;
- teacher repeat-use retention within 14 and 30 days;
- teacher renewal rate and churn by plan-period cohort;
- included-credit utilization by plan period;
- percentage of active teachers who hit zero credits;
- first top-up conversion rate;
- top-up pack distribution;
- held-insufficient-credit rate;
- held-to-top-up-to-process resolution rate;
- average time a batch remains held for credits;
- credit consumption per active teacher per 30-day period;
- realized teacher revenue per graded answer;
- AI cost per graded answer;
- teacher gross margin by price-book / discount cohort;
- refund, restoration, and admin-adjustment rate.

### Student pricing metrics

- coming-soon interest to trial start;
- trial started to feedback opened;
- trial feedback opened to paid pack purchase;
- 3-pack / 5-pack / 10-pack mix;
- paid pack purchase to first paid paper started;
- paid paper started to paid feedback opened;
- papers consumed per purchased pack;
- repeat paper-pack purchase within 14 and 30 days;
- paid student repeat-practice rate within 14 and 30 days;
- refund/support adjustment rate;
- AI cost per completed paper;
- student gross margin by pack, channel, and discount cohort.

### Pricing decision rules

- If included credits are mostly unused but teacher retention is strong, do not raise prices first; consider whether 500 included credits is too generous or whether teachers need better activation.
- If many teachers hit held batches and then top up successfully, keep the hybrid model and consider a higher teacher tier later.
- If many teachers hit held batches but do not top up, improve warnings, recommended top-up sizing, and checkout flow before assuming the price is wrong.
- If AI cost per answer rises materially, adjust prompt routing, output caps, retry policy, or credit pricing before adding product complexity.
- If student trial-to-paid conversion is weak, improve the trial feedback value and paper setup reliability before discounting packs.
- Do not change list prices from a tiny beta sample. Use founder conversations for willingness-to-pay signal, then validate with real conversion and retention data.

### Discount and founder-offer guardrails

Founder-led selling may need manual offers, but discounts must not break credit economics.

- discounts should be time-bound or cohort-bound;
- every paid order should snapshot list price, discount, net price, pack size, credit quantity, validity window, and price-book version;
- avoid permanent hidden deals that make later support and renewal conversations confusing;
- avoid unlimited AI checking offers in V1;
- admin-granted credits should be auditable and should not become a shadow pricing system.

### Payment, refund, and manual-grant integrity

Money and entitlements should be treated as ledgers, not editable counters.

- A successful payment may create only one durable benefit: one teacher plan period, one top-up credit lot, or one student paper pack.
- Fulfillment must use the purchase order's item snapshot, not the current pricing table.
- Webhook replays, duplicate provider callbacks, browser refreshes, or support retries must not create duplicate benefits.
- Manual admin grants should be visibly separate from paid purchases in ledgers, analytics, and receipts.
- Refunds should be represented by explicit refund/reversal records and admin audit logs, not by quietly editing historical orders.
- Credit restores after system-side grading failures should be positive ledger transactions against the original affected lot where possible.
- If restoration cannot be tied to an original lot, use an auditable admin grant rather than inventing a hidden balance correction.

#### Manual refund policy

V1 refunds are admin-only and manual.

Refunds are allowed only within 3 days of payment and only before meaningful use of the purchased benefit:

- teacher plan: refundable only if no assignment has been processed under that plan period;
- teacher top-up credits: refundable only if no credits from that top-up lot have been spent;
- student paper pack: refundable only if no paper from that pack has been consumed or converted from trial-to-paid.

**All-or-nothing rule:** the top-up and paper-pack refund rules are intentionally binary. A teacher who spends 1 of 5,000 top-up credits and then requests a refund is denied. This is the V1 stance — partial-spend refunds are not automated. If a customer outcome requires partial restoration (provider failure mid-flow, founder goodwill, support compensation), use an explicit admin manual-grant of credits or a fresh smaller pack rather than a partial refund. Manual-grant credits must be tagged separately in the ledger so they do not pollute gross-margin and conversion cohorts.

**Refund-in-flight race:** if a refund is approved while a deadline-close job is queued, the system must prevent the held-or-queued batch from spending the refunded lot. The refund RPC must acquire a row-level lock on the credit lot and verify zero spends in the same transaction before writing the refund record. If the deadline-close job has already spent any credits from that lot, the refund must be denied even if it was approved earlier in the support workflow.

**Denied refund recording:** all refund decisions — approved and denied — must be written to `admin_audit_logs` with the decision rationale and the actor. Denied refunds for the same purchase order are not allowed to be retried more than twice within the 3-day window without explicit senior-admin escalation. This prevents support fatigue and pattern-abuse.

The detailed state-machine implications live in `07-state-machines-submission-and-payment.md`.

#### Admin-granted self-practice sessions

Admin-granted self-practice sessions are allowed only as support compensation or founder-led launch support.

Rules:

- only an admin/support operator can grant them through service/admin tooling;
- valid V1 reasons are payment-provider failure, support compensation for a system-side practice failure, founder-led launch offer, or explicitly approved manual goodwill;
- they must be created through audited admin/service tooling;
- they should use `self_practice_sessions.funding_type = 'admin_granted'`;
- they should not reset or consume the student's one-lifetime free trial eligibility;
- they must be excluded from clean paid conversion, repeat-practice, and gross-margin cohorts unless a report explicitly includes admin-granted usage;
- student-facing history may label them as support/admin-granted practice, but paid receipts should not present them as a paid paper-pack purchase.

Manual grants are allowed for launch support, founder offers, or payment-provider failures, but they must preserve pricing signal quality:

- record who granted it, why, and which teacher/student received it;
- tag it as admin/manual in analytics;
- avoid mixing manual grants with clean paid conversion, retention, top-up, or gross-margin cohorts.

## Cost and margin assumptions

The numeric examples below are planning placeholders from an earlier provider-pricing check. They must be refreshed before launch against current provider prices and, more importantly, against staging and production rows in `ai_provider_calls`.

Once real traffic exists, `ai_provider_calls` plus purchase/credit ledgers are the source of truth for unit economics.

### Teacher-side batch-processing economics

Using the earlier planning assumptions of:

- 5,000 input tokens;
- 2,000 output tokens;
- batch processing;

the rough batch-processing cost is approximately:

- **Tk 0.26** per answer on the cheap path;
- **Tk 0.31** per answer at an 80% cheap / 20% strong-model blend.

This supports teacher top-up prices down to roughly **Tk 1.60 / answer check** while still preserving approximately 80% gross margin under those assumptions.

### Student-side real-time economics — August 15, 2026 student-practice launch

Using the earlier planning assumptions and conservative real-time processing, a normal student full paper was estimated around:

> **Tk 33–35 per paper**

This estimate includes:

- a pessimistic grading mix for a quantitative paper;
- a rough allowance for one-time paper setup cost.

At the proposed student pricing ladder:

- 3-pack: Tk 399;
- 5-pack: Tk 599;
- 10-pack: Tk 999;

the approximate paper-level gross margins remain healthy under the same assumptions.

### Important caveat

All prices remain hypotheses until Bujhchi measures real production usage:

- true tokens per answer;
- actual routing mix between cheap and stronger models;
- real setup cost per paper;
- support / payment overhead;
- subject-level variation.

The biggest current cost uncertainty is **real answer-level token usage in production**, not the paper count itself.

### Subject-level cost variation policy

V1 pricing is flat across launch subjects. Bujhchi will not introduce per-subject pricing tiers during the July 23, 2026 teacher beta or the August 15, 2026 student-practice launch even if early `ai_provider_calls` data reveals that one subject costs materially more than another. The launch wedge depends on simple, comparable pricing across subjects.

If a subject's cost is so high that gross margin falls below the safety threshold under the flat ladder, the response is to restrict that subject's availability or to defer adding it as a launch subject, not to introduce a per-subject price. Per-subject pricing is a post-launch decision that requires real conversion data, not a launch-time complication.

### Trial-cost amortization in gross margin

Free-trial AI checks (2 questions) consume real provider cost but produce no direct revenue. The "Student gross margin" metric must include all trial AI spend in its denominator alongside paid pack revenue, segmented as:

- gross margin including trial cost (true unit economics);
- gross margin excluding trial cost (paid-only — useful for pricing decisions in isolation).

Trial cost should be tracked as a customer-acquisition spend line, not silently absorbed into paid margin. If trial-to-paid conversion is weak, the gross-margin-including-trial figure will reveal the leak before total cost data does.

## What is free

### For teachers while the plan is active

- batch creation and management;
- viewing past assignment results;
- viewing tracking dashboards;
- recommendation tools;
- re-reading historical feedback;
- analytics generated from already-paid answer checks.

### For students after a paper is unlocked

- pausing and resuming the paper;
- reviewing answers and feedback later;
- revisiting the unlocked paper for revision;
- viewing their own historical unlocked papers.

## Initial V1 summary

### Teacher side

- **Tk 2,000 / 30 days**
- includes **500 monthly answer-check credits**
- top-ups sold in discounted packs
- top-ups valid for **90 calendar days from purchase**
- inactive plan = workspace locked, data preserved

### Student side

- **3 / 5 / 10 paper packs**
- initial prices: **Tk 399 / 599 / 999**
- unused papers expire after **30 days**
- unlocked papers remain available permanently

## Open questions to revisit later

1. Should teacher plan pricing eventually have more than one tier, or remain one plan plus top-ups?
2. Should top-up discounts change once real teacher usage data arrives?
3. Should student pack pricing remain flat across subjects, or do some subjects eventually require different economics?
4. Should future student features such as re-checking rewritten answers or follow-up AI explanations consume an additional balance?
5. Should student unused-paper expiry ever support renewal-based rollover or extensions?
6. Should Bujhchi later add explicit subscriptions rather than manual 30-day renewals if local payment rails support it cleanly?
