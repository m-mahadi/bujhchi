import { describe, expect, it } from "vitest";

import { normalizeQuestionPages } from "../src/lib/self-practice/pages";

describe("normalizeQuestionPages", () => {
  it("preserves ordered multi-page question references without duplicates", () => {
    expect(normalizeQuestionPages([4, 5, 5, 6])).toEqual([4, 5, 6]);
  });

  it("clamps extracted references to the loaded document and falls back to page one", () => {
    expect(normalizeQuestionPages([0, 8], 6)).toEqual([1, 6]);
    expect(normalizeQuestionPages([], 6)).toEqual([1]);
  });
});
