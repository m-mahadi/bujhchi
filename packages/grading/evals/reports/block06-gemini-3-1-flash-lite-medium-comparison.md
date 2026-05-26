# Block 06 Gemini 3.1 Flash-Lite Medium Comparison

This compares the first Gemini 3 Flash Preview scan run with the second Gemini 3.1 Flash-Lite run using the corrected transcription/spelling prompt.

Pricing assumptions from Google Gemini API pricing on 2026-05-25: Gemini 3 Flash Preview standard at $0.50/M input and $3.00/M output; Gemini 3.1 Flash-Lite standard at $0.25/M input and $1.50/M output. Output cost includes thinking tokens. BDT conversion uses an approximate planning rate of 1 USD = Tk 122.70.

## Totals

| Run | Model | Score | Prompt tokens | Billable output tokens | USD cost | Approx BDT | Avg/case |
|---|---|---:|---:|---:|---:|---:|---:|
| First | gemini-3-flash-preview | 139/182 | 113,963 | 46,141 | $0.1954 | Tk 23.98 | $0.0093 |
| Second | gemini-3.1-flash-lite | 138/182 | 116,882 | 17,106 | $0.0549 | Tk 6.73 | $0.0026 |

## Mark Comparison

| Eval label(s) | PDF pages | Score page | Output page | Max | Gemini 3 Flash | Gemini 3.1 Flash-Lite | Delta |
|---|---:|---:|---:|---:|---:|---:|---:|
| eval-001 | 2-8 | 7 | 8 | 10 | 9 | 9 | 0 |
| eval-002 | 9-16 | 15 | 16 | 4 | 3 | 3 | 0 |
| eval-003 | 17-24 | 23 | 24 | 14 | 14 | 14 | 0 |
| eval-004 | 25-31 | 30 | 31 | 20 | 17 | 16 | -1 |
| eval-005 | 32-38 | 37 | 38 | 2 | 2 | 2 | 0 |
| eval-006 | 39-45 | 44 | 45 | 3 | 3 | 3 | 0 |
| eval-007 | 46-56 | 55 | 56 | 10 | 2 | 2 | 0 |
| eval-008 | 57-72 | 71 | 72 | 15 | 4 | 5 | 1 |
| eval-010 | 73-79 | 78 | 79 | 3 | 1 | 1 | 0 |
| eval-011 | 80-86 | 85 | 86 | 3 | 3 | 3 | 0 |
| eval-012 | 87-92 | 91 | 92 | 8 | 8 | 8 | 0 |
| eval-013 | 93-99 | 98 | 99 | 4 | 1 | 0 | -1 |
| eval-014 | 100-106 | 105 | 106 | 3 | 3 | 3 | 0 |
| eval-015, eval-016 | 107-113 | 111 | 113 | 10 | 8 | 10 | 2 |
| eval-017 | 114-119 | 118 | 119 | 8 | 5 | 5 | 0 |
| eval-018 | 120-125 | 124 | 125 | 6 | 2 | 2 | 0 |
| eval-020 | 126-131 | 130 | 131 | 9 | 9 | 9 | 0 |
| eval-021 | 132-138 | 137 | 138 | 13 | 13 | 13 | 0 |
| eval-022 | 139-147 | 146 | 147 | 12 | 12 | 11 | -1 |
| eval-023 | 148-156 | 155 | 156 | 9 | 9 | 8 | -1 |
| eval-024 | 157-163 | 162 | 163 | 16 | 11 | 11 | 0 |

## Changed Cases Only

| Eval label(s) | PDF pages | Score page | Output page | Gemini 3 Flash | Gemini 3.1 Flash-Lite | Delta |
|---|---:|---:|---:|---:|---:|---:|
| eval-004 | 25-31 | 30 | 31 | 17/20 | 16/20 | -1 |
| eval-008 | 57-72 | 71 | 72 | 4/15 | 5/15 | 1 |
| eval-013 | 93-99 | 98 | 99 | 1/4 | 0/4 | -1 |
| eval-015, eval-016 | 107-113 | 111 | 113 | 8/10 | 10/10 | 2 |
| eval-022 | 139-147 | 146 | 147 | 12/12 | 11/12 | -1 |
| eval-023 | 148-156 | 155 | 156 | 9/9 | 8/9 | -1 |

## Notes

- Transcription prompt now explicitly says to preserve student wording as written and not silently correct spelling, grammar, capitalization, notation, punctuation, or word choice.
- Marking prompt now says not to withhold marks for spelling/grammar/capitalization/transliteration unless the mark scheme or levels rubric makes language accuracy part of the mark, or the error changes meaning.
- The top-level mark must equal the sum of subpart/mark-point marks; this caught an invalid Lite/MINIMAL Q3 output, so the clean PDF uses Lite/MEDIUM.
- Suspicious human-review items remain: eval-003 still got 14/14; eval-015/eval-016 Physics Q3 rose to 10/10; eval-020/eval-021 are still perfect. These need your manual validation against the PDF.
