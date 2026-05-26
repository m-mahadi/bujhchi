# Block 06 Gemini 3.1 Pro Preview vs Flash-Lite

Date: 2026-05-26 Asia/Dhaka.

## Setup

- Prompt version: `block-06.v2-general-mechanics`.
- Vertex location: `global`.
- Pro model requested: `gemini-3.1-pro-preview`.
- Lite baseline: `gemini-3.1-flash-lite`, updated full run after Kimi.
- Runner: `packages/grading/evals/run-scan-eval.ts --all --model gemini-3.1-pro-preview --location global --suffix gemini-3-1-pro-preview-full`.

## Totals

| Run | Score | Outcomes | Prompt tokens | Candidate tokens | Thoughts tokens | Billable output tokens | Total tokens | Latency | Estimated USD | Approx BDT | Avg/case |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Gemini 3.1 Flash-Lite | 140/182 | graded: 21 | 117,321 | 14,069 | 3,551 | 17,620 | 134,941 | 114.5s | $0.0558 | Tk 6.84 | $0.0027 |
| Gemini 3.1 Pro Preview | 135/182 | graded: 21 | 117,321 | 19,346 | 21,684 | 41,030 | 158,351 | 440.8s | $0.7270 | Tk 89.20 | $0.0346 |

Pricing estimate uses Google standard global Gemini 3 pricing for <=200K input-token requests: Pro Preview $2/M input and $12/M text output (response + reasoning); Flash-Lite $0.25/M input and $1.50/M text output. 1 USD = Tk 122.70 for consistency with earlier Block 06 reports. Actual billing should be checked in Google Cloud billing export.

## Verdict

Gemini 3.1 Pro Preview is accessible and structurally reliable on this eval: all 21 cases parsed as `graded`. It did not beat Flash-Lite. It scored 135/182 versus Lite at 140/182, used 2.33x the billable output tokens, took about 3.85x as long, and cost about 13.0x more under standard pricing. The largest concrete regression is Physics Q3: human validation says 10/10 is right, Lite gave 10/10, and Pro gave 8/10.

## Per-Case Comparison

| Case | Eval label(s) | Subject | Question | Max | Lite | Pro | Delta | Lite outcome | Pro outcome | Pro tags | Note |
|---|---|---|---|---:|---:|---:|---:|---|---|---|---|
| scan-001-bangla-q4a | eval-001 | Bangla 4BA0/01 | Q4(a)(i)-(viii) | 10 | 8 | 9 | 1 | graded | graded |  | Pro matches earlier 9/10 direction; needs human check after Lite prompt changed to 8. |
| scan-002-bangla-q4b | eval-002 | Bangla 4BA0/01 | Q4(b)(i)-(ii) | 4 | 3 | 3 | 0 | graded | graded |  |  |
| scan-003-bangla-q5 | eval-003 | Bangla 4BA0/01 | Q5 | 14 | 14 | 14 | 0 | graded | graded |  |  |
| scan-004-bangla-q7 | eval-004 | Bangla 4BA0/01 | Q7 | 20 | 18 | 17 | -1 | graded | graded | omission | Changed mark; needs human validation before treating as improvement/regression. |
| scan-005-english-q1-q2 | eval-005 | English Language B 4EB1/01 | Q1 and Q2 | 2 | 2 | 2 | 0 | graded | graded |  |  |
| scan-006-english-q4-q5 | eval-006 | English Language B 4EB1/01 | Q4 and Q5 | 3 | 3 | 3 | 0 | graded | graded |  |  |
| scan-007-english-q3 | eval-007 | English Language B 4EB1/01 | Q3 | 10 | 2 | 1 | -1 | graded | graded | lack_of_analysis, too_short, descriptive_not_analytical | Levels response; disagreement needs human best-fit validation. |
| scan-008-english-q7 | eval-008 | English Language B 4EB1/01 | Q7 | 15 | 5 | 4 | -1 | graded | graded | no_quotes, lack_of_evidence, short_response | Levels response; disagreement needs human best-fit validation. |
| scan-009-math-q3 | eval-010 | Mathematics B 4MB1/01 | Q3 | 3 | 1 | 1 | 0 | graded | graded | incomplete_answer |  |
| scan-010-math-q13 | eval-011 | Mathematics B 4MB1/01 | Q13 | 3 | 3 | 3 | 0 | graded | graded |  |  |
| scan-011-math-q15-q16 | eval-012 | Mathematics B 4MB1/01 | Q15 and Q16 | 8 | 8 | 6 | -2 | graded | graded | missing_working | Pro withholds 2 marks vs Lite; likely needs mark-scheme/worked-solution review. |
| scan-012-math-q21 | eval-013 | Mathematics B 4MB1/01 | Q21 | 4 | 0 | 1 | 1 | graded | graded | bounds | Bounds diagnostic; Pro gives 1 where Lite gives 0, needs human check. |
| scan-013-math-q9 | eval-014 | Mathematics B 4MB1/01 | Q9 | 3 | 3 | 3 | 0 | graded | graded |  |  |
| scan-014-physics-q3 | eval-015, eval-016 | Physics 4PH1/1P | Q3(a)-(d) | 10 | 10 | 8 | -2 | graded | graded |  | Human-validated guard case: 10/10 is right; Pro under-marked vs Lite. |
| scan-015-physics-q5b | eval-017 | Physics 4PH1/1P | Q5(b)(i)-(iii) | 8 | 5 | 5 | 0 | graded | graded | incomplete_explanation |  |
| scan-016-physics-q8 | eval-018 | Physics 4PH1/1P | Q8 | 6 | 2 | 2 | 0 | graded | graded | missing_calculations, missing_explanation |  |
| scan-017-fpm-q5 | eval-020 | Further Pure Mathematics 4PM1/01 | Q5(a)-(c) | 9 | 9 | 9 | 0 | graded | graded |  |  |
| scan-018-fpm-q7 | eval-021 | Further Pure Mathematics 4PM1/01 | Q7(a)-(c) | 13 | 13 | 13 | 0 | graded | graded |  |  |
| scan-019-fpm-q8 | eval-022 | Further Pure Mathematics 4PM1/01 | Q8(a)-(d) | 12 | 11 | 11 | 0 | graded | graded | incomplete_final_answer |  |
| scan-020-fpm-q9 | eval-023 | Further Pure Mathematics 4PM1/01 | Q9(a)-(c) | 9 | 9 | 9 | 0 | graded | graded |  |  |
| scan-021-fpm-q10 | eval-024 | Further Pure Mathematics 4PM1/01 | Q10(a)-(c) | 16 | 11 | 11 | 0 | graded | graded |  |  |

## Changed Cases

| Case | Eval label(s) | Lite | Pro | Delta | Direction | Note |
|---|---|---:|---:|---:|---|---|
| scan-001-bangla-q4a | eval-001 | 8/10 | 9/10 | 1 | possible Pro improvement | Pro matches earlier 9/10 direction; needs human check after Lite prompt changed to 8. |
| scan-004-bangla-q7 | eval-004 | 18/20 | 17/20 | -1 | possible Pro regression | Changed mark; needs human validation before treating as improvement/regression. |
| scan-007-english-q3 | eval-007 | 2/10 | 1/10 | -1 | possible Pro regression | Levels response; disagreement needs human best-fit validation. |
| scan-008-english-q7 | eval-008 | 5/15 | 4/15 | -1 | possible Pro regression | Levels response; disagreement needs human best-fit validation. |
| scan-011-math-q15-q16 | eval-012 | 8/8 | 6/8 | -2 | possible Pro regression | Pro withholds 2 marks vs Lite; likely needs mark-scheme/worked-solution review. |
| scan-012-math-q21 | eval-013 | 0/4 | 1/4 | 1 | possible Pro improvement | Bounds diagnostic; Pro gives 1 where Lite gives 0, needs human check. |
| scan-014-physics-q3 | eval-015, eval-016 | 10/10 | 8/10 | -2 | confirmed Pro regression | Human-validated guard case: 10/10 is right; Pro under-marked vs Lite. |

## Recommendation

Keep Gemini 3.1 Flash-Lite as the primary low-cost grader candidate. Pro Preview is useful for spot-checking contentious cases, but this full run does not justify replacing Lite: it is slower, much more expensive, and misses the known human-validated Physics Q3 guard case.

## Artifacts

- Pro full JSON: `block06-real-eval-gemini-3.1-pro-preview-gemini-3-1-pro-preview-full.json`.
- Lite baseline JSON: `block06-real-eval-gemini-3.1-flash-lite-updated-full-after-kimi.json`.
