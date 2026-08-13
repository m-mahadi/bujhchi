import { describe, expect, it } from "vitest";

import { formatMarkSchemeCriterion } from "../src/lib/question-content/question-text";

describe("mark-scheme criterion rendering", () => {
  it("repairs a seeded mojibake separator and typesets a short equation", () => {
    expect(formatMarkSchemeCriterion("M1 \u00c2\u00b7 y(x-2) = 3x + 5.", "M1")).toEqual({
      markCode: "M1",
      text: "$y(x-2) = 3x + 5$",
    });
  });

  it("keeps the mark code separate while typesetting numeric criteria", () => {
    expect(formatMarkSchemeCriterion("A1 \u00c2\u00b7 -0.5.", "A1")).toEqual({
      markCode: "A1",
      text: "$-0.5$",
    });
  });
});
