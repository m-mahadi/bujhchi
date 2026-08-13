import type { GradeResult, Grader, GradingContext } from "@bujhchi/types";

/**
 * Per-answer cost baseline, in USD micros (1 USD = 1_000_000 micros).
 *
 * Derivation (design/04-business-model-and-credits.md, "Cost and margin
 * assumptions"): the Block 02 rough batch-processing cost is ~Tk 0.26 on the
 * cheap path and ~Tk 0.31 at an 80% cheap / 20% strong-model blend. AI
 * providers bill in USD, and `ai_provider_calls.estimated_cost_micros` is a USD
 * micros estimate (contract C1). At ~Tk 110 per USD, ~Tk 0.31 ≈ $0.0028 ≈ 2.8k
 * micros; we round to a clean 3_000 USD micros as the typical per-answer cost.
 * This is intentionally an estimate to be revisited once real `ai_provider_calls`
 * token data arrives.
 */
export const COST_BASELINE_MICROS_PER_ANSWER = 3_000;

/** A per-answer cost above this multiple of the baseline raises a cost alert. */
export const COST_ALERT_MULTIPLIER = 2;

// USD-micros cost rates. Intentionally conservative blended estimates (not a
// single provider's list price): a typical assignment answer stays well under
// the baseline, while a pathologically large answer crosses 2× baseline.
const INPUT_MICROS_PER_TOKEN = 0.3;
const OUTPUT_MICROS_PER_TOKEN = 1.2;
const MICROS_PER_IMAGE = 100;

export interface GradeUsage {
  input_token_count: number;
  output_token_count: number;
  image_count: number;
  provider: string;
  model_id: string;
}

export interface ProviderCallContext {
  feature: "assignment_grading" | "question_extraction" | "self_practice_grading";
  request_id?: string | null;
  worker_job_id?: string | null;
  teacher_id?: string | null;
  student_id?: string | null;
  batch_id?: string | null;
  assignment_delivery_id?: string | null;
  batch_processing_run_id?: string | null;
  answer_upload_id?: string | null;
  prompt_version: string;
  model_id: string;
}

export interface AiProviderCallInput {
  feature: string;
  status: "succeeded" | "failed";
  provider: string;
  model_id: string;
  prompt_version: string | null;
  input_token_count: number | null;
  output_token_count: number | null;
  image_count: number;
  estimated_cost_micros: number | null;
  cost_currency: string | null;
  latency_ms: number | null;
  request_id: string | null;
  worker_job_id: string | null;
  teacher_id: string | null;
  student_id: string | null;
  batch_id: string | null;
  assignment_delivery_id: string | null;
  batch_processing_run_id: string | null;
  answer_upload_id: string | null;
  error_message: string | null;
}

export interface CostAlert {
  estimated_cost_micros: number;
  baseline_micros: number;
  threshold_micros: number;
  context: ProviderCallContext;
}

export interface InstrumentGraderDeps {
  recordProviderCall: (row: AiProviderCallInput) => Promise<void>;
  onCostAlert?: (alert: CostAlert) => void | Promise<void>;
  now?: () => number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function coerceCount(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function readInputTokens(usageMetadata: Record<string, unknown>): number {
  return coerceCount(
    usageMetadata.input_token_count ??
      usageMetadata.prompt_token_count ??
      usageMetadata.promptTokenCount,
  );
}

function readOutputTokens(usageMetadata: Record<string, unknown>): number {
  return coerceCount(
    usageMetadata.output_token_count ??
      usageMetadata.candidates_token_count ??
      usageMetadata.candidatesTokenCount,
  );
}

function readString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

/**
 * Reads provider/model/usage from `result.raw_model_output` (where the real
 * `grade()` attaches `{ provider, model, usage_metadata, latency_ms }`).
 * Returns null when no `usage_metadata` is present (e.g. `fakeGrade`, which
 * makes no provider call and so must not produce a cost row).
 */
export function extractGradeUsage(
  result: GradeResult,
  ctx: GradingContext,
): GradeUsage | null {
  const raw = result.raw_model_output;
  if (!isRecord(raw)) {
    return null;
  }

  const usageMetadata = raw.usage_metadata;
  if (!isRecord(usageMetadata)) {
    return null;
  }

  return {
    input_token_count: readInputTokens(usageMetadata),
    output_token_count: readOutputTokens(usageMetadata),
    image_count: ctx.answer_images.length,
    provider: readString(raw.provider) ?? "unknown",
    model_id: readString(raw.model) ?? ctx.model_id,
  };
}

/**
 * Monotonic USD-micros cost model. Returns exactly 0 when both token counts are
 * 0 (a no-op / non-billed call) and strictly increases with token counts.
 */
export function estimateGradeCostMicros(usage: GradeUsage): number {
  const inputTokens = Math.max(0, usage.input_token_count);
  const outputTokens = Math.max(0, usage.output_token_count);

  if (inputTokens === 0 && outputTokens === 0) {
    return 0;
  }

  const imageCount = Math.max(0, usage.image_count);
  const micros =
    inputTokens * INPUT_MICROS_PER_TOKEN +
    outputTokens * OUTPUT_MICROS_PER_TOKEN +
    imageCount * MICROS_PER_IMAGE;

  return Math.round(micros);
}

/**
 * Wraps a Grader: calls it, derives usage/latency/cost from the returned
 * GradeResult, records exactly ONE `ai_provider_calls` row via the injected
 * recorder seam, fires `onCostAlert` when the per-answer cost exceeds
 * 2× baseline, and returns the GradeResult UNCHANGED. A grader throw is
 * recorded as a `failed` row (best-effort usage) and rethrown.
 */
export function instrumentGrader(
  grader: Grader,
  ctx: ProviderCallContext,
  deps: InstrumentGraderDeps,
): Grader {
  const clock = deps.now ?? Date.now;

  return async (gradingCtx: GradingContext): Promise<GradeResult> => {
    const start = clock();

    let result: GradeResult;
    try {
      result = await grader(gradingCtx);
    } catch (error) {
      const failedRow: AiProviderCallInput = buildRow({
        ctx,
        gradingCtx,
        usage: null,
        status: "failed",
        estimatedCostMicros: null,
        latencyMs: Math.max(0, clock() - start),
        errorMessage: classifyError(error),
      });
      await deps.recordProviderCall(failedRow);
      throw error;
    }

    const usage = extractGradeUsage(result, gradingCtx);
    const latencyMs = Math.max(0, clock() - start);
    const estimatedCostMicros = usage ? estimateGradeCostMicros(usage) : null;
    const status: "succeeded" | "failed" =
      result.outcome_type === "system_failure" ? "failed" : "succeeded";

    const row = buildRow({
      ctx,
      gradingCtx,
      usage,
      status,
      estimatedCostMicros,
      latencyMs,
      errorMessage: status === "failed" ? "grading system failure" : null,
    });

    // Best-effort on the SUCCESS path: the grade already completed (and, on the
    // real path, already cost money). A transient metrics/alert failure must NOT
    // bubble up — the worker would classify it as a retryable grader failure and
    // re-grade the answer, double-billing the provider. Losing one cost-audit row
    // is the lesser evil; the recorder logs its own failures internally.
    try {
      await deps.recordProviderCall(row);
    } catch {
      // swallow — never fail a completed grade on an instrumentation hiccup.
    }

    if (
      estimatedCostMicros != null &&
      estimatedCostMicros > COST_ALERT_MULTIPLIER * COST_BASELINE_MICROS_PER_ANSWER
    ) {
      try {
        await deps.onCostAlert?.({
          estimated_cost_micros: estimatedCostMicros,
          baseline_micros: COST_BASELINE_MICROS_PER_ANSWER,
          threshold_micros: COST_ALERT_MULTIPLIER * COST_BASELINE_MICROS_PER_ANSWER,
          context: ctx,
        });
      } catch {
        // swallow — a cost-alert sink failure must not fail a completed grade.
      }
    }

    return result;
  };
}

function classifyError(error: unknown): string {
  // Stable error class only — never raw provider/stack text (Failure Taxonomy
  // do_not_leak: provider/stack text).
  return error instanceof Error ? error.name : "GraderError";
}

function buildRow(args: {
  ctx: ProviderCallContext;
  gradingCtx: GradingContext;
  usage: GradeUsage | null;
  status: "succeeded" | "failed";
  estimatedCostMicros: number | null;
  latencyMs: number | null;
  errorMessage: string | null;
}): AiProviderCallInput {
  const { ctx, gradingCtx, usage, status, estimatedCostMicros, latencyMs } = args;

  return {
    feature: ctx.feature,
    status,
    provider: usage?.provider ?? "unknown",
    model_id: usage?.model_id ?? ctx.model_id,
    prompt_version: ctx.prompt_version,
    input_token_count: usage ? usage.input_token_count : null,
    output_token_count: usage ? usage.output_token_count : null,
    image_count: gradingCtx.answer_images.length,
    estimated_cost_micros: estimatedCostMicros,
    cost_currency: estimatedCostMicros != null ? "USD" : null,
    latency_ms: latencyMs,
    request_id: ctx.request_id ?? null,
    worker_job_id: ctx.worker_job_id ?? null,
    teacher_id: ctx.teacher_id ?? null,
    student_id: ctx.student_id ?? null,
    batch_id: ctx.batch_id ?? null,
    assignment_delivery_id: ctx.assignment_delivery_id ?? null,
    batch_processing_run_id: ctx.batch_processing_run_id ?? null,
    answer_upload_id: ctx.answer_upload_id ?? null,
    error_message: args.errorMessage,
  };
}
