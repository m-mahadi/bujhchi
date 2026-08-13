import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";

import { mergeQuestionBankPdfs } from "../src/lib/teacher/question-bank-export";

async function onePage(width: number): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([width, 200]);
  page.drawRectangle({ x: 0, y: 0, width: 1, height: 1, opacity: 0 });
  return pdf.save();
}

describe("question bank PDF export", () => {
  it("prepends a cover and creates one A4 body page per source", async () => {
    const bytes = await mergeQuestionBankPdfs("question", [await onePage(301), await onePage(402)], {
      title: "Test paper",
      subject: "Physics",
      questionCount: 2,
      totalMarks: 12,
      estimatedMinutes: 14,
    });
    const merged = await PDFDocument.load(bytes);
    expect(merged.getPageCount()).toBe(3);
    expect(merged.getPage(1).getWidth()).toBeCloseTo(595.28);
    expect(merged.getPage(2).getWidth()).toBeCloseTo(595.28);
  });
});
