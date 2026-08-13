import type { GradeResult, GradingContext } from "@bujhchi/types";
import { describe, expect, it } from "vitest";

import { ACTIVE_PROMPT_VERSION } from "../src";
import { gradeWithProvider } from "../src/grade";
import type { GradingProvider, ProviderCallResult } from "../src/provider";

const pngBuffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00]);

function createContext(overrides: Partial<GradingContext> = {}): GradingContext {
  return {
    question_text: "Suggest two ways to improve reliability.",
    question_max_marks: 2,
    mark_scheme_text: "repeat and average; check by another pair",
    answer_images: [pngBuffer],
    prompt_version: ACTIVE_PROMPT_VERSION,
    model_id: "test-model",
    ...overrides,
  };
}

function providerResult(text: string): ProviderCallResult {
  return {
    provider: "mock-provider",
    requested_model: "test-model",
    model: "test-model",
    text,
    usage_metadata: {
      promptTokenCount: 10,
      candidatesTokenCount: 8,
      totalTokenCount: 18,
    },
    latency_ms: 12,
    response: {},
  };
}

function validModelResult(overrides: Partial<GradeResult> = {}): string {
  return JSON.stringify({
    outcome_type: "graded",
    marks_awarded: 2,
    max_marks: 2,
    feedback_student: "You earned both marks.",
    feedback_teacher: "Both reliability suggestions match the mark scheme.",
    tags: [],
    subpart_breakdown: [
      {
        label: "1",
        marks_awarded: 2,
        max_marks: 2,
        comment: "Two valid points.",
      },
    ],
    raw_model_output: {
      transcription: "repeat it and ask another pair to check",
      confidence_notes: "Clear answer.",
    },
    confidence_score: 0.91,
    ...overrides,
  });
}

describe("gradeWithProvider", () => {
  it("calls the provider, parses the result, and attaches provider metadata", async () => {
    const provider: GradingProvider = {
      async generate(ctx, messages) {
        expect(ctx.prompt_version).toBe(ACTIVE_PROMPT_VERSION);
        expect(messages).toHaveLength(2);
        return providerResult(validModelResult());
      },
    };

    const result = await gradeWithProvider(createContext(), provider);
    const raw = result.raw_model_output as Record<string, unknown>;

    expect(result.outcome_type).toBe("graded");
    expect(result.marks_awarded).toBe(2);
    expect(raw.provider).toBe("mock-provider");
    expect(raw.model).toBe("test-model");
    expect(raw.parsed_raw_model_output).toEqual({
      transcription: "repeat it and ask another pair to check",
      confidence_notes: "Clear answer.",
    });
  });

  it("returns system_failure when the provider throws", async () => {
    const provider: GradingProvider = {
      async generate() {
        throw new Error("provider down");
      },
    };

    const result = await gradeWithProvider(createContext(), provider);

    expect(result.outcome_type).toBe("system_failure");
    expect(result.marks_awarded).toBe(0);
    expect(result.max_marks).toBe(2);
    expect(result.feedback_teacher).toContain("provider call failed");
    expect(result.raw_model_output).toMatchObject({
      error_message: "provider down",
    });
  });

  it("returns system_failure when the provider response cannot be parsed", async () => {
    const provider: GradingProvider = {
      async generate() {
        return providerResult("not json");
      },
    };

    const result = await gradeWithProvider(createContext(), provider);

    expect(result.outcome_type).toBe("system_failure");
    expect(result.feedback_teacher).toContain("could not be parsed");
  });

  it("does not throw when prompt building fails", async () => {
    const provider: GradingProvider = {
      async generate() {
        throw new Error("should not be reached");
      },
    };
    const brokenContext = createContext({
      answer_images: [undefined as unknown as Buffer],
    });

    await expect(gradeWithProvider(brokenContext, provider)).resolves.toMatchObject({
      outcome_type: "system_failure",
      marks_awarded: 0,
    });
  });
});
