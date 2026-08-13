import type { GradeResult, Grader, GradingContext } from "@bujhchi/types";
import { describe, expect, it } from "vitest";

const pngBuffer = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=",
  "base64",
);

export function createGradingContext(
  overrides: Partial<GradingContext> = {},
): GradingContext {
  return {
    question_text: "State two ways to improve reliability.",
    question_max_marks: 10,
    mark_scheme_text: "repeat readings; calculate a mean; use a better instrument",
    answer_images: [Buffer.from(pngBuffer)],
    prompt_version: "contract-test",
    model_id: "contract-model",
    ...overrides,
  };
}

export function runGraderContract(name: string, grader: Grader): void {
  describe(`${name} Grader contract`, () => {
    it("returns a structurally valid GradeResult for a normal answer", async () => {
      const result = await grader(createGradingContext());

      expectValidGradeResult(result);
      expect(result.max_marks).toBe(10);
      expect(result.marks_awarded).toBeGreaterThanOrEqual(0);
      expect(result.marks_awarded).toBeLessThanOrEqual(result.max_marks);
    });

    it("does not mutate the grading context or image buffers", async () => {
      const image = Buffer.from(pngBuffer);
      const ctx = createGradingContext({ answer_images: [image] });
      const snapshot = {
        question_text: ctx.question_text,
        question_max_marks: ctx.question_max_marks,
        mark_scheme_text: ctx.mark_scheme_text,
        answer_images_hex: ctx.answer_images.map((buffer) => buffer.toString("hex")),
        prompt_version: ctx.prompt_version,
        model_id: ctx.model_id,
      };

      await grader(ctx);

      expect({
        question_text: ctx.question_text,
        question_max_marks: ctx.question_max_marks,
        mark_scheme_text: ctx.mark_scheme_text,
        answer_images_hex: ctx.answer_images.map((buffer) => buffer.toString("hex")),
        prompt_version: ctx.prompt_version,
        model_id: ctx.model_id,
      }).toEqual(snapshot);
    });

    it("returns blank for a valid question with no answer images", async () => {
      const result = await grader(createGradingContext({ answer_images: [] }));

      expectValidGradeResult(result);
      expect(result.outcome_type).toBe("blank");
      expect(result.marks_awarded).toBe(0);
      expect(result.max_marks).toBe(10);
    });

    it("returns system_failure for invalid max marks without throwing", async () => {
      for (const questionMaxMarks of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
        const result = await grader(createGradingContext({ question_max_marks: questionMaxMarks }));

        expectValidGradeResult(result);
        expect(result.outcome_type).toBe("system_failure");
        expect(result.marks_awarded).toBe(0);
        expect(result.max_marks).toBe(0);
      }
    });

    it("handles fractional max marks without throwing", async () => {
      const result = await grader(createGradingContext({ question_max_marks: 7.9 }));

      expectValidGradeResult(result);
      expect(Number.isInteger(result.max_marks)).toBe(true);
    });
  });
}

export function expectValidGradeResult(result: GradeResult): void {
  expect(["graded", "blank", "input_unreadable", "system_failure"]).toContain(
    result.outcome_type,
  );
  expect(Number.isInteger(result.marks_awarded)).toBe(true);
  expect(Number.isInteger(result.max_marks)).toBe(true);
  expect(result.marks_awarded).toBeGreaterThanOrEqual(0);
  expect(result.max_marks).toBeGreaterThanOrEqual(0);
  expect(result.marks_awarded).toBeLessThanOrEqual(result.max_marks);
  expect(result.feedback_student.trim()).not.toBe("");
  expect(result.feedback_teacher.trim()).not.toBe("");
  expect(result.tags.every((tag) => tag.trim().length > 0)).toBe(true);
  expect(result.subpart_breakdown.length).toBeGreaterThan(0);
  expect(result.confidence_score).toBeGreaterThanOrEqual(0);
  expect(result.confidence_score).toBeLessThanOrEqual(1);

  const subpartMarks = result.subpart_breakdown.reduce(
    (sum, subpart) => sum + subpart.marks_awarded,
    0,
  );
  expect(subpartMarks).toBe(result.marks_awarded);

  for (const subpart of result.subpart_breakdown) {
    expect(subpart.label.trim()).not.toBe("");
    expect(subpart.comment.trim()).not.toBe("");
    expect(Number.isInteger(subpart.marks_awarded)).toBe(true);
    expect(Number.isInteger(subpart.max_marks)).toBe(true);
    expect(subpart.marks_awarded).toBeGreaterThanOrEqual(0);
    expect(subpart.max_marks).toBeGreaterThanOrEqual(0);
    expect(subpart.marks_awarded).toBeLessThanOrEqual(subpart.max_marks);
  }

  expect(typeof result.raw_model_output).toBe("object");
  expect(result.raw_model_output).not.toBeNull();
}
