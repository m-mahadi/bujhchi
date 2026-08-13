import { describe, expect, it } from "vitest";

import {
  effectiveTolerance,
  scoreCase,
  scoreReport,
  type GoldCase,
} from "../evals/score";

function gold(overrides: Partial<GoldCase> = {}): GoldCase {
  return {
    case_id: "c1",
    max_marks: 10,
    expected_marks: 8,
    expected_outcome: "graded",
    tolerance: null,
    required_tags: [],
    ...overrides,
  };
}

function result(overrides: {
  outcome_type?: string;
  marks_awarded?: number;
  tags?: string[];
}) {
  return {
    outcome_type: (overrides.outcome_type ?? "graded") as
      | "graded"
      | "blank"
      | "input_unreadable"
      | "system_failure",
    marks_awarded: overrides.marks_awarded ?? 8,
    tags: overrides.tags ?? [],
  };
}

describe("effectiveTolerance", () => {
  it("uses default formula when tolerance is null", () => {
    expect(effectiveTolerance(gold({ max_marks: 10, tolerance: null }))).toBe(1);
    expect(effectiveTolerance(gold({ max_marks: 20, tolerance: null }))).toBe(2);
    expect(effectiveTolerance(gold({ max_marks: 2, tolerance: null }))).toBe(1);
  });

  it("honors an explicit integer tolerance including 0", () => {
    expect(effectiveTolerance(gold({ tolerance: 0 }))).toBe(0);
    expect(effectiveTolerance(gold({ tolerance: 3 }))).toBe(3);
  });
});

describe("scoreCase", () => {
  it("passes within default tolerance", () => {
    expect(scoreCase(result({ marks_awarded: 9 }), gold()).passed).toBe(true);
  });

  it("fails off-by-(tolerance+1)", () => {
    expect(scoreCase(result({ marks_awarded: 10 }), gold()).passed).toBe(false);
  });

  it("fails on outcome mismatch", () => {
    expect(
      scoreCase(result({ outcome_type: "blank", marks_awarded: 8 }), gold())
        .passed,
    ).toBe(false);
  });

  it("fails when a required tag is missing", () => {
    expect(
      scoreCase(
        result({ marks_awarded: 8, tags: ["other"] }),
        gold({ required_tags: ["needs-human-review"] }),
      ).passed,
    ).toBe(false);
  });

  it("passes when all required tags are present", () => {
    expect(
      scoreCase(
        result({ marks_awarded: 8, tags: ["needs-human-review", "x"] }),
        gold({ required_tags: ["needs-human-review"] }),
      ).passed,
    ).toBe(true);
  });

  it("explicit tolerance 0 requires an exact match", () => {
    expect(
      scoreCase(result({ marks_awarded: 8 }), gold({ tolerance: 0 })).passed,
    ).toBe(true);
    expect(
      scoreCase(result({ marks_awarded: 9 }), gold({ tolerance: 0 })).passed,
    ).toBe(false);
  });
});

describe("scoreReport", () => {
  it("computes pass_rate over matched cases", () => {
    const goldFile = {
      cases: [gold({ case_id: "a" }), gold({ case_id: "b" })],
    };
    const report = [
      { case_id: "a", marks_awarded: 8, max_marks: 10, outcome_type: "graded", tags: [] },
      { case_id: "b", marks_awarded: 0, max_marks: 10, outcome_type: "graded", tags: [] },
    ];
    const scored = scoreReport(report, goldFile);
    expect(scored.total).toBe(2);
    expect(scored.passed).toBe(1);
    expect(scored.pass_rate).toBe(0.5);
  });

  it("defines 0/0 = 0", () => {
    expect(scoreReport([], { cases: [] }).pass_rate).toBe(0);
  });
});
