import type { GradeAnswerResult, GradingProviderPort, ProviderGradeInput } from "@bujhchi/domain/grading";
import { normalizeWeakPoints } from "@bujhchi/domain/grading";
import { config } from "../config.js";

export class FakeGradingProvider implements GradingProviderPort {
  async grade(input: ProviderGradeInput): Promise<GradeAnswerResult> {
    const started = Date.now();
    const answerCount = input.gradingInput.answerEvidence.length;
    const scoreMax = inferScoreMax(input);
    const lowConfidence = input.gradingInput.questionItem.ambiguityFlags.length > 0 || input.gradingInput.markSchemeItem.ambiguityFlags.length > 0;
    const scoreAwarded = lowConfidence ? Math.max(0, Math.floor(scoreMax / 2)) : Math.min(scoreMax, answerCount);

    return {
      status: lowConfidence ? "needs_human_review" : "completed",
      score_awarded: scoreAwarded,
      score_max: scoreMax,
      marking_mode: input.gradingInput.questionItem.markingMode,
      rubric_breakdown: [
        {
          mark_id: "smoke-1",
          mark_type: input.gradingInput.questionItem.markingMode === "math_method_marks" ? "M" : "point",
          max_marks: scoreMax,
          awarded_marks: scoreAwarded,
          reason: "Deterministic fake provider: confirms only the one-question request shape and strict schema path.",
          evidence_refs: input.gradingInput.answerEvidence.map((item) => item.id),
          uncertainty: lowConfidence ? "high" : "medium"
        }
      ],
      rejected_claims: [],
      missing_evidence: answerCount === 0 ? ["No answer scans supplied."] : [],
      student_feedback: lowConfidence
        ? "This answer needs human review because the question or mark-scheme slice was ambiguous in OCR."
        : "Smoke grading completed. Use real providers for actual marks.",
      weak_points: normalizeWeakPoints(lowConfidence ? ["manual slice review needed"] : ["provider smoke result only"]),
      evidence_notes: [`Received ${answerCount} answer evidence item(s) for question ${input.gradingInput.targetQuestion}.`],
      confidence: lowConfidence ? 0.34 : 0.62,
      needs_human_review_reason: lowConfidence ? "OCR segmentation or QP/MS matching confidence is low." : undefined,
      source_refs: [
        { kind: "question", ref: input.gradingInput.questionItem.id },
        { kind: "mark_scheme", ref: input.gradingInput.markSchemeItem.id },
        ...input.gradingInput.answerEvidence.map((item) => ({ kind: "answer" as const, ref: item.id }))
      ],
      model: config.geminiModel,
      prompt_version: input.prompt.version,
      schema_version: input.prompt.outputSchemaVersion,
      input_hashes: input.gradingInput.inputHashes,
      estimated_cost: {
        provider: "fake",
        model: config.geminiModel,
        inputUnits: input.gradingInput.answerEvidence.length,
        outputUnits: config.maxGradingOutputTokens,
        estimatedUsd: 0,
        notes: ["fake grading does not call Gemini"]
      },
      latency_ms: Date.now() - started,
      metadata: {
        provider: "fake",
        prompt_id: input.prompt.id,
        prompt_hash: input.prompt.hash,
        output_token_limit: input.gradingInput.gradingOptions.maxOutputTokens,
        validation_passed: true
      }
    };
  }
}

function inferScoreMax(input: ProviderGradeInput): number {
  return input.gradingInput.markSchemeItem.maxMarks ?? input.gradingInput.questionItem.maxMarks ?? 4;
}
