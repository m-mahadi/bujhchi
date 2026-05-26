import { describe, expect, it } from "vitest";

import { parseModelResponse, stripJsonFence } from "../src/parse";

const ctx = { question_max_marks: 2 };

function validPayload(overrides: Record<string, unknown> = {}) {
  return {
    outcome_type: "graded",
    marks_awarded: 2,
    max_marks: 2,
    feedback_student: "You earned both marks.",
    feedback_teacher: "The answer matches both mark-scheme points.",
    tags: [],
    subpart_breakdown: [
      {
        label: "1",
        marks_awarded: 2,
        max_marks: 2,
        comment: "Both acceptable points are present.",
      },
    ],
    raw_model_output: {
      transcription: "repeat and average; keep tape taut",
      confidence_notes: "Clear handwriting.",
    },
    confidence_score: 0.93,
    ...overrides,
  };
}

describe("parseModelResponse", () => {
  it("parses a valid GradeResult JSON object", () => {
    const result = parseModelResponse(JSON.stringify(validPayload()), ctx);

    expect(result.outcome_type).toBe("graded");
    expect(result.marks_awarded).toBe(2);
    expect(result.max_marks).toBe(2);
    expect(result.subpart_breakdown).toHaveLength(1);
  });

  it("strips markdown JSON fences before parsing", () => {
    const fenced = `\`\`\`json\n${JSON.stringify(validPayload())}\n\`\`\``;

    expect(stripJsonFence(fenced)).toBe(JSON.stringify(validPayload()));
    expect(parseModelResponse(fenced, ctx).marks_awarded).toBe(2);
  });

  it("extracts JSON from a prose-wrapped response", () => {
    const wrapped = `Here is the grade:\n${JSON.stringify(validPayload())}\nDone.`;

    expect(parseModelResponse(wrapped, ctx).marks_awarded).toBe(2);
  });

  it("rejects malformed JSON", () => {
    expect(() => parseModelResponse("{nope", ctx)).toThrow(
      /malformed GradeResult JSON/,
    );
  });

  it("rejects missing required fields", () => {
    const payload: Record<string, unknown> = validPayload();
    delete payload.feedback_student;

    expect(() => parseModelResponse(JSON.stringify(payload), ctx)).toThrow(
      /feedback_student/,
    );
  });

  it("rejects whitespace-only feedback strings", () => {
    expect(() =>
      parseModelResponse(
        JSON.stringify(validPayload({ feedback_teacher: "   " })),
        ctx,
      ),
    ).toThrow(/feedback_teacher/);
  });

  it("rejects an invalid outcome type", () => {
    expect(() =>
      parseModelResponse(
        JSON.stringify(validPayload({ outcome_type: "pending" })),
        ctx,
      ),
    ).toThrow(/Invalid outcome_type/);
  });

  it("rejects empty tag strings", () => {
    expect(() =>
      parseModelResponse(JSON.stringify(validPayload({ tags: [""] })), ctx),
    ).toThrow(/tags\[0\]/);
  });

  it("accepts a needs-human-review escalation tag with low confidence", () => {
    const result = parseModelResponse(
      JSON.stringify(
        validPayload({
          tags: ["needs-human-review"],
          confidence_score: 0.62,
        }),
      ),
      ctx,
    );

    expect(result.tags).toEqual(["needs-human-review"]);
    expect(result.confidence_score).toBe(0.62);
  });

  it("rejects marks outside the allowed range", () => {
    expect(() =>
      parseModelResponse(
        JSON.stringify(validPayload({ marks_awarded: 3 })),
        ctx,
      ),
    ).toThrow(/marks_awarded/);
  });

  it("rejects non-integer mark fields", () => {
    expect(() =>
      parseModelResponse(
        JSON.stringify(validPayload({ marks_awarded: 1.5 })),
        ctx,
      ),
    ).toThrow(/integer marks_awarded/);
  });

  it("rejects provider max_marks drift from the context", () => {
    expect(() =>
      parseModelResponse(JSON.stringify(validPayload({ max_marks: 3 })), ctx),
    ).toThrow(/Expected max_marks 2/);
  });

  it("rejects negative max_marks", () => {
    expect(() =>
      parseModelResponse(JSON.stringify(validPayload({ max_marks: -1 })), {
        question_max_marks: -1,
      }),
    ).toThrow(/max_marks/);
  });

  it("rejects confidence scores outside 0 to 1", () => {
    expect(() =>
      parseModelResponse(
        JSON.stringify(validPayload({ confidence_score: 1.2 })),
        ctx,
      ),
    ).toThrow(/confidence_score/);
  });

  it("rejects raw_model_output without transcription and confidence notes", () => {
    expect(() =>
      parseModelResponse(
        JSON.stringify(validPayload({ raw_model_output: "unexpected" })),
        ctx,
      ),
    ).toThrow(/raw_model_output/);
  });

  it("validates subpart breakdown entries", () => {
    expect(() =>
      parseModelResponse(
        JSON.stringify(
          validPayload({
            subpart_breakdown: [
              {
                label: "1",
                marks_awarded: 2,
                max_marks: 1,
                comment: "Impossible subpart marks.",
              },
            ],
          }),
        ),
        ctx,
      ),
    ).toThrow(/subpart_breakdown\[0\]\.marks_awarded/);
  });

  it("rejects subpart totals that diverge from top-level marks", () => {
    expect(() =>
      parseModelResponse(
        JSON.stringify(
          validPayload({
            marks_awarded: 2,
            subpart_breakdown: [
              {
                label: "1",
                marks_awarded: 1,
                max_marks: 2,
                comment: "Only one mark in the breakdown.",
              },
            ],
          }),
        ),
        ctx,
      ),
    ).toThrow(/subpart marks total/);
  });

  it("allows non-additive subpart max marks for rubric-style breakdowns", () => {
    const result = parseModelResponse(
      JSON.stringify(
        validPayload({
          marks_awarded: 2,
          max_marks: 10,
          subpart_breakdown: [
            {
              label: "rubric fit",
              marks_awarded: 2,
              max_marks: 2,
              comment: "Rubric strand explanation.",
            },
          ],
        }),
      ),
      { question_max_marks: 10 },
    );

    expect(result.marks_awarded).toBe(2);
    expect(result.max_marks).toBe(10);
  });

  it("infers one-mark subpart max marks when the model omits them", () => {
    const result = parseModelResponse(
      JSON.stringify(
        validPayload({
          subpart_breakdown: [
            {
              label: "M1",
              marks_awarded: 1,
              comment: "Correct method point.",
            },
            {
              label: "A1",
              marks_awarded: 1,
              comment: "Correct final answer.",
            },
          ],
        }),
      ),
      ctx,
    );

    expect(result.subpart_breakdown).toEqual([
      {
        label: "M1",
        marks_awarded: 1,
        max_marks: 1,
        comment: "Correct method point.",
      },
      {
        label: "A1",
        marks_awarded: 1,
        max_marks: 1,
        comment: "Correct final answer.",
      },
    ]);
  });
});
