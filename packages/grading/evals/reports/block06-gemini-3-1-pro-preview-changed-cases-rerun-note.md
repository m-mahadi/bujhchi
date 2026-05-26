# Block 06 Gemini 3.1 Pro Preview Changed-Cases Rerun

Date: 2026-05-26 Asia/Dhaka.

Reran only the seven cases where the first Gemini 3.1 Pro Preview full run differed from Gemini 3.1 Flash-Lite. The rerun used the same prompt version, model, and Vertex `global` location.

## Totals

- Cases rerun: 7
- Outcomes: graded: 7
- Prompt tokens: 43,319
- Candidate tokens: 6,377
- Thoughts tokens: 8,413
- Total tokens: 58,109
- Latency: 159.9s
- Estimated cost: $0.2641 / Tk 32.41

## Case Stability

| Case | Question | Lite | Pro full run | Pro rerun | Stable? | Note |
|---|---|---:|---:|---:|---|---|
| scan-001-bangla-q4a | Q4(a)(i)-(viii) | 8/10 | 9/10 | 9/10 | yes | No change from first Pro run. |
| scan-004-bangla-q7 | Q7 | 18/20 | 17/20 | 17/20 | yes | No change from first Pro run. |
| scan-007-english-q3 | Q3 | 2/10 | 1/10 | 1/10 | yes | No change from first Pro run. |
| scan-008-english-q7 | Q7 | 5/15 | 4/15 | 4/15 | yes | No change from first Pro run. |
| scan-011-math-q15-q16 | Q15 and Q16 | 8/8 | 6/8 | 6/8 | yes | No change from first Pro run. |
| scan-012-math-q21 | Q21 | 0/4 | 1/4 | 1/4 | yes | Bounds case; Pro remained 1/4 while Lite remained 0/4. |
| scan-014-physics-q3 | Q3(a)-(d) | 10/10 | 8/10 | 8/10 | yes | Human-validated 10/10 guard case; Pro remained under-marked at 8/10. |

## Conclusion

The Pro/Lite differences were stable on rerun. This reduces the chance that the first Pro result was a transient sampling artifact. It strengthens the earlier recommendation: keep Gemini 3.1 Flash-Lite as primary and use Pro Preview only for occasional secondary checks, not as a replacement.
