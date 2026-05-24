# Bujhchi Handoff — AI Grading Spike

Date: 2026-05-17

## Where we are in the design sequence

Completed:

1. Product definition
2. MVP scope
3. AI grading spike / concept check

Recommended next step:

4. Roles

The next chat should **not** restart product-definition or MVP-scope work unless something material changes. It should begin with **Roles**.

## Current verdict

### What is validated enough to move forward

The grading concept is validated enough to continue designing Bujhchi:

- handwritten answers can be graded against official question papers + mark schemes;
- partial marks can be awarded;
- student-facing feedback can be useful;
- parent-question grading with separate subpart feedback works;
- official mark-scheme details such as accepted ranges, special cases, and optional parenthetical wording can be handled when the contract is explicit;
- the remaining failures are concrete engineering / routing problems, not evidence that the core idea is fake.

### What is **not** validated yet

- market demand / willingness to pay;
- examiner-grade reliability across many subjects and answer styles;
- final production architecture;
- exact cheap-model vs strong-model routing policy.

Best phrasing:

> Technical concept validated enough to proceed. Market validation still pending.

## Core product conclusion from the spike

Bujhchi should **not** be framed as:

> “Send an image to one model and get perfect marking.”

It should be framed as:

> “A grading system that turns messy student work + official mark schemes into structured feedback, with model routing and caution where needed.”

The moat is not just the model call. It is:

- mark-scheme understanding;
- answer normalization;
- image cleanup / orientation;
- grading contracts;
- confidence + review logic;
- progress data over time;
- teacher workflow.

## Important technical findings

### 1. Cheap model is promising, but not enough alone

Default model used in the spike:

- `gemini-3.1-flash-lite`

Observed:

- It handled many ordinary cases well.
- It correctly handled Physics Q3 and Q7 after prompt/contract tightening.
- It struggled on some visually dense / rubric-sensitive cases, especially Physics Q2.

Stronger-model comparison:

- `gemini-3-flash-preview` graded Physics Q2 at the provisional gold score `7 / 10` using the same grading contract.

Product implication:

- likely default to a cheap model;
- escalate suspicious cases to a stronger model / verifier when validators trigger.

### 2. The spike is very unoptimized on cost

Current spike still sends too much context and is intentionally not production-efficient.

Likely production direction:

- preprocess QP/MS once into compact JSON;
- store structured rubric per parent question;
- crop answer images tightly;
- send only current question + current rubric + current answer crop at grading time;
- use one-call cheap path normally;
- use second pass / stronger model only for suspicious cases;
- keep default output concise and generate richer breakdown only when requested.

Working estimate from discussion:

- useful production target for ordinary questions: about `1,200–2,000` input tokens and `400–700` output tokens;
- a 50-question paper under roughly `৳10` AI cost still appears realistic if routing is smart.

### 3. Mark-scheme notation matters

We found a real bug on English Q2:

- mark scheme: `hiking (a trail)`
- model first treated the parenthetical phrase as required
- correct interpretation: bracketed wording is optional; `hiking` alone is enough

Contract updated so ordinary parenthetical wording in answer options is treated as optional unless the scheme explicitly says otherwise.

### 4. Crossed-out handwriting matters

We found another real bug on English Q3:

- crossed-out replaced fragments were merged into the “final” transcription

Product implications:

- distinguish:
  - raw visible transcription
  - active answer transcription
  - crossed-out segments
- grading should consume only active answer transcription;
- image orientation matters a lot.

When the same English photo was rotated upright, crossed-out text handling improved materially.

Production implication:

- add auto-orientation where possible;
- include a manual rotate button in the UI.

## Current benchmark highlights

### Maths B 4MB1/01

Visible answers are mostly straightforward and looked very strong in the benchmark set.

### Physics 4PH1/1P

Important cases:

- Q3: provisional gold `5 / 8`; achieved correctly on Flash-Lite.
- Q7: provisional gold `6 / 9`; achieved correctly on Flash-Lite.
- Q2: provisional gold `7 / 10`; Flash-Lite unstable, stronger Flash model achieved it correctly.

### English Language B 4EB1/01

- Q2: now correctly `1 / 1` after fixing optional parenthetical wording.
- Q3: not yet teacher-gold-labeled; useful mainly for transcription / crossed-out-text testing.

## Current files and locations

### Product design notes in Obsidian vault

- `D:\bujhchi\design\01-product-definition.md`
- `D:\bujhchi\design\02-mvp-scope.md`

### Current live spike working folder

- `D:\Bujhchi-Grading-Spike`

Important files there:

- `server.js`
- `GRADING-CONTRACT.md`
- `TEST-RESULTS.md`
- `benchmark-fixtures\`
- `benchmark-runs\`
- `scripts\run-benchmark.mjs`

### Benchmark fixtures

Question papers / mark schemes / answer photos live under:

- `D:\Bujhchi-Grading-Spike\benchmark-fixtures`

## Recommended next design step: Roles

The next chat should ask:

1. Who are the real actors in the system?
2. Which actors exist in MVP vs later?
3. What can each actor do?
4. Which actor pays, which actor uses, and which actor receives value?
5. Do parents exist in MVP as actual users or only as future recipients of reports?

Likely initial role candidates:

- student
- teacher
- maybe parent later
- admin / platform operator

But this should be designed carefully rather than assumed.

## Recommended prompt to start the next chat

```text
We are continuing Bujhchi design.

Please first read:
- D:\bujhchi\design\01-product-definition.md
- D:\bujhchi\design\02-mvp-scope.md
- D:\bujhchi\reference\handoffs\2026-05-17-ai-grading-spike-handoff.md

We have finished the AI grading spike enough to move on. The current verdict is: technical concept validated enough to proceed; market validation still pending.

Now help me design the next step: Roles.

Ask me questions one by one like before. I will answer, then you elaborate, refine the role design, save it as the next Obsidian markdown file, and give me a prompt I can send to Opus for a second opinion.
```

## Emotional note for future me

The spike surfaced real failures, but that was the point of the spike. It did **not** show that Bujhchi is fake. It showed that the value is in building the system around the model, not in pretending one raw model call is the product.
