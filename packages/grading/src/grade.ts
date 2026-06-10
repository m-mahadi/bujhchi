import type { GradeResult, GradingContext } from "@bujhchi/types";

import { parseModelResponse } from "./parse";
import { buildGradingPrompt } from "./prompt";
import {
  createVertexGeminiProvider,
  type GradingProvider,
  type ProviderCallResult,
} from "./provider";

/**
 * Escalation router: lined/graph-paper photos and other hard scans make the
 * lite thinking model stall past its timeout or burn the whole output budget
 * on thinking (no answer text). One bounded attempt on the requested model,
 * then one attempt on a stronger model before giving up — so a hard scan gets
 * a real second opinion instead of a system_failure.
 */
const DEFAULT_ESCALATION_MODEL_ID = "gemini-3.1-pro-preview";
const ESCALATION_TIMEOUT_MS = 150_000;

export function resolveGradingEscalationModelId(
  env: Record<string, string | undefined> = process.env,
): string {
  return env.GEMINI_GRADING_ESCALATION_MODEL ?? DEFAULT_ESCALATION_MODEL_ID;
}

function shouldEscalate(result: GradeResult): boolean {
  // system_failure: provider timed out / returned no text / unparseable.
  // input_unreadable + blank: the lite model often misreads lined or graph
  // paper as unreadable/empty — worth one look from the stronger model.
  return (
    result.outcome_type === "system_failure" ||
    result.outcome_type === "input_unreadable" ||
    result.outcome_type === "blank"
  );
}

export async function grade(ctx: GradingContext): Promise<GradeResult> {
  try {
    // First attempt: requested model only. Pinning fallbackModel to the same
    // id disables the provider's internal same-tier fallback so total latency
    // stays bounded under the queue visibility timeout.
    const first = await gradeWithProvider(
      ctx,
      ctx.model_id
        ? createVertexGeminiProvider({ fallbackModel: ctx.model_id })
        : undefined,
    );
    if (!shouldEscalate(first)) {
      return first;
    }

    const escalationModelId = resolveGradingEscalationModelId();
    if (!escalationModelId || escalationModelId === ctx.model_id) {
      return first;
    }

    const escalated = await gradeWithProvider(
      { ...ctx, model_id: escalationModelId },
      createVertexGeminiProvider({
        fallbackModel: escalationModelId,
        timeoutMs: ESCALATION_TIMEOUT_MS,
      }),
    );

    // If the stronger model also crashed, prefer whichever attempt produced a
    // real judgement (e.g. lite said input_unreadable, pro timed out).
    if (escalated.outcome_type === "system_failure" && first.outcome_type !== "system_failure") {
      return first;
    }

    const escalatedRaw =
      escalated.raw_model_output && typeof escalated.raw_model_output === "object"
        ? (escalated.raw_model_output as Record<string, unknown>)
        : {};
    return {
      ...escalated,
      raw_model_output: {
        ...escalatedRaw,
        escalated_from_model: ctx.model_id,
        first_attempt_outcome: first.outcome_type,
      },
    };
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
