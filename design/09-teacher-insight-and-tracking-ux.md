# Bujhchi — Teacher Insight and Tracking UX

## Purpose of this note

This note defines the V1 teacher-facing insight and tracking experience.

It focuses on:

- what a teacher sees after an assignment is graded;
- how Bujhchi turns grading into classroom diagnosis;
- how student and batch progress should be surfaced;
- what should be included in V1 versus deferred.

This note exists before database schema because the schema should support the product's most important teacher experience, not merely mirror abstract entities.

## Core UX thesis

Bujhchi should not feel like a faster gradebook.

The first teacher moment after grading should prove:

> **Bujhchi did not just check papers. It noticed what the teacher did not have time to notice.**

The teacher should quickly understand:

- how the batch performed;
- what the class struggled with;
- which students need follow-up;
- which students showed notable performance or improvement;
- what evidence supports the diagnosis.

The teacher remains the authority.

Bujhchi recommends and diagnoses; it does not command.

## Naming

Use simple teacher-understandable names.

- **Class Diagnosis** — post-assignment insight screen
- **Full Results** — complete marks / status table
- **Student Progress** — one student's assignment-based history
- **Batch Progress** — longitudinal batch view
- **Practice Recommendations** — teacher-recommended full-paper practice from the August 2026 student-practice launch

Avoid clever labels such as:

- AI Insights Hub
- Class Pulse
- Smart Analytics
- Performance Intelligence

## Insight model

### Hybrid weak-point model

Bujhchi should store and reason with both:

1. **Topic / subtopic**
   - what the question was about;
   - usually broad-confirmed by the teacher and refined by Bujhchi.

2. **Problem area / lost-mark reason**
   - why marks were lost;
   - generated from the actual student answer and mark-scheme evaluation.

Example:

> **Electricity**  
> Missing units — 14 students  
> Incomplete explanation — 9 students

This is stronger than only saying:

> Students struggled with Electricity.

The useful teacher insight is:

> In Electricity questions, many students chose the right method but lost marks on final-answer details such as units.

### V1 tag model

V1 should use a lightweight hybrid tag model:

- teacher confirms a broad topic when creating the assignment;
- Bujhchi infers subtopic / problem-area / lost-mark-reason tags from the question, mark scheme, and student answer;
- store the raw AI label text;
- store a simple normalized key/string when possible for aggregation;
- do **not** build a heavy managed syllabus taxonomy or board-by-board topic database in V1.

The goal is enough consistency for useful aggregation without turning launch into a taxonomy project.

### Insight data-quality rules

V1 insight should be slightly conservative. It is better to show a thinner true report than a confident but noisy one.

Rules:

- Use normalized keys for aggregation, not raw AI labels.
- Collapse duplicate tags inside one graded answer.
- Do not aggregate tags with missing or invalid normalized keys.
- Keep raw labels for debugging and individual explanation, but do not let raw labels define class-level patterns.
- Suppress low-confidence or validation-warning tags from top weak points and representative examples.
- Track the tag-normalization version used for a result so future prompt/model changes do not silently mix old and new meanings.
- If the number of eligible graded answers is too small, show assignment facts and individual results instead of class-level diagnosis.

Data that should not feed academic weak-point analytics:

- missed submissions;
- blank answers, except as a separate "left blank / could not attempt" signal;
- unreadable image outcomes;
- system-failure outcomes;
- replaced/non-current uploads;
- self-practice results, even when shared with a connected teacher.

Every class-level pattern should be able to answer:

> Which students, which questions, and which graded facts support this?

### Topic-first organization

For V1 Class Diagnosis, weak points should be grouped topic-first:

1. topic / subtopic;
2. problem-area / lost-mark reason underneath.

Teachers usually think from:

> "What did I teach / assign?"

before:

> "What kind of mistake occurred?"

Problem-area-first views may become useful later in deeper student tracking, but the post-assignment screen should start from the assigned topic context.

## Class Diagnosis screen

## Purpose

Class Diagnosis is the first screen a teacher sees after a classroom batch finishes processing.

## Processing in-flight state

A teacher may navigate to a delivery while the batch is still `processing` or `held`. The Class Diagnosis screen must handle these states explicitly rather than showing a broken or empty report.

| Delivery status | What the teacher sees |
|---|---|
| `closed` | "Preparing to grade — results will appear shortly." |
| `held` | "Grading paused — [reason]. Tap to resolve." Reason is either plan inactive or insufficient credits. |
| `processing` | "Grading in progress — results will appear here when ready." Progress indicator if available. |
| `failed` | "A problem occurred. Contact support if this persists." with a support hint. |
| `completed` | Class Diagnosis report. |

"Processing..." alone is not acceptable for `held` states — the teacher needs to know they have an action to take. Push notifications should prompt the teacher to return once `completed`.

It should be:

- diagnosis-first;
- evidence-backed;
- minimal;
- calm;
- not a raw gradebook;
- not a dense analytics dashboard.

## Above-the-fold structure

V1 should use a balanced diagnosis surface.

Above the fold, show:

1. **one confident class-level diagnosis sentence**
2. **small context row**
3. **top weak points**
4. **students to check in with**
5. **notable performance**
6. **completion / input issues**

The screen should not show every possible fact. It should curate the few facts the teacher most needs.

### 1. Diagnosis sentence

The first thing the teacher sees should be a clear class-level diagnosis sentence.

Example:

> Most students handled the calculation method, but many lost marks on final-answer details, especially units.

Rules:

- no student names in the top sentence;
- no timid "maybe / might / possibly" language when evidence is strong;
- no overclaiming when evidence is thin;
- optimize for actionability, frequency, mark impact, and clarity;
- one useful sentence, not a paragraph.

Bujhchi should sound confident when it speaks, and stay quiet when there is not enough evidence.

### 2. Small context row

Show compact background context:

- class average;
- submitted count;
- not-submitted count (enrolled students with `missed_not_submitted` status — not blank questions inside a submission);
- unreadable count;
- compact score distribution when 8 or more students submitted.

Example:

> Average 26/40 · 65%  
> 31 submitted · 6 not submitted · 2 unreadable

This should be background context, not the main story.

Use "not submitted" rather than "missing." "Missing" is ambiguous — it could mean the student, the paper, or the upload. "Not submitted" is the accurate product term.

### 3. Top weak points

Show the top 3–5 weak points only.

Eligibility:

- based on submitted / graded students only;
- non-submitters are excluded from academic weak-point calculations;
- blank answers are shown separately unless the student attempted the relevant work and the blank itself is the academic signal;
- unreadable answers are excluded from academic weak-point calculations and shown as input issues;
- only current uploads and successful grade results are eligible;
- invalid/unnormalized tags do not power class-level aggregation;
- a weak point should generally affect about **20% or more of submitted students** and at least **3 students** to appear as a class-level pattern;
- the main screen should still show only the most important patterns, not every eligible tag.

Format:

- tiny visual frequency indicator;
- topic / subtopic;
- lost-mark reason;
- affected-student count;
- short observed-pattern sentence when useful.

Example:

> **Electricity — Missing units**  
> 14 students · mostly Q3 and Q5  
> Most had the correct calculation but dropped the final unit.

The observed-pattern sentence should describe what happened. It should not lecture the teacher about why the concept matters.

Bad:

> Units are important because students lose marks without them.

Better:

> Most had the correct calculation but dropped the final unit.

### 4. Students to check in with

Show top 3–5 students who need attention.

This is not a ranking table.

Use humane, actionable wording:

> Students to check in with

Each student should have a visible reason.

Possible reasons:

- low performance on this assignment;
- repeated issue once enough history exists;
- major drop from recent work once enough history exists;
- many blank / unattempted questions inside a submitted assignment;
- struggled with the key topic more than expected;
- input issue such as unreadable answers.

Avoid:

- bottom performers;
- worst students;
- rank 49 / 50;
- failure list.

**Empty state:** If no student meets the attention threshold (for example, when the whole class performed well), hide this section entirely rather than showing an empty card. Do not invent reasons to populate it.

**Drill path:** Tapping a student in this list goes to their Student Progress screen scoped to the current batch. It does not go to the weak-point drill. The weak-point drill is navigable from the top weak points section, not from the student list.

**No in-product messaging:** The phrase "Students to check in with" intentionally does not imply any in-product student communication. Bujhchi has no messaging feature in V1. The list exists to help the teacher know who to follow up with in their real classroom.

### 5. Notable performance

Show a small positive section.

Use wording such as:

> Notable performance

This may include:

- strongest performance on the assignment;
- student who did well on a question most of the class struggled with;
- student who improved from the previous assignment;
- student who performed above their recent pattern.

This should not become a leaderboard.

The purpose is to help the teacher notice useful classroom signals, not create competition theater.

**Empty state:** If there is no clear notable signal — for example, a very small class, uniform results, or a first assignment with no prior baseline — hide this section rather than surfacing a forced example. One student having the highest score in a class of 3 is not a meaningful notable-performance signal.

### 6. Completion / input issues

Keep completion and input issues separate from academic weak-point diagnosis.

Examples:

- did not submit;
- many blank questions;
- unreadable answer image / needs clearer photo.

Rules:

- full assignment missing = completion / accountability issue;
- blank questions inside a submitted assignment = useful academic signal, labeled as "left blank / could not attempt";
- unreadable answers = input issue, not academic weakness;
- unreadable answers should not count as wrong or weak-topic evidence.

**Unreadable answer teacher action:** When a teacher drills into a student with an unreadable answer, show the original uploaded image alongside a note that the system could not grade it. There is no in-V1 resubmission path after the deadline. The teacher's available action is to discuss the submission with the student in person and account for the gap manually. Do not show an empty grading card — always show the uploaded image even if no grade was produced.

Student-facing language for held processing should be truthful:

> Awaiting teacher processing

not an indefinite generic:

> Processing...

## Marks and percentages

Principle:

> **Marks are the unit of truth. Percentages are the comparator.**

### Per-question / subpart

Show absolute marks only:

- `2/3`
- `5/8`
- `0/1`

Do not show percentages for tiny mark totals.

### Assignment totals / Full Results

Show marks first, percentage second:

> 24/40 · 60%

### Class summary

Use:

- average score;
- submitted / missing / unreadable counts;
- compact distribution where useful.

Do not add median or statistical clutter in V1.

### Progress / trends

Use percentages for cross-assignment comparison because assignments may have different totals.

When drilling into a point, show the original marks:

> 30/50 · 60%

### No grade-boundary mapping in V1

Do not show:

- A* / A / B labels;
- predicted grades;
- grade-boundary claims.

Bujhchi shows performance, not official grade prediction.

## Thin-data behavior

Bujhchi should not fabricate insight.

If there is not enough data:

- show solid assignment facts only;
- hide weak patterns that do not meet threshold;
- explain why the screen is thinner.

Example:

> Only 4 students submitted. Showing individual results; class patterns will appear after more submissions.

Tracking language should follow evidence depth:

- **1 assignment:** assignment-level diagnosis only;
- **2 assignments:** improvement or repeat signals may appear softly;
- **3+ assignments:** recurring pattern language is allowed.

Examples:

- after 1 assignment: "In this assignment..."
- after 2 assignments: "This appeared again..."
- after 3+ assignments: "Recurring weak area..."

## Confidence and trust

Do not show AI confidence scores to teachers.

Teachers should see:

- diagnosis;
- affected students;
- evidence;
- answer photos and grading feedback when drilling down.

They should not see:

- model confidence percentages;
- technical model metadata;
- AI uncertainty labels.

Internally, Bujhchi may use confidence to:

- suppress weak insights;
- select representative examples;
- route grading;
- debug quality.

Externally:

> **Bujhchi gives the teacher a report, not model telemetry.**

## Evidence and drill-down

Every insight should be evidence-backed.

The drill path should be:

> Class Diagnosis → weak point → affected students / questions → individual answer photo(s) + feedback + mark breakdown

For weak-point drill-down:

- show affected students and questions;
- show only selected high-confidence representative examples;
- allow opening the full answer when needed;
- avoid surfacing borderline examples as representative evidence.

The teacher should never wonder:

> Where did this conclusion come from?

But the teacher should also not be forced to audit every model output.

## Charts and diagrams

Charts are allowed in V1, but only when they clarify.

Use restrained visualizations:

- score distribution;
- weak-point frequency bars;
- submitted / missing / unreadable breakdown;
- batch progress over time once enough assignments exist.

Avoid:

- noisy heatmaps;
- dense dashboards;
- statistical widgets;
- charts that exist only to look impressive.

The visual direction remains:

> **calm precision**

## Question-level hotspots

Question-level hotspots are useful but should not become another top-level clutter layer.

Examples:

- Q4(b) caused the most lost marks;
- Q5 had the highest blank rate;
- Q2 was mostly correct.

V1 should surface these through:

- weak-point evidence;
- drill-down;
- Full Results;
- possibly a small supporting section when clearly useful.

They should not compete with the main diagnosis sentence and top weak points.

## Recommended next focus

Class Diagnosis may include a short recommendation line.

Use:

> Recommended next focus

not:

> What you must teach next

The product principle:

> **Bujhchi recommends. The teacher decides.**

Example:

> Recommended next focus: final-answer units in electricity calculations  
> Based on 14 students losing marks across Q3 and Q5.

Keep it:

- short;
- evidence-based;
- deferential;
- not a generated lesson plan.

**Empty state:** If no weak point reaches the class-level threshold, hide the Recommended next focus section entirely. A positive outcome does not need a recommendation. Any positive summary belongs in the diagnosis sentence ("The class handled this topic well overall"), not as a forced recommendation.

## Teacher actions from insight

V1 insight surfaces should be mostly read-only and evidence-driven.

Primary actions:

- view affected answers;
- open student profile;
- view full results;
- view batch progress.

Not required for V1:

- create follow-up assignment from insight;
- targeted recommended practice;
- insight dismissal;
- teacher notes;
- generated reteaching plan.

These are future-work items.

## Recommended practice boundary

When recommended practice activates in the August 2026 student-practice launch, it remains **full-paper only**.

From teacher insight surfaces, Bujhchi may help a teacher identify who needs practice, but V1 should not turn that into targeted question-set practice.

Important business boundary:

- teacher-funded assignments create teacher analytics;
- student self-practice creates student value;
- recommended practice shows completion only by default;
- student scores/reports remain private unless explicitly shared;
- even shared self-practice reports do not merge into teacher class/batch analytics.

This prevents teachers from silently transferring assignment costs to students while still allowing teachers to encourage student-paid practice.

Targeted recommended practice is deferred to future work.

## Full Results

Full Results must exist, but should not be the first screen.

It should show:

- all students;
- per-question marks;
- total marks and percentage;
- submitted / missed / blank / unreadable status;
- drill-down to answer photo(s), grading feedback, and mark breakdown.

Full Results is the receipt layer.

Class Diagnosis is the intelligence layer.

## Student Progress

Student Progress should show one student's assignment-based history inside the current batch context.

V1 defaults to **per-batch Student Progress**:

- the same student may appear in multiple batches under the same teacher;
- each batch keeps its own student-progress context;
- cross-batch rollup under one teacher is deferred.

V1 should include:

- assignment scores over time;
- repeated weak topics / problem areas when enough evidence exists;
- missed work;
- blank / unattempted patterns;
- answer-level evidence drill-down.

After the August 2026 student-practice launch, self-practice / recommended-practice visibility is limited:

- recommendation sent;
- not started / started / completed;
- completion date where available.

Do not merge self-practice into teacher analytics by default.

Even if a student shares a report, it remains:

- explicit;
- labeled;
- separate;
- revocable by the student;
- limited to the shared result/evidence surface, not raw self-practice mark scheme files;
- not merged into batch analytics.

If sharing is revoked, it should disappear from the teacher's self-practice visibility surfaces going forward while preserving the student's own history.

## Batch Progress

Batch Progress is the longitudinal home for a teacher's batch.

V1 Batch Progress should stay basic.

It should show:

- recurring weak areas;
- recurring completion issues;
- assignment-by-assignment evidence.

It may show simple progress context when clearly supported by the data, but rich trend dashboards are deferred.

Class Diagnosis may show small historical context, but Batch Progress owns the longer-term view.

**Single-assignment empty state:** When only one assignment has been graded, Batch Progress should show that assignment's summary facts alongside a short instructional note:

> "Patterns will appear here as you grade more assignments in this batch."

Do not attempt to show longitudinal trends from a single data point. Apply the same tracking-language rules as Class Diagnosis: recurring-pattern language requires 3+ assignments.

## Snapshot behavior

Class Diagnosis should be generated automatically after batch processing.

Rules:

- raw grading facts are stored permanently as structured records / JSON;
- one Class Diagnosis snapshot belongs to one `AssignmentDelivery` — one assignment delivered to one specific batch;
- the reusable `Assignment` itself does not own one shared diagnosis;
- Class Diagnosis is generated as a snapshot using the current rules after that batch processing run;
- the snapshot is stored alongside `class_diagnosis_quality_summary`, an internal record of eligible/excluded counts and data-quality flags used to generate it;
- teacher opens a ready report rather than waiting for analysis to generate;
- old reports do not silently change if Bujhchi improves diagnosis logic later;
- raw data allows internal / admin regeneration later if needed.

The diagnosis snapshot is read-only in V1.

`class_diagnosis_quality_summary` is not the teacher-facing report. It powers admin/support quality checks and explains why certain rows were included or excluded.

When the quality summary reveals that eligible grade count falls below the thin-data threshold, the Class Diagnosis screen must reflect this — fewer sections, explicit thin-data messaging — regardless of whether technically some results are present. A snapshot with 3 eligible graded answers should look like a thin-data report, not a normal Class Diagnosis with suppressed sections.

No teacher edit, hide, or dismiss behavior in V1.

Assignment-grade override is also not part of V1. Teachers may inspect answer-level evidence, but any future override / review workflow belongs to later higher-stakes mock or review features.

## Data implications for schema

The schema should preserve raw facts, not just rendered insights.

Needed from day one:

- assignment question topic / subtopic;
- problem-area tags;
- lost-mark reasons;
- awarded marks and max marks;
- subpart-level breakdown;
- answer state:
  - blank;
  - uploaded;
  - graded;
  - unreadable input;
  - system failure;
  - missed / not submitted;
- submitted timestamp;
- grading timestamp;
- model / prompt version internally;
- confidence internally;
- provenance:
  - teacher assignment;
  - self-practice;
  - shared self-practice;
- enrollment state and history;
- teacher-confirmed broad topic;
- raw AI tag labels;
- simple normalized tag keys/strings where possible.

Do not prematurely store a rigid `WeakPointRecord` as source of truth.

Tracking should be derived from grading facts so rules can improve without corrupting history.

## V1 includes

- Class Diagnosis after each processed classroom batch;
- confident class-level diagnosis sentence;
- context row;
- top weak points;
- students to check in with;
- notable performance;
- completion / input issues;
- evidence drill-down to answer photo(s);
- Full Results;
- Student Progress;
- Batch Progress;
- from the August 2026 student-practice launch, limited recommended-practice completion visibility.

## V1 defers

- targeted recommended practice;
- follow-up assignment generation from insight;
- teacher-edited insights;
- insight dismissal / feedback;
- rich trend charts;
- heatmaps;
- exports;
- parent reports;
- predicted grades;
- grade-boundary mapping;
- generated reteaching plans;
- class-vs-class comparison.

## Summary principle

The Class Diagnosis screen should answer:

> **What happened in this batch, what should I notice, and where is the evidence?**

It should help the teacher make better judgment calls while preserving the teacher as the master of the classroom.
