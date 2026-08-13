import { describe, expect, it } from "vitest";

import {
  generateClassDiagnosis,
  type ClassDiagnosisInput,
} from "../src/grading/class-diagnosis";

const GENERATED_AT = "2026-06-02T12:00:00.000Z";

function input(overrides: Partial<ClassDiagnosisInput> = {}): ClassDiagnosisInput {
  return {
    delivery_id: "delivery-1",
    generated_at: GENERATED_AT,
    students: [],
    answers: [],
    ...overrides,
  };
}

describe("generateClassDiagnosis", () => {
  it("surfaces a repeated tag as the top weak point and reflects it in the summary", () => {
    const result = generateClassDiagnosis(
      input({
        students: [
          { student_id: "s1", student_name: "Ayesha", submission_status: "results_ready" },
          { student_id: "s2", student_name: "Rafiq", submission_status: "results_ready" },
          { student_id: "s3", student_name: "Maya", submission_status: "results_ready" },
        ],
        answers: [
          { student_id: "s1", status: "graded", awarded_marks: 3, max_marks: 6, tags: ["missing_units"] },
          { student_id: "s2", status: "graded", awarded_marks: 2, max_marks: 6, tags: ["missing_units"] },
          { student_id: "s3", status: "graded", awarded_marks: 5, max_marks: 6, tags: ["sig_figs"] },
        ],
      }),
    );

    expect(result.delivery_id).toBe("delivery-1");
    expect(result.generated_at).toBe(GENERATED_AT);
    expect(result.eligible_student_count).toBe(3);
    expect(result.excluded_student_count).toBe(0);
    expect(result.top_weak_points.length).toBeGreaterThan(0);

    const top = result.top_weak_points[0]!;
    expect(top.tag).toBe("missing_units");
    expect(top.affected_students).toBe(2);
    // (3 lost + 4 lost) / 2 = 3.5
    expect(top.average_marks_lost).toBe(3.5);

    expect(result.summary_sentence).toContain("missing_units");
    expect(result.summary_sentence).toContain("3 of 3 students were graded");
  });

  it("counts blank/unreadable-only submitters as excluded, not eligible", () => {
    const result = generateClassDiagnosis(
      input({
        students: [
          { student_id: "s1", student_name: "Graded One", submission_status: "results_ready" },
          { student_id: "s2", student_name: "All Blank", submission_status: "results_ready" },
        ],
        answers: [
          { student_id: "s1", status: "graded", awarded_marks: 4, max_marks: 6, tags: ["x"] },
          { student_id: "s2", status: "blank", awarded_marks: 0, max_marks: 6, tags: [] },
          { student_id: "s2", status: "input_unreadable", awarded_marks: 0, max_marks: 6, tags: [] },
        ],
      }),
    );

    expect(result.eligible_student_count).toBe(1);
    expect(result.excluded_student_count).toBe(1);
    expect(result.students_to_check_in).toContainEqual({
      student_id: "s2",
      student_name: "All Blank",
      reason: "Answers were blank or unreadable",
    });
  });

  it("flags missed and low-scoring students for check-in and highlights top performers", () => {
    const result = generateClassDiagnosis(
      input({
        students: [
          { student_id: "s1", student_name: "Top", submission_status: "results_ready" },
          { student_id: "s2", student_name: "Low", submission_status: "results_ready" },
          { student_id: "s3", student_name: "Missing", submission_status: "missed_not_submitted" },
        ],
        answers: [
          { student_id: "s1", status: "graded", awarded_marks: 10, max_marks: 10, tags: [] },
          { student_id: "s2", status: "graded", awarded_marks: 2, max_marks: 10, tags: ["units"] },
        ],
      }),
    );

    // Missed students are not counted as eligible or excluded.
    expect(result.eligible_student_count).toBe(2);
    expect(result.excluded_student_count).toBe(0);

    // Missed sorts ahead of a low score.
    expect(result.students_to_check_in[0]).toEqual({
      student_id: "s3",
      student_name: "Missing",
      reason: "Did not submit",
    });
    expect(result.students_to_check_in).toContainEqual({
      student_id: "s2",
      student_name: "Low",
      reason: "Scored 20%",
    });

    expect(result.notable_performance).toEqual([
      { student_id: "s1", student_name: "Top", note: "Scored 100%" },
    ]);
  });

  it("handles a run with no gradeable submissions", () => {
    const result = generateClassDiagnosis(
      input({
        students: [
          { student_id: "s1", student_name: "Missing", submission_status: "missed_not_submitted" },
        ],
        answers: [],
      }),
    );

    expect(result.eligible_student_count).toBe(0);
    expect(result.top_weak_points).toEqual([]);
    expect(result.notable_performance).toEqual([]);
    expect(result.summary_sentence).toContain("No gradeable submissions yet");
  });
});
