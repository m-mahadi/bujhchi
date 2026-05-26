# Block 06 Updated Gemini 3.1 Flash-Lite Full Comparison (After Kimi)

Updated prompt: block-06.v2-general-mechanics. Model requested: gemini-3.1-flash-lite. Vertex location used: global. Output cap: normal runner cap (20,000 tokens unless mark-based lower cap applies).

## Totals

| Run | Score | Prompt tokens | Candidate tokens | Thoughts tokens | Billable output tokens | Estimated USD | Approx BDT |
|---|---:|---:|---:|---:|---:|---:|---:|
| Previous Lite medium | 138/182 | 116,882 | 14,586 | 2,520 | 17,106 | $0.0549 | Tk 6.73 |
| Updated after Kimi | 140/182 | 117,321 | 14,069 | 3,551 | 17,620 | $0.0558 | Tk 6.84 |

Pricing uses the same planning assumptions as the previous comparison: $0.25/M input tokens and $1.50/M billable output tokens, with 1 USD = Tk 122.70.

## Mark Comparison

| Case | Eval label(s) | Subject | Question | Max | Previous Lite | Updated Lite | Delta | Outcome | Tags |
|---|---|---|---|---:|---:|---:|---:|---|---|
| scan-001-bangla-q4a | eval-001 | Bangla 4BA0/01 | Q4(a)(i)-(viii) | 10 | 9 | 8 | -1 | graded |  |
| scan-002-bangla-q4b | eval-002 | Bangla 4BA0/01 | Q4(b)(i)-(ii) | 4 | 3 | 3 | 0 | graded |  |
| scan-003-bangla-q5 | eval-003 | Bangla 4BA0/01 | Q5 | 14 | 14 | 14 | 0 | graded |  |
| scan-004-bangla-q7 | eval-004 | Bangla 4BA0/01 | Q7 | 20 | 16 | 18 | 2 | graded |  |
| scan-005-english-q1-q2 | eval-005 | English Language B 4EB1/01 | Q1 and Q2 | 2 | 2 | 2 | 0 | graded |  |
| scan-006-english-q4-q5 | eval-006 | English Language B 4EB1/01 | Q4 and Q5 | 3 | 3 | 3 | 0 | graded |  |
| scan-007-english-q3 | eval-007 | English Language B 4EB1/01 | Q3 | 10 | 2 | 2 | 0 | graded | needs-human-review, too-brief, descriptive-not-analytical |
| scan-008-english-q7 | eval-008 | English Language B 4EB1/01 | Q7 | 15 | 5 | 5 | 0 | graded | too-brief, missing-evidence |
| scan-009-math-q3 | eval-010 | Mathematics B 4MB1/01 | Q3 | 3 | 1 | 1 | 0 | graded |  |
| scan-010-math-q13 | eval-011 | Mathematics B 4MB1/01 | Q13 | 3 | 3 | 3 | 0 | graded |  |
| scan-011-math-q15-q16 | eval-012 | Mathematics B 4MB1/01 | Q15 and Q16 | 8 | 8 | 8 | 0 | graded |  |
| scan-012-math-q21 | eval-013 | Mathematics B 4MB1/01 | Q21 | 4 | 0 | 0 | 0 | graded |  |
| scan-013-math-q9 | eval-014 | Mathematics B 4MB1/01 | Q9 | 3 | 3 | 3 | 0 | graded |  |
| scan-014-physics-q3 | eval-015, eval-016 | Physics 4PH1/1P | Q3(a)-(d) | 10 | 10 | 10 | 0 | graded |  |
| scan-015-physics-q5b | eval-017 | Physics 4PH1/1P | Q5(b)(i)-(iii) | 8 | 5 | 5 | 0 | graded |  |
| scan-016-physics-q8 | eval-018 | Physics 4PH1/1P | Q8 | 6 | 2 | 2 | 0 | graded |  |
| scan-017-fpm-q5 | eval-020 | Further Pure Mathematics 4PM1/01 | Q5(a)-(c) | 9 | 9 | 9 | 0 | graded |  |
| scan-018-fpm-q7 | eval-021 | Further Pure Mathematics 4PM1/01 | Q7(a)-(c) | 13 | 13 | 13 | 0 | graded |  |
| scan-019-fpm-q8 | eval-022 | Further Pure Mathematics 4PM1/01 | Q8(a)-(d) | 12 | 11 | 11 | 0 | graded |  |
| scan-020-fpm-q9 | eval-023 | Further Pure Mathematics 4PM1/01 | Q9(a)-(c) | 9 | 8 | 9 | 1 | graded |  |
| scan-021-fpm-q10 | eval-024 | Further Pure Mathematics 4PM1/01 | Q10(a)-(c) | 16 | 11 | 11 | 0 | graded |  |

## Changed Cases

| Case | Eval label(s) | Previous Lite | Updated Lite | Delta | Note |
|---|---|---:|---:|---:|---|
| scan-001-bangla-q4a | eval-001 | 9/10 | 8/10 | -1 | Bangla 4BA0/01 Q4(a)(i)-(viii) |
| scan-004-bangla-q7 | eval-004 | 16/20 | 18/20 | 2 | Bangla 4BA0/01 Q7 |
| scan-020-fpm-q9 | eval-023 | 8/9 | 9/9 | 1 | Further Pure Mathematics 4PM1/01 Q9(a)-(c) |
