import { describe, expect, it } from "vitest";

import { answerSignature, suggestRubricItemIds } from "../src/ai-assist-worker/suggest.js";

describe("AI-assist rubric suggestions and exact-answer grouping", () => {
  it("maps a proposed mark to the closest existing rubric subset", () => {
    const items = [
      { id: "full", points: 0 },
      { id: "partial", points: -3 },
      { id: "zero", points: -5 },
    ];
    expect(suggestRubricItemIds("negative", 5, 2, items)).toEqual(["partial"]);
    expect(suggestRubricItemIds("negative", 5, 0, items)).toEqual(["zero"]);
  });

  it("groups byte-identical answers and separates different answers", () => {
    expect(answerSignature([Buffer.from("same")])).toBe(answerSignature([Buffer.from("same")]));
    expect(answerSignature([Buffer.from("same")])).not.toBe(answerSignature([Buffer.from("different")]));
  });
});
