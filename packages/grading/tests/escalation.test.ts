import { describe, expect, it } from "vitest";

import type { GradeResult } from "@bujhchi/types";

import { resolveBedrockGradingModelId } from "../src/bedrock-provider";
import {
  resolveBedrockEscalationModelId,
  resolveGradingEscalationProviderKind,
  resolveGradingProviderKind,
  resolveZeroEscalationMinMarks,
  shouldEscalate,
} from "../src/grade";

function result(overrides: Partial<GradeResult> = {}): GradeResult {
  return {
    outcome_type: "graded",
    marks_awarded: 2,
    max_marks: 4,
    feedback_student: "ok",
    feedback_teacher: "ok",
    tags: [],
    subpart_breakdown: [],
    raw_model_output: {},
    confidence_score: 0.95,
    ...overrides,
  };
}

describe("shouldEscalate", () => {
  it("escalates hard provider outcomes", () => {
    expect(shouldEscalate(result({ outcome_type: "system_failure" }))).toBe(true);
    expect(shouldEscalate(result({ outcome_type: "input_unreadable" }))).toBe(true);
    expect(shouldEscalate(result({ outcome_type: "blank" }))).toBe(true);
  });

  it("routes a high-stakes zero (the costly false-negative) to the stronger model", () => {
    // confidently 0/4 — the catastrophic 'correct work scored 0' case
    expect(shouldEscalate(result({ marks_awarded: 0, max_marks: 4 }), 3)).toBe(true);
    expect(shouldEscalate(result({ marks_awarded: 0, max_marks: 3 }), 3)).toBe(true);
  });

  it("leaves cheap-tier grades alone", () => {
    // small-question zero: not worth the strong model
    expect(shouldEscalate(result({ marks_awarded: 0, max_marks: 2 }), 3)).toBe(false);
    // mid score
    expect(shouldEscalate(result({ marks_awarded: 2, max_marks: 4 }), 3)).toBe(false);
    // full marks (over-credit is not cheaply detectable here)
    expect(shouldEscalate(result({ marks_awarded: 4, max_marks: 4 }), 3)).toBe(false);
  });

  it("honours an explicit needs-human-review tag", () => {
    expect(
      shouldEscalate(result({ marks_awarded: 3, max_marks: 4, tags: ["needs-human-review"] }), 3),
    ).toBe(true);
  });

  it("threshold 0 disables zero-routing", () => {
    expect(shouldEscalate(result({ marks_awarded: 0, max_marks: 10 }), 0)).toBe(false);
  });

  it("resolves the min-marks floor from env", () => {
    expect(resolveZeroEscalationMinMarks({})).toBe(3);
    expect(resolveZeroEscalationMinMarks({ GRADING_ESCALATE_ZERO_MIN_MARKS: "5" })).toBe(5);
    expect(resolveZeroEscalationMinMarks({ GRADING_ESCALATE_ZERO_MIN_MARKS: "0" })).toBe(0);
    // invalid falls back to default
    expect(resolveZeroEscalationMinMarks({ GRADING_ESCALATE_ZERO_MIN_MARKS: "-2" })).toBe(3);
    expect(resolveZeroEscalationMinMarks({ GRADING_ESCALATE_ZERO_MIN_MARKS: "x" })).toBe(3);
  });
});

describe("provider switches", () => {
  it("defaults both primary and escalation providers to vertex", () => {
    expect(resolveGradingProviderKind({})).toBe("vertex");
    expect(resolveGradingEscalationProviderKind({})).toBe("vertex");
  });

  it("flips to bedrock only on the exact value", () => {
    expect(resolveGradingProviderKind({ GRADING_PROVIDER: "bedrock" })).toBe("bedrock");
    expect(resolveGradingProviderKind({ GRADING_PROVIDER: "Bedrock" })).toBe("vertex");
    expect(resolveGradingProviderKind({ GRADING_PROVIDER: "openai" })).toBe("vertex");
    expect(
      resolveGradingEscalationProviderKind({ GRADING_ESCALATION_PROVIDER: "bedrock" }),
    ).toBe("bedrock");
  });

  it("resolves bedrock model ids from env with the Kimi default", () => {
    expect(resolveBedrockGradingModelId({})).toBe("moonshotai.kimi-k2.5");
    expect(resolveBedrockGradingModelId({ BEDROCK_GRADING_MODEL: "us.moonshotai.kimi-k2.5" })).toBe(
      "us.moonshotai.kimi-k2.5",
    );
    // escalation model falls back to the bedrock grading model, then Kimi
    expect(resolveBedrockEscalationModelId({})).toBe("moonshotai.kimi-k2.5");
    expect(resolveBedrockEscalationModelId({ GRADING_ESCALATION_MODEL: "custom.model" })).toBe(
      "custom.model",
    );
  });
});
