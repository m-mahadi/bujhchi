import { describe, expect, it } from "vitest";
import { scoreMcq } from "../src/grading/mcq-score";

describe("scoreMcq", () => {
  it("scores correct, incorrect, and blank bubbles deterministically", () => {
    expect(scoreMcq([
      { item_number: 1, correct_choice: "B", points: 1 },
      { item_number: 2, correct_choice: "D", points: 2 },
      { item_number: 3, correct_choice: "A", points: 1 },
    ], [
      { item_number: 1, selected_choice: "B" },
      { item_number: 2, selected_choice: "A" },
    ])).toMatchObject({ awarded_marks: 1, max_marks: 4, items: [{ correct: true, awarded: 1 }, { correct: false, awarded: 0 }, { selected_choice: null, correct: false, awarded: 0 }] });
  });
});
