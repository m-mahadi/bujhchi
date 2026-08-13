import { describe, expect, it } from "vitest";

import { fakeGrade } from "../src";
import {
  createGradingContext,
  runGraderContract,
} from "./contracts/grader-contract";

runGraderContract("fakeGrade", fakeGrade);

describe("fakeGrade Block 12 behavior", () => {
  it("is deterministic for the same input", async () => {
    const ctx = createGradingContext();

    await expect(fakeGrade(ctx)).resolves.toEqual(await fakeGrade(ctx));
  });

  it("awards exactly floor(70%) for graded answers", async () => {
    const result = await fakeGrade(createGradingContext({ question_max_marks: 9 }));

    expect(result.outcome_type).toBe("graded");
    expect(result.marks_awarded).toBe(6);
    expect(result.max_marks).toBe(9);
    expect(result.feedback_teacher).toContain("70%");
    expect(result.tags).toEqual(["fake-grade", "deterministic"]);
  });

  it("identifies itself in raw_model_output without provider metadata", async () => {
    const result = await fakeGrade(createGradingContext());

    expect(result.raw_model_output).toMatchObject({
      adapter: "fakeGrade",
      adapter_version: "fake-grade-v1",
      outcome_type: "graded",
      prompt_version: "contract-test",
      model_id: "contract-model",
      input_image_count: 1,
      confidence_notes: "Deterministic fake result; no provider was called.",
    });
  });

  it("truncates fractional max marks", async () => {
    const result = await fakeGrade(createGradingContext({ question_max_marks: 7.9 }));

    expect(result.max_marks).toBe(7);
    expect(result.marks_awarded).toBe(4);
  });
});
