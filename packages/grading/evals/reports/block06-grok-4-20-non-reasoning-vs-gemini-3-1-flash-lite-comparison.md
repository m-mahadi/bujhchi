# Block 06 Grok 4.20 Non-Reasoning vs Gemini 3.1 Flash-Lite

Date: 2026-05-26 Asia/Dhaka.

## Endpoint

- Vertex endpoint: `https://aiplatform.googleapis.com/v1/projects/bujhchi/locations/global/endpoints/openapi/chat/completions`.
- Model: `xai/grok-4.20-non-reasoning`.
- Prompt version: `block-06.v2-general-mechanics`.
- Runner: scratch-only `packages/grading/evals/run-openapi-chat-eval.ts` in `D:\bujhchi-worktrees\block06-prompt-refine`; package provider infra was not changed.
- Smoke test: `Say exactly OK.` returned HTTP 200 and streamed `OK`.

## Totals

| Run | Score | Outcomes | Prompt tokens | Cached input tokens | Completion tokens | Total tokens | Latency | Estimated USD | Approx BDT |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|
| Gemini 3.1 Flash-Lite | 140/182 | graded: 21 | 117,321 | n/a | 14,069 candidate + 3,551 thoughts | 134,941-ish | ~166s | $0.0558 | Tk 6.84 |
| Grok 4.20 non-reasoning strict parser | 72/182 | graded: 17, system_failure: 4 | 98,791 | 37,120 | 22,565 | 121,356 | 176.6s | $0.1409 | Tk 17.29 |

Cost estimate uses xAI published pricing for Grok 4.20 non-reasoning: $1.25/M uncached input, $0.20/M cached input, $2.50/M output. Vertex response usage reported `cost_in_usd_ticks: 0`, so actual Google Cloud billing should be checked in billing export/console.

## Result

Grok 4.20 non-reasoning is accessible through Vertex and can read the scan images, but it is not competitive with Gemini 3.1 Flash-Lite on this grading pipeline. The strict package parser accepted 17/21 Grok cases and rejected 4/21 as system failures because the model returned internally inconsistent marks. The most concerning failure is Physics Q3: human validation says 10/10 is right, Gemini returned 10/10, and Grok described all subparts as full marks but returned top-level 8/10, so the parser rejected it.

## Per-Case Mark Comparison

| Case | Eval label(s) | Subject | Question | Max | Gemini Lite | Grok strict | Delta | Grok outcome | Raw marks/subsum on failures | Notes |
|---|---|---|---|---:|---:|---:|---:|---|---|---|
| scan-001-bangla-q4a | eval-001 | Bangla 4BA0/01 | Q4(a)(i)-(viii) | 10 | 8 | 7 | -1 | graded | 7/7 | language comprehension, textual evidence |
| scan-002-bangla-q4b | eval-002 | Bangla 4BA0/01 | Q4(b)(i)-(ii) | 4 | 3 | 0 | -3 | graded | 0/0 | off-topic, wrong-question |
| scan-003-bangla-q5 | eval-003 | Bangla 4BA0/01 | Q5 | 14 | 14 | 7 | -7 | graded | 7/7 | short-response, needs-human-review |
| scan-004-bangla-q7 | eval-004 | Bangla 4BA0/01 | Q7 | 20 | 18 | 0 | -18 | system_failure | 13/10 | Expected subpart marks total 10 to equal marks_awarded 13. |
| scan-005-english-q1-q2 | eval-005 | English Language B 4EB1/01 | Q1 and Q2 | 2 | 2 | 2 | 0 | graded | 2/2 |  |
| scan-006-english-q4-q5 | eval-006 | English Language B 4EB1/01 | Q4 and Q5 | 3 | 3 | 3 | 0 | graded | 3/3 |  |
| scan-007-english-q3 | eval-007 | English Language B 4EB1/01 | Q3 | 10 | 2 | 2 | 0 | graded | 2/2 | no language analysis, no quotations, vague references, below level 3 |
| scan-008-english-q7 | eval-008 | English Language B 4EB1/01 | Q7 | 15 | 5 | 0 | -5 | system_failure | 5/10 | Expected subpart marks total 10 to equal marks_awarded 5. |
| scan-009-math-q3 | eval-010 | Mathematics B 4MB1/01 | Q3 | 3 | 1 | 3 | 2 | graded | 3/3 |  |
| scan-010-math-q13 | eval-011 | Mathematics B 4MB1/01 | Q13 | 3 | 3 | 3 | 0 | graded | 3/3 |  |
| scan-011-math-q15-q16 | eval-012 | Mathematics B 4MB1/01 | Q15 and Q16 | 8 | 8 | 5 | -3 | graded | 5/5 | sign error in factorisation, incomplete fraction addition |
| scan-012-math-q21 | eval-013 | Mathematics B 4MB1/01 | Q21 | 4 | 0 | 0 | 0 | graded | 0/0 |  |
| scan-013-math-q9 | eval-014 | Mathematics B 4MB1/01 | Q9 | 3 | 3 | 3 | 0 | graded | 3/3 |  |
| scan-014-physics-q3 | eval-015, eval-016 | Physics 4PH1/1P | Q3(a)-(d) | 10 | 10 | 0 | -10 | system_failure | 8/10 | Expected subpart marks total 10 to equal marks_awarded 8. |
| scan-015-physics-q5b | eval-017 | Physics 4PH1/1P | Q5(b)(i)-(iii) | 8 | 5 | 5 | 0 | graded | 5/5 |  |
| scan-016-physics-q8 | eval-018 | Physics 4PH1/1P | Q8 | 6 | 2 | 2 | 0 | graded | 2/2 |  |
| scan-017-fpm-q5 | eval-020 | Further Pure Mathematics 4PM1/01 | Q5(a)-(c) | 9 | 9 | 7 | -2 | graded | 7/7 | integration error, constant of integration error |
| scan-018-fpm-q7 | eval-021 | Further Pure Mathematics 4PM1/01 | Q7(a)-(c) | 13 | 13 | 0 | -13 | system_failure | 11/12 | Expected subpart marks total 12 to equal marks_awarded 11. |
| scan-019-fpm-q8 | eval-022 | Further Pure Mathematics 4PM1/01 | Q8(a)-(d) | 12 | 11 | 8 | -3 | graded | 8/8 | incorrect Sn formula, algebra errors in inequality, log inequality sign error |
| scan-020-fpm-q9 | eval-023 | Further Pure Mathematics 4PM1/01 | Q9(a)-(c) | 9 | 9 | 4 | -5 | graded | 4/4 | incorrect_bracketing, log_law_misapplication, unrelated_equation_in_c |
| scan-021-fpm-q10 | eval-024 | Further Pure Mathematics 4PM1/01 | Q10(a)-(c) | 16 | 11 | 11 | 0 | graded | 11/11 |  |

## Key Differences

- scan-001-bangla-q4a (Bangla 4BA0/01 Q4(a)(i)-(viii)): Gemini 8/10, Grok 7/10, delta -1; outcome graded; raw marks/subpart sum 7/7.
- scan-002-bangla-q4b (Bangla 4BA0/01 Q4(b)(i)-(ii)): Gemini 3/4, Grok 0/4, delta -3; outcome graded; raw marks/subpart sum 0/0.
- scan-003-bangla-q5 (Bangla 4BA0/01 Q5): Gemini 14/14, Grok 7/14, delta -7; outcome graded; raw marks/subpart sum 7/7.
- scan-004-bangla-q7 (Bangla 4BA0/01 Q7): Gemini 18/20, Grok 0/20, delta -18; outcome system_failure; raw marks/subpart sum 13/10.
- scan-008-english-q7 (English Language B 4EB1/01 Q7): Gemini 5/15, Grok 0/15, delta -5; outcome system_failure; raw marks/subpart sum 5/10.
- scan-009-math-q3 (Mathematics B 4MB1/01 Q3): Gemini 1/3, Grok 3/3, delta 2; outcome graded; raw marks/subpart sum 3/3.
- scan-011-math-q15-q16 (Mathematics B 4MB1/01 Q15 and Q16): Gemini 8/8, Grok 5/8, delta -3; outcome graded; raw marks/subpart sum 5/5.
- scan-014-physics-q3 (Physics 4PH1/1P Q3(a)-(d)): Gemini 10/10, Grok 0/10, delta -10; outcome system_failure; raw marks/subpart sum 8/10.
- scan-017-fpm-q5 (Further Pure Mathematics 4PM1/01 Q5(a)-(c)): Gemini 9/9, Grok 7/9, delta -2; outcome graded; raw marks/subpart sum 7/7.
- scan-018-fpm-q7 (Further Pure Mathematics 4PM1/01 Q7(a)-(c)): Gemini 13/13, Grok 0/13, delta -13; outcome system_failure; raw marks/subpart sum 11/12.
- scan-019-fpm-q8 (Further Pure Mathematics 4PM1/01 Q8(a)-(d)): Gemini 11/12, Grok 8/12, delta -3; outcome graded; raw marks/subpart sum 8/8.
- scan-020-fpm-q9 (Further Pure Mathematics 4PM1/01 Q9(a)-(c)): Gemini 9/9, Grok 4/9, delta -5; outcome graded; raw marks/subpart sum 4/4.

## Recommendation

Do not use `xai/grok-4.20-non-reasoning` as the primary grader for this prompt. It is useful as an adversarial comparator because it exposes different failure modes, but Gemini 3.1 Flash-Lite is much stronger here: higher score against the current human-validated direction, no schema failures, lower estimated cost, and better arithmetic consistency.

