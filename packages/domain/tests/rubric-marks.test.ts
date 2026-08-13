import { describe, expect, it } from "vitest";

import { recomputeRubricMarks } from "../src/grading/rubric-marks";

describe("recomputeRubricMarks", () => {
  it("supports positive and negative rubrics with the configured bounds", () => {
    expect(recomputeRubricMarks({ applied_item_points: [2, 3], scoring_method: "positive", max_marks: 4, score_ceiling: true, score_floor: true, point_adjustment: 1 })).toBe(4);
    expect(recomputeRubricMarks({ applied_item_points: [-2, -4], scoring_method: "negative", max_marks: 5, score_ceiling: true, score_floor: true, point_adjustment: 0 })).toBe(0);
    expect(recomputeRubricMarks({ applied_item_points: [-2], scoring_method: "negative", max_marks: 5, score_ceiling: false, score_floor: false, point_adjustment: 4 })).toBe(7);
  });
});
