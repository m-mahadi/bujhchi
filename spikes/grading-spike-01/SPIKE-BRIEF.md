# Spike Brief — Handwritten Answer Grading

## Product risk being tested

Before designing the broader Bujhchi system, we need to test whether a multimodal model can:

1. read a real exam question paper
2. read the corresponding mark scheme
3. understand one or more real handwritten answer images for a single question
4. award marks against the mark scheme
5. explain what was correct and what was missing

## Spike question

> Given a question paper PDF, a mark scheme PDF, a question reference, and all handwritten answer images that belong to that one question, can Gemini return a trustworthy and useful grading result?

## Non-goals

- No teacher workflow
- No student accounts
- No preprocessing pipeline
- No persistence beyond a temporary in-memory local session
- No payment logic
- No batch grading
- No production architecture

## Required inputs

### Once per paper set

- question paper PDF
- mark scheme PDF
- optional board / subject notes

### Once per graded question

- question reference
- one or more handwritten answer images that belong only to that question

## Required outputs

- whether the question was found
- whether the mark-scheme section was found
- grading status
- max marks
- marks awarded
- student-answer transcription
- marking breakdown
- what was correct
- what was missing or incorrect
- short student-facing feedback
- warnings / uncertainty
- raw structured JSON for inspection

## Success criteria

The spike is promising if, on real answer samples:

- it finds the right question and mark-scheme section reliably
- the awarded mark is defensible against the provided mark scheme
- partial credit is handled sensibly
- multi-image answers for one question are read as one answer
- the explanation is useful enough that a student learns what cost them marks
- uncertain cases are flagged rather than confidently invented

## Failure criteria

The concept needs redesign if the model:

- regularly cannot locate the requested question
- ignores or misreads the mark scheme
- gives plausible-sounding but unsupported marks
- cannot handle normal handwritten answers
- cannot combine multiple images belonging to one answer
- produces feedback that is too vague to be educationally useful
