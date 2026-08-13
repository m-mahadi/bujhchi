import { describe, expect, it } from "vitest";

import { segmentQuestionsFromOcr } from "../src/paper-processing/segment-questions-from-ocr";

describe("segmentQuestionsFromOcr", () => {
  it("bundles reading passages into context_text for each question", () => {
    const markdown = [
      "Section A",
      "Text One — Recycle More Often",
      "Every year, millions of tonnes of plastic are thrown away.",
      "Question 1",
      "In 'Recycle More Often', how does the writer present recycling? (3 marks)",
      "Text Two — The Last Tree",
      "Once there stood a tree at the edge of the village.",
      "Question 2",
      "How does the writer use language in 'The Last Tree'? (6 marks)",
    ].join("\n");

    const result = segmentQuestionsFromOcr({
      pages: [{ page_number: 1, source_pdf_page_number: 1, markdown }],
    });

    expect(result.questions).toHaveLength(2);
    expect(result.questions[0]?.context_text).toContain("Recycle More Often");
    expect(result.questions[0]?.context_text).toContain("millions of tonnes");
    expect(result.questions[0]?.question_text).toContain("how does the writer present recycling");
    expect(result.questions[0]?.max_marks).toBe(3);

    expect(result.questions[1]?.context_text).toContain("The Last Tree");
    expect(result.questions[1]?.context_text).toContain("edge of the village");
    expect(result.questions[1]?.question_text).toContain("use language");
    expect(result.questions[1]?.max_marks).toBe(6);
  });
});
