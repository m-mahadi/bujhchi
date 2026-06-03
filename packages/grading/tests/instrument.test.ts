import type { GradeResult, GradingContext, Grader } from "@bujhchi/types";
import { describe, expect, it } from "vitest";

import {
  COST_ALERT_MULTIPLIER,
  COST_BASELINE_MICROS_PER_ANSWER,
  decideGradingPath,
  estimateGradeCostMicros,
  fakeGrade,
  instrumentGrader,
  type AiProviderCallInput,
  type CostAlert,
  type GradeUsage,
  type ProviderCallContext,
} from "../src";
import { runGraderContract } from "./contracts/grader-contract";

function gradingCtx(images = 2): GradingContext {
  return {
    question_text: "What is 2+2?",
    question_max_marks: 5,
    mark_scheme_text: "4 = full marks",
    answer_images: Array.from({ length: images }, (_, i) => Buffer.from(`img-${i}`)),
    prompt_version: "v1",
    model_id: "gemini-2.5-flash",
  };
}

function providerCtx(over: Partial<ProviderCallContext> = {}): ProviderCallContext {
  return {
    feature: "assignment_grading",
    request_id: "req-1",
    worker_job_id: null,
    teacher_id: "11111111-1111-4111-8111-111111111111",
    student_id: null,
    batch_id: null,
    assignment_delivery_id: null,
    batch_processing_run_id: "22222222-2222-4222-8222-222222222222",
    answer_upload_id: "33333333-3333-4333-8333-333333333333",
    prompt_version: "v1",
    model_id: "gemini-2.5-flash",
    ...over,
  };
}

function realLikeGrader(usage: Partial<GradeUsage> & { tokens?: [number, number] }): Grader {
  const [input, output] = usage.tokens ?? [1200, 300];
  return async (ctx) => ({
    outcome_type: "graded",
    marks_awarded: 3,
    max_marks: ctx.question_max_marks || 5,
    feedback_student: "ok",
    feedback_teacher: "ok",
    tags: [],
    subpart_breakdown: [],
    confidence_score: 0.9,
    raw_model_output: {
      provider: "vertex",
      model: "gemini-2.5-flash",
      usage_metadata: { input_token_count: input, output_token_count: output },
      latency_ms: 250,
    },
  });
}

const systemFailureGrader: Grader = async (ctx) => ({
  outcome_type: "system_failure",
  marks_awarded: 0,
  max_marks: ctx.question_max_marks || 5,
  feedback_student: "failed",
  feedback_teacher: "failed",
  tags: ["system-failure"],
  subpart_breakdown: [],
  confidence_score: 0,
  raw_model_output: {
    provider: "vertex",
    model: "gemini-2.5-flash",
    usage_metadata: { input_token_count: 10, output_token_count: 0 },
    latency_ms: 40,
  },
});

function capture(): { rows: AiProviderCallInput[]; record: (r: AiProviderCallInput) => Promise<void> } {
  const rows: AiProviderCallInput[] = [];
  return { rows, record: async (r) => void rows.push(r) };
}

describe("instrumentGrader", () => {
  it("records one succeeded ai_provider_calls row and returns the grade unchanged", async () => {
    const { rows, record } = capture();
    const grader = instrumentGrader(realLikeGrader({ tokens: [1200, 300] }), providerCtx(), {
      recordProviderCall: record,
    });
    const result = await grader(gradingCtx(2));

    expect(result.outcome_type).toBe("graded");
    expect(result.marks_awarded).toBe(3);

    expect(rows).toHaveLength(1);
    const row = rows[0]!;
    expect(row.feature).toBe("assignment_grading");
    expect(row.status).toBe("succeeded");
    expect(row.provider).toBe("vertex");
    expect(typeof row.model_id).toBe("string");
    expect(row.model_id.length).toBeGreaterThan(0);
    expect(row.input_token_count).toBe(1200);
    expect(row.output_token_count).toBe(300);
    expect(row.image_count).toBe(2);
    expect(typeof row.latency_ms).toBe("number");
    expect((row.latency_ms ?? -1)).toBeGreaterThanOrEqual(0);
    expect((row.estimated_cost_micros ?? 0)).toBeGreaterThan(0);
    expect(row.cost_currency).toBe("USD");
    expect(row.teacher_id).toBe("11111111-1111-4111-8111-111111111111");
    expect(row.batch_processing_run_id).toBe("22222222-2222-4222-8222-222222222222");
    expect(row.answer_upload_id).toBe("33333333-3333-4333-8333-333333333333");
  });

  it("records a failed row when the grade is a system_failure", async () => {
    const { rows, record } = capture();
    const grader = instrumentGrader(systemFailureGrader, providerCtx(), { recordProviderCall: record });
    const result = await grader(gradingCtx(1));
    expect(result.outcome_type).toBe("system_failure");
    expect(rows).toHaveLength(1);
    expect(rows[0]!.status).toBe("failed");
  });

  it("records a failed row and rethrows when the grader throws", async () => {
    const { rows, record } = capture();
    const throwing: Grader = async () => {
      throw new Error("provider exploded");
    };
    const grader = instrumentGrader(throwing, providerCtx(), { recordProviderCall: record });
    await expect(grader(gradingCtx(1))).rejects.toThrow();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.status).toBe("failed");
  });

  it("fires a cost alert when the estimated cost exceeds the alert threshold", async () => {
    const alerts: CostAlert[] = [];
    const { record } = capture();
    const grader = instrumentGrader(realLikeGrader({ tokens: [5_000_000, 2_000_000] }), providerCtx(), {
      recordProviderCall: record,
      onCostAlert: (a) => void alerts.push(a),
    });
    await grader(gradingCtx(1));
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.estimated_cost_micros).toBeGreaterThan(
      COST_ALERT_MULTIPLIER * COST_BASELINE_MICROS_PER_ANSWER,
    );
  });

  it("does not fire a cost alert for a normal-sized grade", async () => {
    const alerts: CostAlert[] = [];
    const { record } = capture();
    const grader = instrumentGrader(realLikeGrader({ tokens: [0, 0] }), providerCtx(), {
      recordProviderCall: record,
      onCostAlert: (a) => void alerts.push(a),
    });
    await grader(gradingCtx(1));
    expect(alerts).toHaveLength(0);
  });

  it("preserves the Grader contract (Block 12 suite) when wrapping fakeGrade", () => {
    const instrumented = instrumentGrader(fakeGrade, providerCtx(), {
      recordProviderCall: async () => {},
    });
    runGraderContract("instrumented-fakeGrade", instrumented);
  });
});

describe("estimateGradeCostMicros", () => {
  it("is monotonic in token counts and zero at zero usage", () => {
    const zero = estimateGradeCostMicros({
      input_token_count: 0,
      output_token_count: 0,
      image_count: 0,
      provider: "vertex",
      model_id: "gemini-2.5-flash",
    });
    const some = estimateGradeCostMicros({
      input_token_count: 1000,
      output_token_count: 500,
      image_count: 2,
      provider: "vertex",
      model_id: "gemini-2.5-flash",
    });
    const more = estimateGradeCostMicros({
      input_token_count: 10_000,
      output_token_count: 5_000,
      image_count: 2,
      provider: "vertex",
      model_id: "gemini-2.5-flash",
    });
    expect(zero).toBe(0);
    expect(some).toBeGreaterThan(0);
    expect(more).toBeGreaterThan(some);
  });
});

describe("decideGradingPath", () => {
  it("routes kill switch to killed, then real, then fake", () => {
    expect(decideGradingPath({ killSwitch: true, realEnabled: true })).toBe("killed");
    expect(decideGradingPath({ killSwitch: true, realEnabled: false })).toBe("killed");
    expect(decideGradingPath({ killSwitch: false, realEnabled: true })).toBe("real");
    expect(decideGradingPath({ killSwitch: false, realEnabled: false })).toBe("fake");
  });
});
