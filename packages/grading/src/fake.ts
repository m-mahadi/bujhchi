import type { GradeResult, Grader, GradingContext } from "@bujhchi/types";

const ADAPTER_VERSION = "fake-grade-v1";

export const fakeGrade: Grader = async (ctx) => {
  const maxMarks = normalizedMaxMarks(ctx.question_max_marks);

  if (maxMarks <= 0) {
    return systemFailure(ctx);
  }

  if (ctx.answer_images.length === 0) {
    return blank(ctx, maxMarks);
  }

  return graded(ctx, maxMarks);
};

function graded(ctx: GradingContext, maxMarks: number): GradeResult {
  const marksAwarded = Math.floor(maxMarks * 0.7);

  return {
    outcome_type: "graded",
    marks_awarded: marksAwarded,
    max_marks: maxMarks,
    feedback_student:
      "Fake grade: this deterministic result keeps the grading pipeline testable.",
    feedback_teacher:
      "Fake grade awarded 70% of the available marks without reading the submitted image.",
    tags: ["fake-grade", "deterministic"],
    subpart_breakdown: [
      {
        label: "fake-grade",
        marks_awarded: marksAwarded,
        max_marks: maxMarks,
        comment: "Deterministic fake grading result for Block 12 fixtures.",
      },
    ],
    raw_model_output: rawOutput(ctx, "graded"),
    confidence_score: 0.8,
  };
}

function blank(ctx: GradingContext, maxMarks: number): GradeResult {
  return {
    outcome_type: "blank",
    marks_awarded: 0,
    max_marks: maxMarks,
    feedback_student: "Fake grade: no answer image was provided for this question.",
    feedback_teacher: "Fake grade treated the missing answer images as blank.",
    tags: ["fake-grade", "blank"],
    subpart_breakdown: [
      {
        label: "blank",
        marks_awarded: 0,
        max_marks: maxMarks,
        comment: "No answer images were supplied.",
      },
    ],
    raw_model_output: rawOutput(ctx, "blank"),
    confidence_score: 1,
  };
}

function systemFailure(ctx: GradingContext): GradeResult {
  return {
    outcome_type: "system_failure",
    marks_awarded: 0,
    max_marks: 0,
    feedback_student:
      "Fake grade: this question could not be graded because its max marks are invalid.",
    feedback_teacher:
      "Fake grade requires a positive finite question_max_marks value.",
    tags: ["fake-grade", "system-failure"],
    subpart_breakdown: [
      {
        label: "system",
        marks_awarded: 0,
        max_marks: 0,
        comment: "Invalid max marks prevented fake grading.",
      },
    ],
    raw_model_output: rawOutput(ctx, "system_failure"),
    confidence_score: 0,
  };
}

function normalizedMaxMarks(maxMarks: number): number {
  if (!Number.isFinite(maxMarks)) {
    return 0;
  }

  return Math.max(0, Math.trunc(maxMarks));
}

function rawOutput(
  ctx: GradingContext,
  outcomeType: GradeResult["outcome_type"],
): Record<string, unknown> {
  return {
    adapter: "fakeGrade",
    adapter_version: ADAPTER_VERSION,
    outcome_type: outcomeType,
    prompt_version: ctx.prompt_version,
    model_id: ctx.model_id,
    input_image_count: ctx.answer_images.length,
    transcription: "",
    confidence_notes: "Deterministic fake result; no provider was called.",
  };
}
