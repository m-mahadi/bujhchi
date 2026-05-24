# 06 - Past Paper Corpus

## Purpose

This records the current real-paper corpus in `D:\bujhchi\reference\past-papers`.

Use it to design and evaluate the grading prototype.

## Cleanup performed

Removed exact duplicate files:

- `4ba0-01-que-20241029 (1).pdf`
- `4ba0-01-rms-20250123 (1).pdf`

The remaining files keep their official Pearson-style names because those codes are useful for traceability.

## Corpus manifest

| Friendly label | Question paper | Mark scheme | QP pages | MS pages | Total marks | Main prototype challenge |
|---|---|---|---:|---:|---:|---|
| Bangla Paper 1 | `4ba0-01-que-20241029.pdf` | `4ba0-01-rms-20250123.pdf` | 20 | 18 | 100 | Bengali script, short reading answers, writing/translation levels, text extraction can be noisy |
| English Language B Paper 1 | `4eb1-01-que-20240524.pdf` | `4eb1-01-rms-20240822.pdf` | 36 | 21 | 100 | Source booklet context, AO band descriptors, long prose responses |
| Mathematics B Paper 1 | `4mb1-01-que-20240515.pdf` | `4mb1-01-rms-20240822.pdf` | 24 | 26 | 100 | Diagrams, formula glyph extraction noise, method/accuracy/follow-through marks |
| Physics Paper 1P | `4ph1-1p-que-20240523.pdf` | `4ph1-1p-rms-20240822.pdf` | 36 | 17 | 110 | Equations, diagrams, units, MCQ plus structured answers, explanatory physics marking |
| Further Pure Maths Paper 1 | `4pm1-01-que-20240522.pdf` | `4pm1-01-rms-20240822.pdf` | 32 | 32 | 100 | Long algebra/calculus working, exact answers, multi-route mark schemes |

## Observed mark scheme patterns

### Short-answer exact/acceptable lists

Used heavily in Bangla, English AO1, and Physics.

Prototype requirement:

- compare meaning, not just exact string;
- preserve acceptable/reject examples;
- report whether the answer is correct, partially correct, or not creditworthy;
- avoid awarding credit for later contradictory extra elements when the mark scheme says only the first elements count.

### Level/band descriptors

Used in Bangla writing/translation and English analysis/writing.

Prototype requirement:

- choose a level/band first;
- then place a mark within the band;
- explain which descriptors were met;
- avoid false precision when the result is really adjacent-band uncertain.

### Method/accuracy marks

Used in Mathematics B and Further Pure Maths.

Prototype requirement:

- separate method marks from accuracy marks;
- inspect working, not just final answer;
- support follow-through where the mark scheme allows it;
- detect missing working where correct final answer may not be enough;
- preserve exactness/rounding rules.

### Scientific structured marks

Used in Physics.

Prototype requirement:

- award independent marking points;
- check units and powers of ten;
- handle diagrams and labelled explanations;
- distinguish calculation error from concept error.

## PDF extraction observations

Do not rely only on extracted PDF text.

Observed issues:

- Bangla text extraction can be corrupted/noisy.
- Mathematics and Further Pure notation often extracts as glyph codes or malformed equations.
- Diagrams and formula pages are critical context but not represented well in text.
- English source-booklet context is appended to the QP PDF and must be included when grading relevant questions.

Prototype rule:

- render selected QP/MS/answer pages as images;
- also extract text when useful;
- send both text and page images to the grading adapter when the provider supports vision;
- let the operator manually select page ranges in the prototype instead of trying to auto-slice every question on day one.

## Minimum eval set from this corpus

Start with at least:

- Bangla: 2 short-answer reading cases, 1 writing/translation level case.
- English: 2 AO1 short-answer cases, 1 AO2 analysis case, 1 writing/band case.
- Mathematics B: 2 short calculation cases, 2 method-mark cases, 1 diagram case.
- Physics: 2 MCQ/short cases, 2 calculation/unit cases, 1 explanation/diagram case.
- Further Pure Maths: 2 long-working cases, 1 exact-answer case, 1 alternative-method case.

Each eval case needs:

- QP file and page range;
- MS file and page range;
- answer evidence file/page range;
- target question;
- human expected mark or acceptable mark range;
- notes about method marks, units, band descriptors, or alternate answers.
