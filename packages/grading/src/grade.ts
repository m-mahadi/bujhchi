import type { GradeResult, GradingContext } from "@bujhchi/types";

import { parseModelResponse } from "./parse";
import { buildGradingPrompt } from "./prompt";
import {
  createVertexGeminiProvider,
  type GradingProvider,
  type ProviderCallResult,
} from "./provider";

export async function grade(ctx: GradingContext): Promise<GradeResult> {
  try {
    return await gradeWithProvider(ctx);
  } catch (error) {
    return systemFailureResult(ctx, error);
  }
}

export async function gradeWithProvider(
  ctx: GradingContext,
  provider?: GradingProvider,
): Promise<GradeResult> {
  try {
    const messages = buildGradingPrompt(ctx);
    const gradingProvider = provider ?? createVertexGeminiProvider();
    const providerResult = await gradingProvider.generate(ctx, messages);
    let parsed: GradeResult;
    try {
      parsed = parseModelResponse(providerResult.text, ctx);
    } catch (error) {
      return systemFailureResult(ctx, error, providerResult);
    }

    return {
      ...parsed,
      raw_model_output: providerRawModelOutput(parsed, providerResult),
    };
  } catch (error) {
    return systemFailureResult(ctx, error);
  }
}

function providerRawModelOutput(
  parsed: GradeResult,
  providerResult: ProviderCallResult,
): Record<string, unknown> {
  return {
    provider: providerResult.provider,
    requested_model: providerResult.requested_model,
    model: providerResult.model,
    usage_metadata: providerResult.usage_metadata,
    latency_ms: providerResult.latency_ms,
    provider_text: providerResult.text,
    parsed_raw_model_output: parsed.raw_model_output,
  };
}

function systemFailureResult(
  ctx: GradingContext,
  error: unknown,
  providerResult?: ProviderCallResult,
): GradeResult {
  const maxMarks = normalizedMaxMarks(ctx.question_max_marks);
  const message = error instanceof Error ? error.message : String(error);

  return {
    outcome_type: "system_failure",
    marks_awarded: 0,
    max_marks: maxMarks,
    feedback_student:
      "We could not grade this answer because the grading service failed. Please try again.",
    feedback_teacher: systemFailureTeacherMessage(message),
    tags: ["system-failure"],
    subpart_breakdown: [
      {
        label: "system",
        marks_awarded: 0,
        max_marks: maxMarks,
        comment: "The grading adapter failed before it could mark this answer.",
      },
    ],
    raw_model_output: {
      error_message: message,
      prompt_version: ctx.prompt_version,
      model_id: ctx.model_id,
      ...(providerResult
        ? {
            provider: providerResult.provider,
            requested_model: providerResult.requested_model,
            model: providerResult.model,
            usage_metadata: providerResult.usage_metadata,
            latency_ms: providerResult.latency_ms,
            provider_text: providerResult.text,
          }
        : {}),
    },
    confidence_score: 0,
  };
}

function normalizedMaxMarks(maxMarks: number): number {
  if (!Number.isFinite(maxMarks)) return 0;
  return Math.max(0, Math.trunc(maxMarks));
}

function systemFailureTeacherMessage(message: string): string {
  if (
    message.includes("malformed GradeResult JSON") ||
    message.includes("Expected") ||
    message.includes("Invalid outcome_type")
  ) {
    return "Internal grading failure: model response could not be parsed into the GradeResult schema.";
  }

  return "Internal grading failure: provider call failed before a valid grade could be produced.";
}
