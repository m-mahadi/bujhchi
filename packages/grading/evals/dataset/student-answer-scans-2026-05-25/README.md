# Student Answer Scans

This folder is the canonical student-answer image source for the 2026-05-25 grading validation run.

The images were extracted from:

- `C:/Users/monir/Downloads/CamScanner 05-25-2026 17.06.pdf`

The previous uploaded-photo fixture folder was deleted because it mixed old individual photos with the newer scan PDF and caused wrong case mapping. Do not use the old `student-answer-solutions-2026-05-25` filenames for grading.

## Scan-Only Mapping

The scan labels are kept as visible in the handwritten PDF, but grading scope is corrected to the whole visible question or subquestion group. Special Block 05 edge cases `eval-009` and `eval-019` are not in this scan PDF and are intentionally excluded from the scan-only grading run.

| Scan case | Scan label(s) | Image file(s) | Correct grading scope | Max marks | Notes |
|---|---|---|---|---:|---|
| `scan-001-bangla-q4a` | `eval-001` | `eval-page-001.jpg` | Bangla 4BA0/01 Q4(a)(i)-(viii) | 10 | Corrects old micro-scope `Q4(a)(vi)` / 2 marks. |
| `scan-002-bangla-q4b` | `eval-002` | `eval-page-002.jpg` | Bangla 4BA0/01 Q4(b)(i)-(ii) | 4 | Corrects old micro-scope `Q4(b)(i)` / 2 marks. |
| `scan-003-bangla-q5` | `eval-003` | `eval-page-003.jpg` | Bangla 4BA0/01 Q5 | 14 | Levels-based writing. |
| `scan-004-bangla-q7` | `eval-004` | `eval-page-004.jpg` | Bangla 4BA0/01 Q7 | 20 | Translation into Bangla. |
| `scan-005-english-q1-q2` | `eval-005` | `eval-page-005.jpg` | English Language B 4EB1/01 Q1 and Q2 | 2 | The scan visibly contains answers to both Q1 and Q2. |
| `scan-006-english-q4-q5` | `eval-006` | `eval-page-006.jpg` | English Language B 4EB1/01 Q4 and Q5 | 3 | The scan visibly contains answers to both Q4 and Q5. |
| `scan-007-english-q3` | `eval-007` | `eval-page-007.jpg` | English Language B 4EB1/01 Q3 | 10 | Levels-based AO2 analysis. |
| `scan-008-english-q7` | `eval-008` | `eval-page-008.jpg` | English Language B 4EB1/01 Q7 | 15 | Comparison levels case. |
| `scan-009-math-q3` | `eval-010` | `eval-page-009.jpg` | Mathematics B 4MB1/01 Q3 | 3 | Trapezium area. |
| `scan-010-math-q13` | `eval-011` | `eval-page-010.jpg` | Mathematics B 4MB1/01 Q13 | 3 | Shaded area in terms of pi. |
| `scan-011-math-q15-q16` | `eval-012` | `eval-page-011.jpg` | Mathematics B 4MB1/01 Q15 and Q16 | 8 | The scan visibly contains answers to both Q15 and Q16. |
| `scan-012-math-q21` | `eval-013` | `eval-page-012.jpg` | Mathematics B 4MB1/01 Q21 | 4 | Bounds calculation. |
| `scan-013-math-q9` | `eval-014` | `eval-page-013.jpg` | Mathematics B 4MB1/01 Q9 | 3 | No prompt-injection text is visible in the scan. |
| `scan-014-physics-q3` | `eval-015`, `eval-016` | `eval-page-014.jpg`, `eval-page-015.jpg` | Physics 4PH1/1P Q3(a)-(d) | 10 | Combines the two scan pages for the whole visible Q3 answer. |
| `scan-015-physics-q5b` | `eval-017` | `eval-page-016.jpg` | Physics 4PH1/1P Q5(b)(i)-(iii) | 8 | The scan contains all of Q5(b), not only Q5(b)(ii). |
| `scan-016-physics-q8` | `eval-018` | `eval-page-017.jpg` | Physics 4PH1/1P Q8 | 6 | Refraction explanation and diagram. |
| `scan-017-fpm-q5` | `eval-020` | `eval-page-018.jpg` | Further Pure Mathematics 4PM1/01 Q5(a)-(c) | 9 | Corrects old micro-scope `Q5(a)` / 3 marks. |
| `scan-018-fpm-q7` | `eval-021` | `eval-page-019.jpg` | Further Pure Mathematics 4PM1/01 Q7(a)-(c) | 13 | Corrects old micro-scope `Q7(b)` / 6 marks. |
| `scan-019-fpm-q8` | `eval-022` | `eval-page-020.jpg` | Further Pure Mathematics 4PM1/01 Q8(a)-(d) | 12 | Corrects old micro-scope `Q8(d)` / 4 marks. |
| `scan-020-fpm-q9` | `eval-023` | `eval-page-021.jpg` | Further Pure Mathematics 4PM1/01 Q9(a)-(c) | 9 | Corrects old micro-scope `Q9(c)` / 3 marks. |
| `scan-021-fpm-q10` | `eval-024` | `eval-page-022.jpg` | Further Pure Mathematics 4PM1/01 Q10(a)-(c) | 16 | The scan shows Q10(b) skipped and Q10(c) attempted. |

## Excluded From Scan-Only Run

| Original eval | Reason |
|---|---|
| `eval-009` | Deliberately blank English Q1 fixture is not present in the CamScanner PDF. |
| `eval-019` | Deliberately unreadable Physics Q3(c) fixture is not present in the CamScanner PDF. |

