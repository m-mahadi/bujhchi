# Block 06 - Grading Prompt Refinement

Status: implemented, validated, and ready for handoff.

## Context

Block 06 uses the scan-only eval set in `packages/grading/evals/dataset/scan-case-manifest-2026-05-25.json` to tune the grading prompt against real Pearson Edexcel International GCSE question paper and mark scheme slices. Gemini 3.1 Flash-Lite remains the primary low-cost grader candidate.

Sonnet 4.6 was run through Claude Code as a prompt-review model and produced `packages/grading/evals/reports/block06-sonnet-4-6-prompt-mini-spec.md`. Its recommendation was to keep one shared prompt for now and add conditional marking mechanics instead of introducing subject overlays.

## Coverage Checked

The scan manifest and source page excerpts cover these mechanics:

- Bangla 4BA0/01: reading comprehension, order-of-elements rules, levels writing grids, and segment-based translation.
- English Language B 4EB1/01: AO1 retrieval, AO2 language/structure levels, and AO3 comparison levels.
- Mathematics B 4MB1/01: M/A/B marks, dependent marks, exact answers, bounds, trigonometry, and prompt-injection coverage as a known missing scan edge case.
- Physics 4PH1/1P: point-list questions, calculations, units/POT penalties, explanations, and diagram/refraction marking.
- Further Pure Mathematics 4PM1/01: calculus, show-that/CSO discipline, logs, inequalities, graph-sketch B marks, dependent marks, and skipped subparts.
- Edge cases: blank and unreadable fixtures are not present in the scan-only paper and remain covered by prompt/unit tests rather than the 21-case scan run.

## Decision

Use one general prompt, not subject-wise overlays.

Reasons:

- The needed changes are question-mechanic rules, not contradictory subject rules.
- Current `GradingContext` has no subject or paper metadata, so overlays would require widening shared types.
- The immediate risks are prompt behavior around show-that, levels, translation, selection rules, and skipped subparts; all can be handled conditionally in the shared prompt.

Subject overlays should be reconsidered only after repeated validated failures show that the same general rule needs different behavior by subject or paper family.

## Implementation Requirements

- Add prompt guidance for not over-crediting vague answers.
- Add show-that/prove-that/CSO/answer-given derivation discipline.
- Add final-form discipline for exact answers, bounds, inequalities, rounding, significant figures, and required form.
- Generalize selection rules from any-two to any-N.
- Strengthen levels marking as holistic best-fit, not point-counting.
- Add segment-by-segment translation guidance.
- Add `needs-human-review` tag guidance whenever `confidence_score < 0.7`.
- Add skipped/blank subpart handling while keeping whole-answer blank handling separate.
- Keep output schema and provider infrastructure unchanged.

## Validation

Required local checks:

- `npm run typecheck -w @bujhchi/grading`
- `npm test -w @bujhchi/grading`

Validated local checks:

- `npm run typecheck -w @bujhchi/grading`
- `npm test -w @bujhchi/grading`

Final retained eval runs:

- Gemini 3.1 Flash-Lite updated full run: `140/182`, all 21 scan cases parsed as `graded`, estimated cost about `$0.0558`.
- Gemini 3.1 Pro Preview full run: `135/182`, all 21 scan cases parsed as `graded`, estimated cost about `$0.7270`.
- Gemini 3.1 Pro Preview changed-cases rerun: exactly matched the first Pro run on the seven Lite/Pro disagreement cases.
- Grok 4.20 non-reasoning full run: `72/182` under the strict parser, with 4 `system_failure` cases caused by internally inconsistent top-level/subpart marks.
- Claude Sonnet 4.6 and Opus on Vertex: request shape and model IDs were validated where possible, but prediction calls were blocked by Anthropic access/quota/region constraints, so no Vertex Sonnet/Opus grader report was produced.

Cost note:

- The retained Gemini 3.1 Flash-Lite full run used the normal runner cap, avoiding the earlier one-off 32k output-cap cost spike.
- Keep the production/default output cap low enough to avoid runaway thinking, and rerun targeted high-risk cases after prompt edits before accepting the cost profile.

Recommended eval rerun order when this block is reopened:

1. `scan-012-math-q21` / `eval-013`: bounds case that dropped to 0/4.
2. `scan-019-fpm-q8` / `eval-022`: show-that/logs inequality, dropped 12/12 to 11/12.
3. `scan-020-fpm-q9` / `eval-023`: logs/show-that, dropped 9/9 to 8/9.
4. `scan-004-bangla-q7` / `eval-004`: segment-based translation.
5. `scan-007-english-q3` and `scan-008-english-q7`: AO2/AO3 levels.
6. `scan-014-physics-q3` / `eval-015, eval-016`: human-validated 10/10 regression guard.

## Remaining Human Validation

- Bangla Q5 (`eval-003`) at 14/14.
- Bangla Q4a (`eval-001`): Flash-Lite `8/10`, Pro Preview `9/10`.
- Bangla Q7 (`eval-004`): Flash-Lite `18/20`, Pro Preview `17/20`.
- English Q3/Q7 low levels scores before deciding the model under-credited them.
- Mathematics Q15/Q16 and Q21 bounds disagreements between Flash-Lite and Pro Preview.
- Further Pure Maths Q5/Q7 perfect scores (`eval-020`, `eval-021`).
- Blank, unreadable, and prompt-injection behavior on non-scan fixtures.

## Final Decision

Keep Gemini 3.1 Flash-Lite as the current primary grader candidate. It is cheaper than Pro Preview, scored higher on this paper, and matched the human-validated Physics Q3 `10/10` guard case. Pro Preview remains useful as an occasional comparator for contentious cases, but this run does not justify replacing Flash-Lite. Grok 4.20 non-reasoning should not be used as a primary grader for this prompt.
