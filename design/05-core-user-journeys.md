# Bujhchi — Core User Journeys

## Scope of this note

This note defines the **primary paths** for Bujhchi V1, with release staging called out where needed.

It covers the happy path for each journey and calls out the one primary alternative path where it is unavoidable to understand how the journey resolves — specifically the held-batch flow that runs through Journeys 6, 11, and 12.

It is intentionally not about:

- system errors and retries;
- permission disputes;
- support escalations;
- unusual or adversarial states.

Those should be designed later.

The purpose here is to capture the cleanest intended path through the product for the journeys that matter most, with enough held-state context that implementation can be coherent across the three journeys that share that state.


## Release staging inside this note

### July 23, 2026 teacher beta / private launch

Active journeys:

- Journey 1 through Journey 12, except rich interactive onboarding may be simplified to video / walkthrough if schedule requires;
- student assignment participation and feedback;
- teacher payments, credits, top-ups, and renewal.

Student self-practice should appear only as a **Practice Papers — Coming Soon** shell in July 2026.

### August 15, 2026 student-practice launch

Active journeys:

- Journey 13 through Journey 18;
- student paper packs;
- free two-question trial;
- full-paper self-practice;
- teacher-recommended full-paper practice;
- optional student-controlled result sharing with connected teachers.

## Journey 1 — Teacher understands Bujhchi and activates

### Goal

Help a new teacher understand the value of Bujhchi **before** asking them to pay, while still requiring payment before real product use begins.

### Happy path

1. Teacher signs up.
2. Bujhchi starts a guided interactive onboarding experience.
3. The teacher is walked through a simulated version of the real workflow:
   - sees how an assignment is created;
   - sees students submit work;
   - sees grading complete;
   - sees student results;
   - fast-forwards across repeated work;
   - sees how weak-point tracking becomes useful over time.
4. The teacher can skip the walkthrough, but the product should strongly encourage completing it because it explains what Bujhchi actually does.
5. After the guided experience, Bujhchi asks the teacher to activate the real workspace.
6. Teacher pays for the 30-day teacher plan.
7. Teacher enters an active workspace and can begin real setup.

### Product principle

The teacher should not first meet Bujhchi through an empty analytics dashboard.

They should first experience:

> **what grading turns into after Bujhchi has watched a class over time.**

For beta / private launch, this richer interactive simulation is preferred but not critical-path. If schedule becomes tight, Bujhchi may initially use a lighter explainer video or walkthrough plus a strong sample insight screen, then upgrade the onboarding experience later.

## Journey 2 — Teacher creates the first real batch

### Goal

Let the teacher create the first operating unit of the product: a real classroom batch.

### Happy path

1. Teacher enters the active workspace after payment.
2. Teacher creates a batch / class.
3. Teacher gives it the practical details needed to distinguish it from other batches, such as subject and batch name.
4. Bujhchi creates a join path for that batch, such as a shareable link or code.
5. Teacher shares the batch join path with students.

### Product principle

The batch is not just a label.

It is the teacher's real operating unit for:

- students;
- assignments;
- progress;
- weak-point tracking.

## Journey 3 — Student joins a teacher batch

### Goal

Let a student connect their global Bujhchi account to a teacher's batch.

### Happy path

1. Student receives the teacher's batch join link / code.
2. Student signs up for a free Bujhchi account or logs in.
3. Student requests to join the batch.
4. Teacher accepts the request.
5. The batch appears inside the student's account.

### Product principle

Students are global Bujhchi users, not children of one teacher account.

A student may belong to:

- multiple batches;
- from multiple teachers;
- including multiple batches under the same teacher.

## Journey 4 — Teacher creates a topic assignment

### Goal

Let a teacher turn topic-wise material into a usable assignment without doing clerical extraction work manually.

### Happy path

1. Teacher chooses to create a new assignment.
2. Teacher uploads:
   - a topic-wise question paper;
   - the matching topic-wise mark scheme.
3. Bujhchi automatically extracts the available questions / answer items from the uploaded materials.
4. Bujhchi shows the extracted questions, subparts, and marks to the teacher.
5. Teacher may correct any extracted question structure, subpart split, or max-mark mistake before assigning.
6. Teacher selects the questions they want to include in this assignment.
7. Bujhchi shows a preview of the assignment as students will see it.
8. Teacher confirms the assignment content.
9. Teacher chooses one or more batches.
10. Teacher sets the assignment deadline.
11. Before publishing, Bujhchi shows the **maximum possible** answer-check usage based on:
    - selected answer items;
    - number of assigned students.

    This is a preview only. Credits are not reserved at publish time. Actual credit consumption happens at deadline close, based on checks actually submitted. The preview intentionally uses the maximum so the teacher can verify their balance covers the worst case before committing.
12. Teacher publishes the assignment.

### Product principle

The teacher should make **pedagogical choices**:

- which questions;
- for which batch;
- by what deadline.

Bujhchi should remove the clerical burden of manually turning uploaded source material into assignment structure.

## Journey 5 — Student completes a teacher assignment

### Goal

Let students complete teacher-assigned work using the same natural workflow they already understand: writing by hand.

### Happy path

1. Student sees the new assignment inside Bujhchi.
2. Student opens the assignment.
3. For each assigned question:
   - the student writes the answer by hand in their notebook / copy;
   - takes the needed photo or photos for that answer;
   - uploads the answer image set for that question.
4. The student continues question by question until the assignment is complete.
5. The student submits before the deadline.
6. After the deadline, the assignment enters batch processing.
7. Once processing finishes, the student automatically receives feedback for each submitted question.
8. The feedback explains:
   - what was correct;
   - what was wrong;
   - how marks were awarded or lost;
   - the subpart-level breakdown inside the full-question answer.

### Product principle

V1 is **photo-first** because students already solve on paper.

Question-by-question submission is intentional because it:

- keeps grading cleaner;
- reduces unnecessary image context;
- makes downstream tracking more precise.

Question-by-question does **not** mean one image only. A long answer may contain multiple photos while still remaining one logical answer for one assigned question.

## Journey 5b — Student reviews their assignment feedback

### Goal

Let students understand exactly where they gained and lost marks, question by question, so the feedback is a learning event and not just a score.

### Happy path

1. Student receives an in-app notification that feedback is ready for the assignment.
2. Student opens the assignment result.
3. For each submitted question, Bujhchi shows:
   - the student's uploaded answer image;
   - the marks awarded and the maximum available;
   - which subparts were correct, partially correct, or wrong;
   - what mark-scheme criteria were met and which were not;
   - a plain-language explanation of where marks were lost.
4. The student can move through each question's feedback at their own pace.
5. The student can see their total marks and percentage for the assignment.
6. The student can return to the feedback at any later time.

### Product principle

The feedback screen is not a receipt. It is the pedagogical payload that justifies the entire workflow.

Students should leave the feedback screen understanding specifically what they need to write differently next time — not only that they lost marks.

## Journey 6 — Assignment closes and Bujhchi processes a classroom batch

### Goal

Turn submitted assignment answers into feedback and tracking with no routine teacher intervention.

### Happy path

1. Assignment deadline arrives.
2. For each classroom batch, Bujhchi counts the actual submitted answer checks needed.
3. If the teacher has enough credits for that classroom batch:
   - Bujhchi sends the whole classroom batch for batch processing;
   - teacher credits are consumed based on actual submitted checks.
4. Students receive their feedback automatically when processing finishes.
5. Teacher receives an in-app notification that results are ready.
6. Teacher may inspect results later if needed, but assignment-grade override is not part of the V1 workflow and routine review is not required before student feedback is released.

**Primary alternative path — held batch:**

If the classroom batch cannot process because of insufficient credits or an inactive plan, Bujhchi holds the batch and surfaces the state through:

- a persistent dashboard banner;
- an unresolved in-app notification.

Students in that held batch see a truthful waiting state — **Awaiting teacher processing** — not an indefinite generic "Processing..." label. This applies whether the hold is due to insufficient credits or an inactive plan.

The held batch resolves through the top-up journey (Journey 11) or plan renewal journey (Journey 12), after which the teacher presses **Process now** to release it.

### Product principle

Bujhchi should behave like a system teachers can trust, not like another checking queue they must babysit.

## Journey 7 — Teacher sees the post-assignment insight screen

### Goal

Make the teacher immediately feel the value that hired checking help cannot provide.

### Happy path

1. Teacher opens the completed assignment.
2. The first screen is not a raw gradebook.
3. The first screen is a class-diagnosis summary that answers:
   - what this assignment suggests the class understood;
   - where this assignment shows the class struggled;
   - which students may need attention;
   - which students overperformed, improved, or performed best.
4. Above the fold, the teacher sees:
   - a plain-language summary of the most important class pattern;
   - the top class weak points;
   - the students who appear to need attention most;
   - notable overperformers / improvers / best performers;
   - links into full results and deeper detail.
5. The teacher can drill down into:
   - assignment results;
   - per-question performance;
   - per-student history;
   - batch weak-point patterns.

### Product principle

The first post-grading teacher moment should prove:

> **Bujhchi did not just check papers. It noticed what the teacher did not have time to notice.**

## Journey 8 — Teacher sees one student's progress over time

### Goal

Let the teacher understand how one student is evolving across multiple assignments inside a specific batch, not just how they performed once.

### Happy path

1. Teacher opens a student from one of their own batches.
2. Bujhchi shows that student's assignment-based history **within the selected batch**.
3. The teacher sees:
   - repeated weak areas;
   - recent improvement or decline;
   - common mark-loss reasons;
   - assignment-by-assignment evidence supporting the pattern.
4. Teacher uses that view to understand what this specific student needs next.

### Product principle

The teacher's real pain is not only:

> **"Who scored badly today?"**

It is:

> **"What has this student repeatedly not understood over time?"**

## Journey 9 — Teacher sees batch progress over time

### Goal

Let the teacher understand how an entire batch is developing across repeated assignments.

### Happy path

1. Teacher opens a batch.
2. Teacher views the accumulated weak-point picture across that batch's assignment history.
3. Bujhchi shows:
   - recurring class-wide weak areas;
   - topics that are improving;
   - topics that continue to need attention;
   - the evidence trail across assignments.
4. Teacher uses the view to adjust future teaching and assignments.

### Product principle

The assignment result is the receipt.

The longitudinal batch picture is part of the actual product.

## Journey 10 — Teacher reuses an assignment in another batch

### Goal

Let teachers benefit from assignment reuse across the many batches they often teach.

### Happy path

1. Teacher opens a previously created assignment.
2. Teacher chooses to assign it to another batch.
3. Teacher selects the new batch and deadline.
4. Bujhchi shows the estimated maximum answer-check usage for that batch.
5. Teacher publishes the reused assignment.

### Product principle

Assignments belong to the teacher and should be reusable across batches without rebuilding the same work.

## Journey 11 — Teacher buys top-up credits

### Goal

Let a teacher continue using Bujhchi smoothly when their assignment usage exceeds the included monthly credits.

### Happy path

1. Teacher sees that remaining credits are low or that one classroom batch cannot be processed yet.
2. Bujhchi shows:
   - current balance;
   - required credits;
   - available top-up options.
3. Teacher selects a top-up pack.
4. Teacher completes payment.
5. Credits appear in the teacher account.
6. Any held classroom batch that is now fully affordable can be released when the teacher presses **Process now**.

If a batch is held, Bujhchi should keep the next action hard to miss through:

- a persistent dashboard banner;
- an unresolved in-app notification;
- and a post-top-up success prompt offering **Process now** for the now-affordable batch.

**Top-up expiry:** Top-up credits expire 90 days from purchase and do not pause during plan inactivity. Bujhchi must notify the teacher at T-7 days and T-1 day before any top-up lot expires, so credits are not silently lost while a batch sits held.

### Product principle

Top-up should feel like normal scale usage, not like an error state.

## Journey 12 — Teacher renews the active plan

### Goal

Let a teacher continue using the classroom intelligence system from one 30-day period to the next.

### Happy path

1. Teacher's 30-day plan is nearing expiry or has ended.
2. Bujhchi prompts renewal with increasing urgency as expiry approaches (see Journey 11 for notification cadence pattern).
3. Teacher pays for the next 30-day plan period.
4. Workspace access remains or becomes active again.
5. Teacher continues using batches, assignments, tracking, and any still-valid top-up credits.
6. If any classroom batch was held while the plan was inactive, the teacher presses **Process now** when they want it released.

Note: top-up credits purchased before the lapse retain their original 90-day expiry clock. If a held batch sits through a plan lapse long enough that its covering top-up credits expire before the teacher renews, the teacher may need to purchase additional credits. The notification system described in Journey 11 must fire on top-up expiry independent of plan status.

### Product principle

Bujhchi should make continuation easy because renewal is the normal monthly rhythm of the teacher product.

## Journey 13 — Student buys self-practice access *(August 15, 2026 student-practice launch)*

### Goal

Let students purchase self-practice in the unit they understand: full papers.

### Happy path

1. Student chooses a paper pack:
   - 3 papers;
   - 5 papers;
   - 10 papers.
2. Bujhchi starts checkout for that student account.
3. Payment can be completed:
   - directly on the same device;
   - or by an external payer using a shareable payment path.
4. Once payment succeeds, the purchased paper pack appears on the student's account.
5. Unused papers within the pack expire 30 days from the purchase date. Papers already unlocked and in use are permanently accessible regardless of pack expiry.

### Product principle

Support **payer ≠ user** without introducing a full parent account in V1.

## Journey 14 — Student tries self-practice before paying *(August 15, 2026 student-practice launch)*

### Goal

Let a student understand the value of self-practice before committing money.

### Happy path

1. Student chooses the free trial experience.
2. Student uploads:
   - one full question paper;
   - the matching mark scheme.
3. Bujhchi sets up the paper.
4. The student may practice **up to two questions** from that paper for free.
5. The student receives immediate feedback on those two questions.
6. To continue practicing beyond the free allowance, the student buys a paper pack.
7. If a trial session exists when the student buys a pack, Bujhchi asks whether they want to:
   - continue this trial paper;
   - or start a different paid paper.
8. If the student continues that same trial session and proceeds to **question 3**, the trial paper converts in place into a paid unlocked paper and one paper from the new pack is consumed.
9. If the student instead wants to begin a different paper, Bujhchi takes them into new-paper setup while keeping the old paper in history as a **Trial** paper.
10. If that trial paper remains unconverted **30 days after trial-session creation**, it moves from active history into archive.

### Product principle

The trial should demonstrate the real loop, not merely describe it.

The current V1 hypothesis is that solo students may need direct proof that Bujhchi can grade handwritten work before they trust the paid product.

## Journey 15 — Student self-practices a full paper *(August 15, 2026 student-practice launch)*

### Goal

Let a student use Bujhchi as a real revision tool outside teacher assignments.

### Happy path

1. Student has an active paper pack.
2. Student uploads:
   - one full question paper;
   - the matching mark scheme.
3. Bujhchi successfully sets up the student-supplied paper for self-practice.
4. One paper from the student's pack is consumed.
5. The student answers one full question at a time by hand.
6. For each question:
   - the student uploads the needed photo or photos of the handwritten answer;
   - Bujhchi grades it immediately;
   - Bujhchi shows:
     - what was correct;
     - what was wrong;
     - where marks were gained or lost;
     - subpart-level grading inside the full-question answer.
7. The student continues through the paper at their own pace.
8. The paper remains available permanently afterward for:
   - completion;
   - review;
   - revision.

### Product principle

Self-practice is an immediate learning mode, not a delayed teacher workflow.

## Journey 16 — Student revisits an old paper for revision *(August 15, 2026 student-practice launch)*

### Goal

Let previously unlocked papers remain valuable long after the first practice session.

### Happy path

1. Student opens their self-practice history.
2. Student chooses an already-set-up paper.
3. Student revisits:
   - prior answers;
   - feedback;
   - mark-loss explanations;
   - correct answer guidance.
4. Student uses the paper again for revision before exams.

### Product principle

A paper pack should create a durable personal revision library, not a one-time transaction.

Student paper history should be organized automatically by subject so old work stays easy to revisit later.

## Journey 17 — Teacher recommends full-paper practice *(August 15, 2026 student-practice launch)*

### Goal

Let teachers guide revision without converting student-paid practice into a disguised teacher assignment.

### Happy path

1. Teacher chooses **Recommend practice**.
2. Teacher chooses the target:
   - one student;
   - or a whole batch.
3. Teacher enters the paper details:
   - board;
   - subject;
   - paper code;
   - session / year.
4. Teacher may add a short note, such as what to focus on.
5. Bujhchi creates a recommendation card for the student.
6. Student sees the recommendation card in their account.
7. Student chooses whether to act on it.
8. If the student starts practice:
   - they upload the matching question paper and mark scheme into self-practice;
   - one student paper is consumed from their pack if required;
   - they practice privately.
9. After finishing, the student may explicitly choose to share the result back with the connected teacher.

### Product principle

Recommended practice is:

- teacher-guided;
- student-paid;
- private by default;
- full-paper only.

It is not a cheaper substitute for a teacher-funded assignment.

## Journey 18 — Student shares a self-practice result with a connected teacher *(August 15, 2026 student-practice launch)*

### Goal

Let a student voluntarily turn private self-practice into teacher-visible learning evidence.

### Happy path

1. Student completes a self-practice paper.
2. On the result screen, Bujhchi offers:
   - **Share this result with Teacher X**
   - Teacher X must be a connected teacher in V1.
3. Student chooses to share.
4. The teacher can now view the shared result / evidence surface.
5. The shared result is clearly labeled as student self-practice.
6. The teacher does not receive the student's raw self-practice mark scheme file.
7. It stays separate from the teacher's batch analytics and does not merge into assignment-based progress or class tracking.
8. The student can revoke the share at any time. When revoked, the teacher loses further access on the next data fetch; already-issued signed URLs for shared image files remain usable until their short TTL expires (V1 accepts this residual window). The student-facing copy must make this honest, not promise instantaneous revocation.

**Implementation constraints on "revoked":**

- Shared-result API responses (the result/feedback surface) must not be cached at any CDN or edge layer (`Cache-Control: no-store`). The next teacher fetch after revocation returns "no longer shared."
- Signed URLs issued for shared self-practice answer images must use short TTLs (target ≤ 60 seconds) and must not be reissued after revocation. An image URL the teacher already opened before revocation remains usable until that TTL expires — up to ~60 seconds residual.
- The teacher-facing shared result view must use polling (default 15-30 seconds with backoff; immediately after a navigation event a single 2-5 second poll is acceptable) so that a teacher viewing the result in an open tab loses access on the next refresh cycle after revocation. Bujhchi does not promise sub-second revocation in V1; expect up to roughly one minute residual access in the worst case (signed URL TTL + poll interval).
- Students must be told plainly in the revoke confirmation copy: revocation prevents further access going forward, but does not undo any viewing or screenshotting that has already occurred, and a teacher who had the result open at the moment of revocation may briefly retain image access until that view's signed URLs expire. Revocation is a forward-looking control, not a retroactive one.
- This residual-window stance is reconciled with the storage/signed-URL rules in `11-database-schema.md` and `12-rls-design.md`. If immediate byte-level revocation is later required, switch shared image delivery to a streaming proxy (deferred from V1).

### Product principle

Self-practice is private until the student deliberately shares it. Shared results are revocable by the student at any point after sharing, with the understanding that revocation cannot undo what a teacher has already seen.

## Notification stance in V1

V1 should use **in-app notifications only**.

Examples:

- student has a new assignment;
- student feedback is ready;
- teacher's batch has finished processing;
- teacher recommended a paper.

WhatsApp, SMS, email, and parent-oriented notification flows may be considered later.

## Current happy-path map

```mermaid
flowchart TD
    A["Teacher signs up"] --> B["Guided product walkthrough"]
    B --> C["Teacher pays for active workspace"]
    C --> D["Teacher creates batch"]
    D --> E["Students request to join"]
    E --> F["Teacher accepts students"]
    F --> G["Teacher creates topic assignment"]
    G --> H["Students answer question by question with photos"]
    H --> I["Deadline closes"]
    I --> J{"Enough credits?"}
    J -- Yes --> JP["Batch processing runs"]
    J -- No --> JH["Batch held — Awaiting teacher action"]
    JH --> T1["Teacher tops up credits or renews plan"]
    T1 --> JPN["Teacher presses Process now"]
    JPN --> JP
    JP --> K["Students receive feedback"]
    K --> K2["Student reviews question-by-question feedback"]
    JP --> L["Teacher sees class diagnosis + tracking"]
    L --> L1["Teacher reviews student progress over time"]
    L --> L2["Teacher reviews batch progress over time"]
    G --> G2["Teacher reuses assignment in another batch"]
    C --> C2["Teacher renews plan monthly"]

    subgraph AUG15["August 15, 2026 student-practice launch"]
    M["Student buys paper pack"] --> N["Student uploads full QP + MS"]
    N --> O["Paper setup succeeds"]
    O --> P["Student practices question by question"]
    P --> Q["Immediate feedback per question"]
    Q --> R["Paper kept permanently for revision"]
    R --> R2["Student revisits old paper later"]

    S["Teacher recommends full paper"] --> T["Student sees recommendation card"]
    T --> U["Student uploads QP + MS into self-practice"]
    U --> P
    Q --> V["Student optionally shares result with connected teacher"]
    V --> L
    end
```

## Open questions to revisit later

1. What does the student home screen prioritize when they belong to multiple batches and also have self-practice papers?
2. When should Bujhchi add external notifications (WhatsApp, SMS, email) beyond in-app?
3. How should the guided teacher onboarding be instrumented and improved after real usage?
4. If mock exams are added later, what separate review / override journey should exist for that higher-stakes workflow?
5. What are the exact image-capture and quality-check UX steps for handwritten photos — how does the app guide acceptable image quality without blocking submission?
6. Should students have a dedicated progress view across all their teacher-assigned work (analogous to Journey 8 for teachers)? This is the main student-parity gap remaining in V1.
7. What is the exact UX for the payer ≠ user payment path (Journey 13 step 3): does the student share a link, a QR code, or a code to relay? This needs a concrete answer before the August 15 launch.



