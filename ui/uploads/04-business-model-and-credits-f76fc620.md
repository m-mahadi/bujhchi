# Bujhchi — Business Model and Credits

## Current stance

**Bujhchi should monetize teachers and students differently because they buy different kinds of value.**

- **Teachers** pay for an active classroom system: batches, assignments, student tracking, and AI-assisted checking.
- **Students** pay for self-practice: full past papers they can unlock, complete, and keep for revision.

The two money systems should stay separate:

- teacher side uses **answer-check credits**;
- student side uses **paper packs**.

This is the first business-model hypothesis and should be revisited after real usage and cost data arrive. It is staged: teacher billing is active for the July 23 teacher launch; student paper packs activate in the August 15 student-practice launch.


## Release activation

### July 23 teacher beta / private launch

Active money system:

- teacher platform plan;
- included teacher answer-check credits;
- teacher top-up credits;
- held-batch behavior when credits or plan access are insufficient.

Student paid self-practice is **not active** in July. Students may see a Practice Papers coming-soon surface, but they cannot yet buy paper packs or run independent paid practice.

### August 15 student practice launch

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

A **future** intentional extra AI check may cost another credit, such as optional re-grading or additional analysis introduced after V1. Routine assignment-grade override / re-grading is not part of the July teacher launch.

### When teacher credits are consumed

Teacher credits should be consumed **after an assignment deadline closes and submitted answers are batch-processed**, not when the assignment is created.

The system should show:

- an **estimated maximum usage** before publishing, based on assigned students × graded answer items;
- the **actual usage** after the deadline, based only on submitted answers that were graded.

Example:

- estimated maximum usage: 500 checks;
- actual submitted usage after deadline: 438 checks.

This is fairer to teachers and aligns billing with real completed work.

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

## Student business model — August 15 student-practice launch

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

### Parent as payer — August 15 student-practice launch

Parent / guardian is not an active V1 product role, but Bujhchi should assume that a parent may often be the real payer for student self-practice.

V1 should therefore support:

- student as user;
- external payer completing the payment;
- purchased pack landing on the student account.

The product should solve **payer ≠ user** without requiring a full parent account in V1.

## Recommended practice vs assignments — August 15 student-practice launch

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

### Teacher pricing metrics

- teacher plan purchase rate after signup;
- first learning-loop completion rate after purchase;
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
- refund/support adjustment rate;
- AI cost per completed paper.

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

### Student-side real-time economics — August 15 student-practice launch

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
