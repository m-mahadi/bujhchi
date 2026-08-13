import { describe, expect, it } from "vitest";

import { extractQuestionsFromPaper, PaperExtractionError } from "../src/extract";
import type { GradingProvider, ProviderCallResult } from "../src/provider";
import type { ProviderMessage } from "../src/types";

const qp = new Uint8Array([0x25, 0x50, 0x44, 0x46]); // "%PDF"
const ms = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);

function fakeProvider(
  text: string,
  capture?: (messages: ProviderMessage[]) => void,
): GradingProvider {
  return {
    async generate(_ctx, messages): Promise<ProviderCallResult> {
      capture?.(messages);
      return {
        provider: "mock",
        requested_model: "gemini-2.5-flash-lite",
        model: "gemini-2.5-flash-lite",
        text,
        usage_metadata: null,
        latency_ms: 5,
        response: {},
      };
    },
  };
}

describe("extractQuestionsFromPaper", () => {
  it("parses a questions-object response and normalizes fields", async () => {
    const provider = fakeProvider(
      JSON.stringify({
        questions: [
          {
            question_number: "1",
            question_text: "State Newton's second law.",
            max_marks: 3,
            page_numbers: [2, 2, 3],
            mark_scheme_text: "F = ma (1); definition (2).",
          },
          {
            question_number: "2",
            question_text: "Define momentum.",
            max_marks: 0,
            page_numbers: ["4"],
            mark_scheme_text: "mass x velocity.",
          },
        ],
      }),
    );

    const result = await extractQuestionsFromPaper({
      questionPaperPdf: qp,
      markSchemePdf: ms,
      provider,
    });

    expect(result.questions).toHaveLength(2);
    expect(result.questions[0]).toMatchObject({
      display_order: 1,
      question_number: "1",
      question_text: "State Newton's second law.",
      max_marks: 3,
      mark_scheme_text: "F = ma (1); definition (2).",
      context_page_numbers: [2, 3],
      context_regions: [],
    });
    // max_marks <= 0 falls back to 1; string page numbers coerce.
    expect(result.questions[1]?.max_marks).toBe(1);
    expect(result.questions[1]?.context_page_numbers).toEqual([4]);
  });

  it("accepts a bare array response", async () => {
    const provider = fakeProvider(
      JSON.stringify([{ question_number: "1", question_text: "Q", max_marks: 2 }]),
    );
    const result = await extractQuestionsFromPaper({
      questionPaperPdf: qp,
      markSchemePdf: ms,
      provider,
    });
    expect(result.questions).toHaveLength(1);
    expect(result.questions[0]?.mark_scheme_text).toBe("");
  });

  it("sends both PDFs to the model as application/pdf parts", async () => {
    let captured: ProviderMessage[] = [];
    const provider = fakeProvider(
      JSON.stringify({ questions: [{ question_number: "1", question_text: "Q", max_marks: 1 }] }),
      (messages) => {
        captured = messages;
      },
    );
    await extractQuestionsFromPaper({ questionPaperPdf: qp, markSchemePdf: ms, provider });

    const pdfParts = captured
      .flatMap((message) => message.parts)
      .filter((part) => "inlineData" in part && part.inlineData.mimeType === "application/pdf");
    expect(pdfParts).toHaveLength(2);
  });

  it("throws on non-JSON output", async () => {
    const provider = fakeProvider("sorry, I cannot do that");
    await expect(
      extractQuestionsFromPaper({ questionPaperPdf: qp, markSchemePdf: ms, provider }),
    ).rejects.toBeInstanceOf(PaperExtractionError);
  });

  it("merges sub-part entries the model wrongly split into one top-level question", async () => {
    const provider = fakeProvider(
      JSON.stringify({
        questions: [
          {
            question_number: "1",
            question_text: "Whole question one.",
            max_marks: 4,
            page_numbers: [2],
            mark_scheme_text: "MS one.",
            mark_scheme_found: true,
          },
          {
            question_number: "2(a)",
            question_text: "Find x.",
            max_marks: 3,
            page_numbers: [3],
            mark_scheme_text: "x = 2 (3).",
            mark_scheme_found: true,
          },
          {
            question_number: "2 (b)(i)",
            question_text: "Hence find y.",
            max_marks: 2,
            page_numbers: [4],
            mark_scheme_text: "y = 5 (2).",
            mark_scheme_found: false,
          },
        ],
      }),
    );

    const result = await extractQuestionsFromPaper({
      questionPaperPdf: qp,
      markSchemePdf: ms,
      provider,
    });

    expect(result.questions).toHaveLength(2);
    expect(result.questions[1]).toMatchObject({
      display_order: 2,
      question_number: "2",
      max_marks: 5,
      mark_scheme_found: true,
      context_page_numbers: [3, 4],
    });
    expect(result.questions[1]?.question_text).toBe("(a) Find x.\n\n(b)(i) Hence find y.");
    expect(result.questions[1]?.mark_scheme_text).toBe("(a) x = 2 (3).\n\n(b)(i) y = 5 (2).");
  });

  it("leaves distinct top-level questions untouched", async () => {
    const provider = fakeProvider(
      JSON.stringify({
        questions: [
          { question_number: "1", question_text: "A", max_marks: 2 },
          { question_number: "2", question_text: "B", max_marks: 3 },
        ],
      }),
    );
    const result = await extractQuestionsFromPaper({
      questionPaperPdf: qp,
      markSchemePdf: ms,
      provider,
    });
    expect(result.questions.map((q) => q.question_number)).toEqual(["1", "2"]);
    expect(result.questions.map((q) => q.max_marks)).toEqual([2, 3]);
  });

  it("throws EXTRACTION_EMPTY when no usable questions", async () => {
    const provider = fakeProvider(JSON.stringify({ questions: [{ question_text: "" }] }));
    await expect(
      extractQuestionsFromPaper({ questionPaperPdf: qp, markSchemePdf: ms, provider }),
    ).rejects.toMatchObject({ code: "EXTRACTION_EMPTY" });
  });
});
