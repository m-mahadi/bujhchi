# Bujhchi — MVP Scope

## MVP stance

**Bujhchi MVP is a teacher-led, two-sided assessment product whose first proof loop is assignments → grading → student tracking.**

Teachers are the primary adoption wedge at launch. Students should be able to use the product meaningfully through teacher assignments from the first release, while independent paid self-practice is staged as a second launch shortly after.

The product should launch with:

- **one shared assessment engine**;
- **two narrow faces**:
  - a teacher workflow for batches, assignments, review, and basic student tracking;
  - a student workflow for assignments, feedback, and a visible coming-soon path toward paid self-practice.

The MVP should prove the core loop before expanding into a broader analytics or parent-facing platform.

## What the MVP must prove

Within the first three months of each launch phase, Bujhchi should prove that:

1. teachers will repeatedly use it for real assignments across real batches;
2. the resulting tracking layer helps teachers understand who is weak where better than their current workflow;
3. students find assignment feedback valuable enough to engage with the product and later convert into self-practice;
4. AI-assisted grading can become the data engine underneath a useful teacher–student assessment workflow.

The proof should come from **repeat real usage and actual behavior**, not signups alone.

## Product release sequence

### Internal prelaunch slice before July 23, 2026

Before the private teacher launch, Bujhchi should prove the narrow core loop end to end internally or with a very small controlled pilot:

1. one teacher creates one batch;
2. one student joins that batch;
3. the teacher creates one simple assignment;
4. the relevant question paper and mark scheme are provided;
5. the student uploads an answer;
6. AI grades it against the mark scheme;
7. the student sees useful feedback;
8. the teacher sees the result and the student's tracking record updates.

This prelaunch slice exists to learn:

- whether the grading quality is good enough;
- whether students understand the feedback;
- whether teachers trust the result;
- whether teachers care about the resulting student-tracking layer;
- where the real workflow breaks when used outside a design document;
- what data the product truly needs before the July 23, 2026 private teacher launch.

The prelaunch slice does **not** need every launch feature.

### Private teacher launch target — July 23, 2026

The private teacher launch should turn the proven assignment loop into something selected teachers can adopt in real use:

- teacher batch creation and management;
- assignment creation and reuse across batches;
- student submission flow;
- AI grading and student feedback;
- basic student / batch weak-point tracking;
- student assignment dashboard and feedback;
- a visible **Practice Papers — Coming Soon** student surface;
- teacher payments / credits;
- reliability and safety needed for real users.

This phase is founder-led and teacher-facing: direct selling, selected early adopters, real classroom use, and rapid feedback.

For the private launch, a full interactive onboarding simulation is desirable but not critical-path. If time is tight, the launch may use a lighter explainer / walkthrough first and upgrade to the richer simulation later.

### Public student push target — August 15, 2026

The public student push should begin once the teacher loop has already been exercised with real users and the student self-practice flow is ready for broader attention. This is the intended activation point for paid student self-practice, not the July 23, 2026 teacher beta.

The date remains contingent on the July 2026 teacher loop proving stable enough for a second launch surface.

This phase is the outward-facing market moment for:

- student self-practice;
- student-facing word-of-mouth;
- exam-season revision demand;
- broader awareness that can reinforce teacher adoption.

### Post-launch

After launch, deepen the system using what real users prove they need:

- richer analytics;
- polished progression reports;
- parent / guardian accounts and dashboards;
- mock exam workflows;
- generated original assignments and mark schemes;
- broader teacher and student intelligence features.

## Must ship across the staged launch

### Teacher side

- Create and manage batches / classes;
- Have students join those batches;
- Create assignments;
- Reuse one assignment across multiple batches;
- Upload question papers and mark schemes;
- Have students complete assigned work;
- Auto-check student answers against mark schemes;
- View assignment results;
- See a basic per-student and per-batch weak-point view generated from assignment data.

### Student side

- Create one global account that can join multiple teachers' batches;
- Complete teacher-assigned work for free;
- Receive mark-scheme-based feedback on assignments;
- See a **Practice Papers — Coming Soon** area before the student-practice launch;
- After the August 2026 student-practice launch, practice full past papers independently using paid paper packs, with one limited pre-payment free trial;
- After the August 2026 student-practice launch, bring their own question papers and mark schemes into the system for private self-practice;
- After the August 2026 student-practice launch, receive immediate feedback during self-practice;
- After the August 2026 student-practice launch, optionally share selected self-practice results with a connected teacher.

### Shared product behavior

- Basic problem-area tagging from each graded answer;
- Enough structured metadata to support the teacher tracking layer;
- Enough teacher payment / credit functionality for the July 2026 teacher launch;
- Clear separation between teacher-paid assignment grading and student-paid self-practice.

## Grading architecture stance for launch

Bujhchi should use **direct multimodal grading** for handwritten work:

- the grading model receives the answer image itself together with the relevant question and mark scheme / structured rubric;
- the score should be grounded in the original visual answer, not in an OCR-only transcription pipeline;
- transcription may still be produced as a supporting artifact for debugging, auditability, and feedback, but it is not the sole grading input.

This matters because real exam answers may include:

- calculations;
- crossed-out work;
- units;
- notation;
- visual layout that would be lost in a text-only pipeline.

## Collect now, but keep light in the interface

These should be captured from day one because they become the raw material for the teacher-tracking layer and later analytics, but they do not all need polished reporting surfaces in the first release:

- topic;
- subtopic;
- lost-mark reason;
- basic problem-area tag;
- grading metadata such as confidence and model output details;
- data needed for future student progression analysis;
- provenance of whether a result came from teacher assignment or student self-practice.

The principle is:

> **collect the raw learning intelligence now; ship only the minimum useful tracking surface first.**

## Later unless extra time genuinely remains

- Deep student progression reports;
- Rich teacher analytics dashboards beyond the core weak-point view;
- Parent / guardian accounts and dashboards;
- Reteaching plans;
- Mock exam workflows;
- Advanced batch workflows;
- Beautiful exports / PDFs;
- Full tutoring or chat layer;
- Longitudinal reporting products built on top of accumulated history.

## Why student self-practice is staged soon after teacher launch

Bujhchi is teacher-led, but should not remain teacher-assigned-only forever. The student practice side is strategically important, but it should activate as a second launch moment after the teacher loop has real usage behind it.

The staged launch should allow:

- teachers to pull students in through assignments;
- students to see that independent paid self-practice is coming soon during the July 2026 teacher beta;
- students to get additional value independently through paid self-practice from the August 2026 student-practice launch;
- from the August 2026 student-practice launch, teachers to optionally benefit when students choose to share selected self-practice results with a connected teacher.

That creates two adoption paths around the same core assessment engine.

When the August 2026 student-practice side activates, it should stay narrow at first:

- bring-your-own question-paper practice;
- full-paper practice sessions with immediate per-question feedback;
- answer upload;
- mark-scheme feedback;
- optional result sharing with a connected teacher.

It should not yet become a full independent tutoring ecosystem.

## Exam material stance for launch

Bujhchi MVP is **not** a hosted public past-paper library.

Across the staged launch:

- from August 2026, students bring their own question papers and mark schemes into the system for private self-practice;
- from July 2026, teachers upload the question papers and mark schemes they want to use for assignments;
- Bujhchi helps users work with those materials; the core product is the grading and feedback layer, not content hosting.

Because official exam papers are not naturally organized topic-by-topic, Bujhchi may support early teachers with **topic-wise guidance** on useful papers and questions for their subjects so they can assemble assignments more easily. This is onboarding and support content — not a product UI feature in V1.

Long term, the product should move toward:

- Bujhchi-generated original assignments;
- Bujhchi-generated mark schemes;
- less dependence on teachers manually sourcing outside papers.

The desired end state is that a teacher can eventually ask Bujhchi to create an assignment for a topic, and the system generates original practice material and a corresponding mark scheme using learned exam patterns and available source knowledge.

## Scope boundary

The MVP is **not**:

- a full school management system;
- a complete LMS;
- a polished analytics suite;
- a parent communication platform;
- a mock-exam operations platform;
- a general AI tutor;
- a multi-subject platform at launch — launch subjects should be confirmed and fixed before July 23, 2026; adding new subjects later is a deliberate expansion decision, not a default.

It is:

> **a focused assessment product that helps teachers create assignments, track student weaknesses, and helps students understand marks lost.**

## Thin vertical slice to build first

The minimum viable loop is defined in the internal prelaunch slice above: one teacher → one batch → one student → one assignment → one upload → one AI grade → one feedback view → one teacher result view with weak-point record updated.

After that end-to-end slice is trusted, expand toward:

- full assignment flow;
- basic tracking views;
- teacher credits / payment;
- student self-practice flow for the August 15, 2026 student launch.

## Mock exam stance

Mock exams remain strategically relevant, but they are **not the first adoption wedge** and should not distract from the assignment + tracking loop.

### First release

- dedicated mock workflows are out of scope unless they become almost free to add after the assignment loop is solid;
- reason: mocks are higher-stakes, grading mistakes feel more dangerous, and teacher adoption is less certain than for homework / assignments.

### Later

- teacher-side mock intake;
- student-side or teacher-side scanning decisions;
- bulk workflows;
- automatic paper / student matching;
- richer batch analytics for exam conditions.

The product can still reuse the same grading engine later, but mock operations should be sequenced after the stronger launch wedge is proven.

## Scope risks to watch

1. **Mistaking faster grading for the whole product**  
   The stronger teacher value is knowing who is weak where across large batches. If the MVP does not expose that clearly, Bujhchi becomes easier to compare with hired checking help.

2. **Deep analytics creep**  
   The tracking layer is core, but polished reports can still delay launch before enough history exists to make them trustworthy.

3. **Two-sided product sprawl**  
   Supporting both teachers and students is right, but each side must remain narrow enough that the same core engine powers both.

4. **Mistaking vision for MVP proof**  
   The large vision is an assessment ecosystem connecting teachers, students, and later parents. The near-term proof is simpler: repeated teacher assignment usage, useful student feedback, and a tracking view teachers actually care about.

5. **Letting mock exams pull the roadmap too early**  
   Mocks may matter later, but assignments are the cleaner first wedge and should win sequencing priority unless the market proves otherwise.

6. **Subject-scope creep before launch**  
   O/A Level spans 30+ subjects. Supporting all of them from day one multiplies grading QA, mark-scheme edge cases, and prompt engineering surface area. Launch subjects must be fixed and tested before July 23, 2026; every addition is a scope decision, not a default.

## Current open questions

For later product design:

- which specific O/A Level subjects ship at launch, and what is the process for adding more?
- when should Bujhchi begin shifting from teacher-sourced exam materials toward Bujhchi-generated original assignments and mark schemes?
- when should parent / guardian become an active role rather than a deferred ecosystem actor?
- what is the right later shape for mock exams once the core assignment loop is proven?


