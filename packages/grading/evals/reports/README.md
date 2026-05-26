# Eval Reports

Generated human-review artifacts for grading eval runs live here.

## Block 06 final working conclusion

Use `gemini-3.1-flash-lite` on Vertex `global` as the current primary low-cost grader candidate.

Latest full-run comparison:

- Gemini 3.1 Flash-Lite updated full run: `140/182`, all 21 cases parsed as `graded`, estimated cost about `$0.0558`.
- Gemini 3.1 Pro Preview full run: `135/182`, all 21 cases parsed as `graded`, estimated cost about `$0.7270`.
- Grok 4.20 non-reasoning full run: `72/182` under the strict parser, with 4 schema/arithmetic `system_failure` cases.
- Claude Sonnet 4.6 and Opus on Vertex were request-shape-valid but blocked by Anthropic model access/quota/region constraints, so no Vertex Sonnet/Opus grader report exists.

Important guardrail: Physics Q3 (`scan-014`, old `eval-015`/`eval-016`) was human-validated as `10/10`. Flash-Lite gave `10/10`; Gemini 3.1 Pro Preview repeatedly gave `8/10`; Grok produced inconsistent top-level/subpart marks.

## Block 06 artifact map

Source and prompt-review artifacts:

- `block06-scan-contexts-2026-05-25.json`: extracted scan eval contexts used by the one-off runners.
- `block06-source-page-excerpts.txt`: source question paper / mark scheme excerpts used for prompt review.
- `block06-sonnet-4-6-prompt-mini-spec.md`: Sonnet 4.6 prompt-refinement review via Claude Code.
- `block06-kimi-k2-6-adversarial-review.md`: Kimi K2.6 adversarial review of the prompt/code/eval direction.
- `block06-sonnet-4-6-vertex-access-note.md`: direct Vertex Anthropic Sonnet/Opus access attempts and errors.

Gemini Flash-Lite artifacts:

- `block06-real-eval-gemini-3-1-flash-lite-medium.json`: earlier medium run.
- `block06-gemini-3-1-flash-lite-medium-comparison.md`: comparison for the earlier medium run.
- `block06-real-eval-gemini-3.1-flash-lite-updated-full-after-kimi.json`: retained updated full run.
- `block06-gemini-3-1-flash-lite-updated-full-after-kimi-comparison.md`: retained updated full-run comparison.

Comparator artifacts:

- `block06-real-eval-gemini-3.1-pro-preview-gemini-3-1-pro-preview-full.json`: Gemini 3.1 Pro Preview full run.
- `block06-gemini-3-1-pro-preview-vs-flash-lite-comparison.md`: Pro Preview vs Flash-Lite comparison.
- `block06-real-eval-gemini-3.1-pro-preview-gemini-3-1-pro-preview-changed-cases-rerun.json`: Pro Preview rerun on the seven changed cases.
- `block06-gemini-3-1-pro-preview-changed-cases-rerun-note.md`: stability note for the Pro changed-cases rerun.
- `block06-real-eval-xai-grok-4.20-non-reasoning-grok-4-20-non-reasoning-full.json`: Grok 4.20 non-reasoning full run via Vertex OpenAI-compatible endpoint.
- `block06-grok-4-20-non-reasoning-vs-gemini-3-1-flash-lite-comparison.md`: Grok vs Flash-Lite comparison.

## Block 06 scan review pack

- File: `block06-scan-human-review-pack.pdf`
- Source run: Gemini 3 Flash scan-only grading run on 2026-05-25
- Student answers: `../dataset/student-answer-scans-2026-05-25/`
- Case manifest: `../dataset/scan-case-manifest-2026-05-25.json`
- Contents: question paper pages, mark scheme pages, scan answer image(s), and model output for each scan case.

The PDF is intentionally checked into the repo because it is the human validation artifact for the first Block 06 real-model grading pass.

## Block 06 Gemini 3.1 Flash-Lite review pack

- File: `block06-scan-human-review-pack-gemini-3-1-flash-lite-medium.pdf`
- Raw report: `block06-real-eval-gemini-3-1-flash-lite-medium.json`
- Comparison: `block06-gemini-3-1-flash-lite-medium-comparison.md`
- Source run: Gemini 3.1 Flash-Lite scan-only grading run on 2026-05-25, using medium thinking.
- Prompt correction: transcription preserves student wording as written, and spelling/grammar are not mark-deductible unless the mark scheme or levels rubric makes language accuracy part of the mark or the error changes meaning.
