import { describe, expect, it } from "vitest";
import { preparePaperSession } from "./prepare-paper-session.js";
import type { OcrDocument } from "./types.js";

describe("preparePaperSession", () => {
  it("segments and matches question paper and mark scheme OCR", () => {
    const qp = fakeOcr("q".repeat(64), "Question 1. Work out x.\nQuestion 2. Explain your answer.");
    const ms = fakeOcr("m".repeat(64), "Mark scheme 1. Award M1 A1.\nMark scheme 2. Award point marks.");

    const session = preparePaperSession({
      id: "session-1",
      subjectProfile: "maths_b_4mb1_paper1",
      questionPaperOcr: qp,
      markSchemeOcr: ms,
      createdAt: "2026-05-21T00:00:00.000Z"
    });

    expect(session.questions[0]?.id).toBe("q-1");
    expect(session.matches[0]?.markSchemeItemId).toBe("ms-1");
    expect(session.questions[0]?.markingMode).toBe("math_method_marks");
  });
});

function fakeOcr(fileHash: string, markdown: string): OcrDocument {
  return {
    fileHash,
    fileName: "fake.pdf",
    model: "mistral-ocr-latest",
    provider: "fake",
    pages: [{ pageNumber: 1, markdown, confidence: 0.8 }],
    cost: { provider: "fake", model: "mistral-ocr-latest", inputUnits: 1, outputUnits: markdown.length, estimatedUsd: 0 },
    latencyMs: 1,
    cacheHit: false
  };
}
