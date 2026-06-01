import { describe, expect, it } from "vitest";

import {
  ExtractMaterialsError,
  type ExtractedMarkSchemeDraft,
  type ExtractMaterialsDependencies,
  type ExtractedQuestionDraft,
  type LoadedMaterialPdf,
  type MaterialExtractionAiCall,
  extractMaterials,
} from "../src/assignments";

const assignmentId = "11111111-1111-4111-8111-111111111111";

function material(fileKind: "question_paper" | "mark_scheme", pageCount: number): LoadedMaterialPdf {
  return {
    file_kind: fileKind,
    page_count: pageCount,
    pages: Array.from({ length: pageCount }, (_, index) => ({
      page_number: index + 1,
      image: new Uint8Array([index + 1]),
      mime_type: "image/png" as const,
    })),
  };
}

function aiCall(
  operation: "question_extraction" | "mark_scheme_extraction",
  overrides: Partial<MaterialExtractionAiCall> = {},
): MaterialExtractionAiCall {
  return {
    feature: "paper_structure_extraction",
    operation,
    provider: "fake-provider",
    model_id: "fake-model",
    status: "succeeded",
    image_count: operation === "question_extraction" ? 2 : 1,
    estimated_cost_paisa: operation === "question_extraction" ? 7 : 5,
    ...overrides,
  };
}

function baseQuestions(overrides: Partial<ExtractedQuestionDraft> = {}): ExtractedQuestionDraft[] {
  return [
    {
      display_order: 2,
      question_number: "2 a",
      question_text: "Explain the diagram.",
      max_marks: 4,
      raw_page_numbers: [2],
      ...overrides,
    },
    {
      display_order: 1,
      question_number: "1",
      question_text: "Define the term.",
      max_marks: 2,
      raw_page_numbers: [1],
    },
  ];
}

function baseMarkSchemes(
  overrides: Partial<ExtractedMarkSchemeDraft> = {},
): ExtractedMarkSchemeDraft[] {
  return [
    {
      question_number: "1",
      mark_scheme_text: "Award up to 2 marks for a correct definition.",
      ...overrides,
    },
    {
      question_number: "2a",
      mark_scheme_text: "Award up to 4 marks for diagram explanation.",
    },
  ];
}

function makeDeps(
  overrides: Partial<ExtractMaterialsDependencies> = {},
): { deps: ExtractMaterialsDependencies; auditCalls: MaterialExtractionAiCall[] } {
  const auditCalls: MaterialExtractionAiCall[] = [];
  const deps: ExtractMaterialsDependencies = {
    async loadPdfPages(input) {
      return input.file_kind === "question_paper"
        ? material("question_paper", 2)
        : material("mark_scheme", 1);
    },
    async extractQuestionStructure() {
      return {
        questions: baseQuestions(),
        ai_call: aiCall("question_extraction"),
      };
    },
    async extractMarkSchemeText() {
      return {
        mark_schemes: baseMarkSchemes(),
        ai_call: aiCall("mark_scheme_extraction"),
      };
    },
    async recordAiProviderCall(call) {
      auditCalls.push({ ...call });
    },
    perExtractionCostWarningThresholdPaisa: 100,
    ...overrides,
  };

  return { deps, auditCalls };
}

function input() {
  return {
    assignment_id: assignmentId,
    question_paper_storage_path: "teachers/t/assignments/a/question-paper/q.pdf",
    mark_scheme_storage_path: "teachers/t/assignments/a/mark-scheme/m.pdf",
  };
}

async function expectExtractMaterialsError(
  promise: Promise<unknown>,
  code: ExtractMaterialsError["code"],
): Promise<ExtractMaterialsError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ExtractMaterialsError);
    const extractionError = error as ExtractMaterialsError;
    expect(extractionError.code).toBe(code);
    return extractionError;
  }

  throw new Error(`Expected ${code} to be thrown.`);
}

describe("extractMaterials", () => {
  it("returns aligned questions and records both provider calls", async () => {
    const { deps, auditCalls } = makeDeps();

    const result = await extractMaterials(input(), deps);

    expect(result).toEqual({
      assignment_id: assignmentId,
      questions: [
        {
          display_order: 1,
          question_number: "1",
          question_text: "Define the term.",
          max_marks: 2,
          raw_page_numbers: [1],
          mark_scheme_text: "Award up to 2 marks for a correct definition.",
        },
        {
          display_order: 2,
          question_number: "2 a",
          question_text: "Explain the diagram.",
          max_marks: 4,
          raw_page_numbers: [2],
          mark_scheme_text: "Award up to 4 marks for diagram explanation.",
        },
      ],
      needs_review: false,
      pages_processed: 3,
      estimated_cost_paisa: 12,
    });
    expect(auditCalls.map((call) => call.operation)).toEqual([
      "question_extraction",
      "mark_scheme_extraction",
    ]);
  });

  it("rejects over-limit PDFs before extractor or audit calls", async () => {
    let questionExtractorCalls = 0;
    const { deps, auditCalls } = makeDeps({
      async loadPdfPages(loadInput) {
        return loadInput.file_kind === "question_paper"
          ? material("question_paper", 31)
          : material("mark_scheme", 1);
      },
      async extractQuestionStructure() {
        questionExtractorCalls += 1;
        return {
          questions: baseQuestions(),
          ai_call: aiCall("question_extraction"),
        };
      },
    });

    await expectExtractMaterialsError(
      extractMaterials(input(), deps),
      "PDF_PAGE_LIMIT_EXCEEDED",
    );
    expect(questionExtractorCalls).toBe(0);
    expect(auditCalls).toEqual([]);
  });

  it("fails closed on malformed question output and does not call mark-scheme extraction", async () => {
    let markSchemeExtractorCalls = 0;
    const { deps, auditCalls } = makeDeps({
      async extractQuestionStructure() {
        return {
          questions: [],
          ai_call: aiCall("question_extraction"),
        };
      },
      async extractMarkSchemeText() {
        markSchemeExtractorCalls += 1;
        return {
          mark_schemes: baseMarkSchemes(),
          ai_call: aiCall("mark_scheme_extraction"),
        };
      },
    });

    await expectExtractMaterialsError(
      extractMaterials(input(), deps),
      "QUESTION_EXTRACTION_INVALID_OUTPUT",
    );
    expect(auditCalls).toMatchObject([
      { operation: "question_extraction", status: "invalid_output" },
    ]);
    expect(markSchemeExtractorCalls).toBe(0);
  });

  it("audits malformed ai_call metadata before failing closed", async () => {
    const { deps, auditCalls } = makeDeps({
      async extractQuestionStructure() {
        return {
          questions: baseQuestions(),
          ai_call: {
            feature: "paper_structure_extraction",
            operation: "question_extraction",
            status: "succeeded",
            image_count: -1,
            estimated_cost_paisa: -1,
          } as unknown as MaterialExtractionAiCall,
        };
      },
    });

    await expectExtractMaterialsError(
      extractMaterials(input(), deps),
      "QUESTION_EXTRACTION_INVALID_OUTPUT",
    );
    expect(auditCalls).toEqual([
      {
        feature: "paper_structure_extraction",
        operation: "question_extraction",
        provider: "unknown",
        model_id: "unknown",
        status: "invalid_output",
        image_count: 0,
        estimated_cost_paisa: 0,
      },
    ]);
  });

  it("fails closed when mark schemes do not align to every question", async () => {
    const { deps, auditCalls } = makeDeps({
      async extractMarkSchemeText() {
        return {
          mark_schemes: [{ question_number: "1", mark_scheme_text: "Only one question." }],
          ai_call: aiCall("mark_scheme_extraction"),
        };
      },
    });

    await expectExtractMaterialsError(
      extractMaterials(input(), deps),
      "MARK_SCHEME_ALIGNMENT_FAILED",
    );
    expect(auditCalls.map((call) => [call.operation, call.status])).toEqual([
      ["question_extraction", "succeeded"],
      ["mark_scheme_extraction", "invalid_output"],
    ]);
  });

  it("fails closed on structurally malformed mark-scheme output", async () => {
    const { deps, auditCalls } = makeDeps({
      async extractMarkSchemeText() {
        return {
          mark_schemes: [{ question_number: "1" }] as unknown as ExtractedMarkSchemeDraft[],
          ai_call: aiCall("mark_scheme_extraction"),
        };
      },
    });

    await expectExtractMaterialsError(
      extractMaterials(input(), deps),
      "MARK_SCHEME_EXTRACTION_INVALID_OUTPUT",
    );
    expect(auditCalls.map((call) => [call.operation, call.status])).toEqual([
      ["question_extraction", "succeeded"],
      ["mark_scheme_extraction", "invalid_output"],
    ]);
  });

  it("propagates review flags while keeping cost and audit observable", async () => {
    const { deps, auditCalls } = makeDeps({
      perExtractionCostWarningThresholdPaisa: 6,
      async extractQuestionStructure() {
        return {
          questions: baseQuestions({ needs_review: true }),
          ai_call: aiCall("question_extraction", { estimated_cost_paisa: 7 }),
        };
      },
    });

    const result = await extractMaterials(input(), deps);

    expect(result.needs_review).toBe(true);
    expect(result.estimated_cost_paisa).toBe(12);
    expect(auditCalls).toHaveLength(2);
  });

  it("wraps dependency failures without leaking sensitive data", async () => {
    const { deps } = makeDeps({
      async extractQuestionStructure() {
        throw new Error(
          "provider raw text for teachers/secret/assignments/hidden/question-paper/file.pdf",
        );
      },
    });

    const error = await expectExtractMaterialsError(
      extractMaterials(input(), deps),
      "QUESTION_EXTRACTION_FAILED",
    );

    expect(error.message).not.toContain("teachers/secret");
    expect(error.message).not.toContain("provider raw text");
    expect(error.caller_fault).toBe(false);
    expect(error.retryable).toBe(true);
  });

  it("classifies material loader failures and skips extractor calls", async () => {
    let questionExtractorCalls = 0;
    const { deps } = makeDeps({
      async loadPdfPages() {
        const error = new Error("missing object") as Error & { code: string };
        error.code = "MATERIAL_NOT_READY";
        throw error;
      },
      async extractQuestionStructure() {
        questionExtractorCalls += 1;
        return {
          questions: baseQuestions(),
          ai_call: aiCall("question_extraction"),
        };
      },
    });

    const missingError = await expectExtractMaterialsError(
      extractMaterials(input(), deps),
      "MATERIAL_NOT_READY",
    );
    expect(missingError.caller_fault).toBe(true);
    expect(missingError.retryable).toBe(true);
    expect(questionExtractorCalls).toBe(0);
  });

  it("fails closed when provider-call audit cannot be recorded", async () => {
    const { deps } = makeDeps({
      async recordAiProviderCall() {
        throw new Error("database unavailable");
      },
    });

    const error = await expectExtractMaterialsError(
      extractMaterials(input(), deps),
      "AI_PROVIDER_CALL_RECORD_FAILED",
    );

    expect(error.retryable).toBe(true);
  });
});
