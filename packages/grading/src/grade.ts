import type { GradeResult, GradingContext } from "@bujhchi/types";

import {
  createBedrockProvider,
  resolveBedrockGradingModelId,
} from "./bedrock-provider";
import { prepareAnswerImagesForGrading } from "./image-prep";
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
const DEFAULT_ESCALATION_MODEL_ID = "gemini-3.5-flash";
// Proven available in BOTH us-central1 and global (probed 2026-06-10); the
// escalation attempt falls back to it so a 404/outage on the escalation model
// can never take grading down entirely.
const ESCALATION_SAFETY_NET_MODEL_ID = "gemini-2.5-flash-lite";
// Worst case must stay under the 300s queue visibility timeout:
// first attempt 120s + escalation 80s + safety net 80s = 280s.
const ESCALATION_TIMEOUT_MS = 80_000;

// A cheap tier-1 model's costliest mistake is a confident false zero: valid
// working scored 0 (e.g. it failed to award method/M marks). Confidence is not
// a usable signal here (the wrong grades come back at ~1.0), but those misses
// cluster on multi-mark questions scored 0 — cheap to detect and route up.
// Default 3: a 0 on a question worth >=3 marks gets the stronger model. Mid
// scores and small-question zeros stay on the cheap tier.
const DEFAULT_ZERO_ESCALATION_MIN_MARKS = 3;

export function resolveGradingEscalationModelId(
  env: Record<string, string | undefined> = process.env,
): string {
  return env.GEMINI_GRADING_ESCALATION_MODEL ?? DEFAULT_ESCALATION_MODEL_ID;
}

export type GradingProviderKind = "vertex" | "bedrock";

export interface GradeOptions {
  /** Primary-attempt provider. Overrides GRADING_PROVIDER for this call (the worker sets it per teacher). */
  providerKind?: GradingProviderKind;
}

/** Global primary-provider switch: GRADING_PROVIDER=bedrock routes first attempts to Bedrock. */
export function resolveGradingProviderKind(
  env: Record<string, string | undefined> = process.env,
): GradingProviderKind {
  return env.GRADING_PROVIDER === "bedrock" ? "bedrock" : "vertex";
}

/** Escalation-provider switch: GRADING_ESCALATION_PROVIDER=bedrock escalates to Bedrock (default Kimi K2.5). */
export function resolveGradingEscalationProviderKind(
  env: Record<string, string | undefined> = process.env,
): GradingProviderKind {
  return env.GRADING_ESCALATION_PROVIDER === "bedrock" ? "bedrock" : "vertex";
}

export function resolveBedrockEscalationModelId(
  env: Record<string, string | undefined> = process.env,
): string {
  return env.GRADING_ESCALATION_MODEL ?? resolveBedrockGradingModelId(env);
}

export function resolveZeroEscalationMinMarks(
  env: Record<string, string | undefined> = process.env,
): number {
  // 0 disables zero-routing entirely; otherwise a positive integer floor.
  const raw = env.GRADING_ESCALATE_ZERO_MIN_MARKS;
  if (raw === undefined) return DEFAULT_ZERO_ESCALATION_MIN_MARKS;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 0) {
    return DEFAULT_ZERO_ESCALATION_MIN_MARKS;
  }
  return parsed;
}

export function shouldEscalate(
  result: GradeResult,
  zeroEscalationMinMarks: number = resolveZeroEscalationMinMarks(),
): boolean {
  // system_failure: provider timed out / returned no text / unparseable.
  // input_unreadable + blank: the lite model often misreads lined or graph
  // paper as unreadable/empty — worth one look from the stronger model.
  if (
    result.outcome_type === "system_failure" ||
    result.outcome_type === "input_unreadable" ||
    result.outcome_type === "blank"
  ) {
    return true;
  }

  if (result.outcome_type === "graded") {
    // Costliest cheap-model miss: a high-stakes answer scored 0 (often a
    // withheld method mark on correct working). Route just these up.
    if (
      zeroEscalationMinMarks > 0 &&
      result.marks_awarded === 0 &&
      result.max_marks >= zeroEscalationMinMarks
    ) {
      return true;
    }
    // The cheap model itself flagged uncertainty — honour it.
    if (result.tags?.includes("needs-human-review")) {
      return true;
    }
  }

  return false;
}

export async function grade(
  ctx: GradingContext,
  options?: GradeOptions,
): Promise<GradeResult> {
  try {
    const primaryKind = options?.providerKind ?? resolveGradingProviderKind();
    // Bedrock model ids live in a different namespace than the worker's
    // Gemini model env, so a Bedrock primary re-pins model_id itself.
    const primaryCtx: GradingContext =
      primaryKind === "bedrock"
        ? { ...ctx, model_id: resolveBedrockGradingModelId() }
        : ctx;
    // First attempt: requested model only. Pinning fallbackModel to the same
    // id disables the provider's internal same-tier fallback so total latency
    // stays bounded under the queue visibility timeout.
    const first = await gradeWithProvider(
      primaryCtx,
      primaryKind === "bedrock"
        ? createBedrockProvider()
        : ctx.model_id
          ? createVertexGeminiProvider({ fallbackModel: ctx.model_id })
          : undefined,
    );
    if (!shouldEscalate(first)) {
      return first;
    }

    const escalationKind = resolveGradingEscalationProviderKind();
    const escalationModelId =
      escalationKind === "bedrock"
        ? resolveBedrockEscalationModelId()
        : resolveGradingEscalationModelId();
    if (!escalationModelId || escalationModelId === primaryCtx.model_id) {
      return first;
    }

    let escalated = await gradeWithProvider(
      { ...ctx, model_id: escalationModelId },
      escalationKind === "bedrock"
        ? createBedrockProvider({ timeoutMs: ESCALATION_TIMEOUT_MS })
        : createVertexGeminiProvider({
            fallbackModel: ESCALATION_SAFETY_NET_MODEL_ID,
            timeoutMs: ESCALATION_TIMEOUT_MS,
          }),
    );

    // The Vertex escalation call carries its own internal safety-net fallback;
    // Bedrock has none, so a crashed Bedrock escalation gets the same Vertex
    // safety net explicitly — a Bedrock outage can never take grading down.
    if (escalationKind === "bedrock" && escalated.outcome_type === "system_failure") {
      escalated = await gradeWithProvider(
        { ...ctx, model_id: ESCALATION_SAFETY_NET_MODEL_ID },
        createVertexGeminiProvider({
          fallbackModel: ESCALATION_SAFETY_NET_MODEL_ID,
          timeoutMs: ESCALATION_TIMEOUT_MS,
        }),
      );
    }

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
        escalated_from_model: primaryCtx.model_id,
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
    const preparedImages = await prepareAnswerImagesForGrading(ctx.answer_images);
    const preparedCtx: GradingContext = {
      ...ctx,
      answer_images: preparedImages.map((image) => image.buffer),
    };
    const messages = buildGradingPrompt(preparedCtx);
    const gradingProvider = provider ?? createVertexGeminiProvider();
    const providerResult = await gradingProvider.generate(preparedCtx, messages);
    let parsed: GradeResult;
    try {
      parsed = parseModelResponse(providerResult.text, preparedCtx);
    } catch (error) {
      return systemFailureResult(preparedCtx, error, providerResult);
    }

    return {
      ...parsed,
      raw_model_output: providerRawModelOutput(parsed, providerResult, preparedImages),
    };
  } catch (error) {
    return systemFailureResult(ctx, error);
  }
}

function providerRawModelOutput(
  parsed: GradeResult,
  providerResult: ProviderCallResult,
  preparedImages: Awaited<ReturnType<typeof prepareAnswerImagesForGrading>>,
): Record<string, unknown> {
  return {
    provider: providerResult.provider,
    requested_model: providerResult.requested_model,
    model: providerResult.model,
    usage_metadata: providerResult.usage_metadata,
    latency_ms: providerResult.latency_ms,
    provider_text: providerResult.text,
    prepared_images: preparedImages.map((image) => ({
      transformed: image.transformed,
      original_bytes: image.original_bytes,
      optimized_bytes: image.optimized_bytes,
      original_width: image.original_width,
      original_height: image.original_height,
      optimized_width: image.optimized_width,
      optimized_height: image.optimized_height,
    })),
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
