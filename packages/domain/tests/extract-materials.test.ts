import { describe, expect, it } from "vitest";

import {
  ExtractMaterialsError,
  type CutQuestionContextPdfsInput,
  type ExtractedMarkSchemeDraft,
  type ExtractMaterialsDependencies,
  type ExtractedQuestionDraft,
  type LoadedMaterialOcrDocument,
  type MaterialExtractionAiCall,
  type QuestionContextDocument,
  type QuestionContextRegion,
  extractMaterials,
} from "../src/assignments";

const assignmentId = "11111111-1111-4111-8111-111111111111";

function ocrCall(overrides: Partial<MaterialExtractionAiCall> = {}): MaterialExtractionAiCall {
  return {
    feature: "paper_structure_extraction",
    operation: "ocr",
    provider: "mistral",
    model_id: "mistral-ocr-latest",
    status: "succeeded",
    page_count: 2,
    estimated_cost_paisa: 1,
    ...overrides,
  };
}

function material(
  fileKind: "question_paper" | "mark_scheme",
  pageCount: number,
): LoadedMaterialOcrDocument {
  return {
    file_kind: fileKind,
    page_count: pageCount,
    pages: Array.from({ length: pageCount }, (_, index) => ({
      page_number: index + 1,
      markdown: `# Page ${index + 1}\nQuestion ${index + 1} prompt (2 marks)`,
      source_pdf_page_number: index + 1,
    })),
    ocr_ai_call: ocrCall({ page_count: pageCount }),
  };
}

function questionContextDocument(
  pageNumbers: number[],
  displayOrder: number,
  regions: QuestionContextRegion[] = pageNumbers.map((pageNumber) => ({
    page_number: pageNumber,
    kind: "question",
  })),
): QuestionContextDocument {
  return {
    storage_path: `teachers/t/assignments/a/question-paper/derived/q-${displayOrder}.pdf`,
    source_file_kind: "question_paper",
    page_numbers: [...pageNumbers],
    regions: regions.map((region) => ({
      ...region,
      ...(region.clip ? { clip: { ...region.clip } } : {}),
    })),
    page_count: regions.length,
    mime_type: "application/pdf",
    byte_size: 1_024,
    sha256: "a".repeat(64),
  };
}

function segmentationCall(
  operation: "question_segmentation" | "mark_scheme_segmentation",
  overrides: Partial<MaterialExtractionAiCall> = {},
): MaterialExtractionAiCall {
  return {
    feature: "paper_structure_extraction",
    operation,
    provider: "local",
    model_id: "segment-v1",
    status: "succeeded",
    page_count: operation === "question_segmentation" ? 2 : 1,
    estimated_cost_paisa: 0,
    ...overrides,
  };
}

function baseQuestions(overrides: Partial<ExtractedQuestionDraft> = {}): ExtractedQuestionDraft[] {
  return [
    {
      display_order: 2,
      question_number: "2 a",
      context_text: "Diagram of the water cycle.",
      question_text: "Explain the diagram.",
      max_marks: 4,
      raw_page_numbers: [2],
      context_page_numbers: [2],
      ...overrides,
    },
    {
      display_order: 1,
      question_number: "1",
      context_text: "Read the passage about recycling.",
      question_text: "Define the term.",
      max_marks: 2,
      raw_page_numbers: [1],
      context_page_numbers: [1],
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
): {
  deps: ExtractMaterialsDependencies;
  auditCalls: MaterialExtractionAiCall[];
  cutCalls: CutQuestionContextPdfsInput[];
} {
  const auditCalls: MaterialExtractionAiCall[] = [];
  const cutCalls: CutQuestionContextPdfsInput[] = [];
  const deps: ExtractMaterialsDependencies = {
    async loadMaterialOcr(input) {
      return input.file_kind === "question_paper"
        ? material("question_paper", 2)
        : material("mark_scheme", 1);
    },
    async segmentQuestionStructure() {
      return {
        questions: baseQuestions(),
        ai_call: segmentationCall("question_segmentation"),
      };
    },
    async segmentMarkSchemeText() {
      return {
        mark_schemes: baseMarkSchemes(),
        ai_call: segmentationCall("mark_scheme_segmentation"),
      };
    },
    async cutQuestionContextPdf(request) {
      cutCalls.push({
        ...request,
        documents: request.documents.map((document) => ({
          ...document,
          page_numbers: [...document.page_numbers],
        })),
      });
      return request.documents.map((document) =>
        questionContextDocument(document.page_numbers, document.display_order, document.regions),
      );
    },
    async recordAiProviderCall(call) {
      auditCalls.push({ ...call });
    },
    perExtractionCostWarningThresholdPaisa: 100,
    ...overrides,
  };

  return { deps, auditCalls, cutCalls };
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
  it("returns aligned questions with context and records OCR + segmentation calls", async () => {
    const { deps, auditCalls } = makeDeps();

    const result = await extractMaterials(input(), deps);

    expect(result).toEqual({
      assignment_id: assignmentId,
      questions: [
        {
          display_order: 1,
          question_number: "1",
          context_text: "Read the passage about recycling.",
          question_text: "Define the term.",
          max_marks: 2,
          raw_page_numbers: [1],
          context_page_numbers: [1],
          context_regions: [{ page_number: 1, kind: "question" }],
          context_document: questionContextDocument([1], 1),
          mark_scheme_text: "Award up to 2 marks for a correct definition.",
        },
        {
          display_order: 2,
          question_number: "2 a",
          context_text: "Diagram of the water cycle.",
          question_text: "Explain the diagram.",
          max_marks: 4,
          raw_page_numbers: [2],
          context_page_numbers: [2],
          context_regions: [{ page_number: 2, kind: "question" }],
          context_document: questionContextDocument([2], 2),
          mark_scheme_text: "Award up to 4 marks for diagram explanation.",
        },
      ],
      needs_review: false,
      pages_processed: 3,
      estimated_cost_paisa: 2,
    });
    expect(auditCalls.map((call) => call.operation)).toEqual([
      "ocr",
      "ocr",
      "question_segmentation",
      "mark_scheme_segmentation",
    ]);
  });

  it("cuts QP-only mini PDFs in one batch after extraction succeeds", async () => {
    const { deps, cutCalls } = makeDeps();

    await extractMaterials(input(), deps);

    expect(cutCalls).toEqual([
      {
        assignment_id: assignmentId,
        source_storage_path: "teachers/t/assignments/a/question-paper/q.pdf",
        documents: [
          {
            display_order: 1,
            question_number: "1",
            page_numbers: [1],
            regions: [{ page_number: 1, kind: "question" }],
          },
          {
            display_order: 2,
            question_number: "2 a",
            page_numbers: [2],
            regions: [{ page_number: 2, kind: "question" }],
          },
        ],
      },
    ]);
    expect(cutCalls.map((call) => call.source_storage_path)).not.toContain(
      "teachers/t/assignments/a/mark-scheme/m.pdf",
    );
  });

  it("defaults context pages to raw pages and allows shared stem overlap", async () => {
    const { deps } = makeDeps({
      async segmentQuestionStructure() {
        return {
          questions: [
            {
              display_order: 1,
              question_number: "1",
              question_text: "Use Source A to answer.",
              max_marks: 3,
              raw_page_numbers: [2],
              context_page_numbers: [1, 2],
              context_regions: [
                {
                  page_number: 1,
                  kind: "source_context",
                  clip: { x0: 0, y0: 10, x1: 500, y1: 700 },
                  label: "Source A",
                },
                {
                  page_number: 2,
                  kind: "question",
                  clip: { x0: 0, y0: 100, x1: 500, y1: 240 },
                },
              ],
            },
            {
              display_order: 2,
              question_number: "2 a",
              question_text: "Use the same source.",
              max_marks: 4,
              raw_page_numbers: [2],
            },
          ],
          ai_call: segmentationCall("question_segmentation"),
        };
      },
    });

    const result = await extractMaterials(input(), deps);

    expect(result.questions.map((question) => question.context_page_numbers)).toEqual([
      [1, 2],
      [2],
    ]);
    expect(result.questions.map((question) => question.context_document.page_numbers)).toEqual([
      [1, 2],
      [2],
    ]);
    expect(result.questions[0]?.context_regions).toEqual([
      {
        page_number: 1,
        kind: "source_context",
        clip: { x0: 0, y0: 10, x1: 500, y1: 700 },
        label: "Source A",
      },
      {
        page_number: 2,
        kind: "question",
        clip: { x0: 0, y0: 100, x1: 500, y1: 240 },
      },
    ]);
    expect(result.questions[0]?.context_document.page_count).toBe(2);
  });

  it("rejects over-limit PDFs before segmentation or audit calls beyond OCR attempt", async () => {
    let questionSegmenterCalls = 0;
    const { deps, auditCalls, cutCalls } = makeDeps({
      async loadMaterialOcr(loadInput) {
        return loadInput.file_kind === "question_paper"
          ? material("question_paper", 61)
          : material("mark_scheme", 1);
      },
      async segmentQuestionStructure() {
        questionSegmenterCalls += 1;
        return {
          questions: baseQuestions(),
          ai_call: segmentationCall("question_segmentation"),
        };
      },
    });

    await expectExtractMaterialsError(
      extractMaterials(input(), deps),
      "PDF_PAGE_LIMIT_EXCEEDED",
    );
    expect(questionSegmenterCalls).toBe(0);
    expect(auditCalls).toEqual([]);
    expect(cutCalls).toEqual([]);
  });

  it("fails closed on malformed question output and does not call mark-scheme segmentation", async () => {
    let markSchemeSegmenterCalls = 0;
    const { deps, auditCalls, cutCalls } = makeDeps({
      async segmentQuestionStructure() {
        return {
          questions: [],
          ai_call: segmentationCall("question_segmentation"),
        };
      },
      async segmentMarkSchemeText() {
        markSchemeSegmenterCalls += 1;
        return {
          mark_schemes: baseMarkSchemes(),
          ai_call: segmentationCall("mark_scheme_segmentation"),
        };
      },
    });

    await expectExtractMaterialsError(
      extractMaterials(input(), deps),
      "QUESTION_EXTRACTION_INVALID_OUTPUT",
    );
    expect(auditCalls.map((call) => call.operation)).toEqual([
      "ocr",
      "ocr",
      "question_segmentation",
    ]);
    expect(auditCalls.at(-1)).toMatchObject({
      operation: "question_segmentation",
      status: "invalid_output",
    });
    expect(markSchemeSegmenterCalls).toBe(0);
    expect(cutCalls).toEqual([]);
  });

  it("audits malformed ai_call metadata before failing closed", async () => {
    const { deps, auditCalls, cutCalls } = makeDeps({
      async segmentQuestionStructure() {
        return {
          questions: baseQuestions(),
          ai_call: {
            feature: "paper_structure_extraction",
            operation: "question_segmentation",
            status: "succeeded",
            page_count: -1,
            estimated_cost_paisa: -1,
          } as unknown as MaterialExtractionAiCall,
        };
      },
    });

    await expectExtractMaterialsError(
      extractMaterials(input(), deps),
      "QUESTION_EXTRACTION_INVALID_OUTPUT",
    );
    expect(auditCalls.at(-1)).toEqual({
      feature: "paper_structure_extraction",
      operation: "question_segmentation",
      provider: "unknown",
      model_id: "unknown",
      status: "invalid_output",
      page_count: 0,
      estimated_cost_paisa: 0,
    });
    expect(cutCalls).toEqual([]);
  });

  it("fails closed when mark schemes do not align to every question", async () => {
    const { deps, auditCalls, cutCalls } = makeDeps({
      async segmentMarkSchemeText() {
        return {
          mark_schemes: [{ question_number: "1", mark_scheme_text: "Only one question." }],
          ai_call: segmentationCall("mark_scheme_segmentation"),
        };
      },
    });

    await expectExtractMaterialsError(
      extractMaterials(input(), deps),
      "MARK_SCHEME_ALIGNMENT_FAILED",
    );
    expect(auditCalls.map((call) => [call.operation, call.status])).toEqual([
      ["ocr", "succeeded"],
      ["ocr", "succeeded"],
      ["question_segmentation", "succeeded"],
      ["mark_scheme_segmentation", "invalid_output"],
    ]);
    expect(cutCalls).toEqual([]);
  });

  it("fails closed when the context PDF cutter fails without retrying", async () => {
    let cutAttempts = 0;
    const { deps } = makeDeps({
      async cutQuestionContextPdf() {
        cutAttempts += 1;
        throw new Error(
          "storage failed for teachers/t/assignments/a/question-paper/derived/q-1.pdf",
        );
      },
    });

    const error = await expectExtractMaterialsError(
      extractMaterials(input(), deps),
      "CONTEXT_PDF_CUT_FAILED",
    );

    expect(error.retryable).toBe(true);
    expect(error.message).not.toContain("teachers/t");
    expect(cutAttempts).toBe(1);
  });

  it("rejects malformed context PDF descriptors", async () => {
    const { deps } = makeDeps({
      async cutQuestionContextPdf(request) {
        return request.documents.map((document, index) =>
          index === 0
            ? ({
                ...questionContextDocument(document.page_numbers, document.display_order),
                source_file_kind: "mark_scheme",
              } as unknown as QuestionContextDocument)
            : questionContextDocument(document.page_numbers, document.display_order),
        );
      },
    });

    const error = await expectExtractMaterialsError(
      extractMaterials(input(), deps),
      "CONTEXT_PDF_INVALID_OUTPUT",
    );

    expect(error.message).not.toContain("mark_scheme");
  });

  it("rejects context PDF descriptors that point at mark-scheme storage", async () => {
    const { deps } = makeDeps({
      async cutQuestionContextPdf(request) {
        return request.documents.map((document) => ({
          ...questionContextDocument(document.page_numbers, document.display_order),
          storage_path: `teachers/t/assignments/a/mark-scheme/derived/q-${document.display_order}.pdf`,
        }));
      },
    });

    await expectExtractMaterialsError(
      extractMaterials(input(), deps),
      "CONTEXT_PDF_INVALID_OUTPUT",
    );
  });

  it("accepts missing OCR context text when the mini PDF exists", async () => {
    const { deps } = makeDeps({
      async segmentQuestionStructure() {
        return {
          questions: baseQuestions({ context_text: undefined }),
          ai_call: segmentationCall("question_segmentation"),
        };
      },
    });

    const result = await extractMaterials(input(), deps);

    expect(result.questions[1]?.context_text).toBeNull();
    expect(result.questions[1]?.context_document.mime_type).toBe("application/pdf");
  });

  it("propagates review flags while keeping cost and audit observable", async () => {
    const { deps, auditCalls } = makeDeps({
      perExtractionCostWarningThresholdPaisa: 0,
      async segmentQuestionStructure() {
        return {
          questions: baseQuestions({ needs_review: true }),
          ai_call: segmentationCall("question_segmentation"),
        };
      },
    });

    const result = await extractMaterials(input(), deps);

    expect(result.needs_review).toBe(true);
    expect(result.estimated_cost_paisa).toBe(2);
    expect(auditCalls).toHaveLength(4);
  });

  it("wraps dependency failures without leaking sensitive data", async () => {
    const { deps } = makeDeps({
      async segmentQuestionStructure() {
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

  it("classifies material loader failures and skips segmentation calls", async () => {
    let questionSegmenterCalls = 0;
    const { deps } = makeDeps({
      async loadMaterialOcr() {
        const error = new Error("missing object") as Error & { code: string };
        error.code = "MATERIAL_NOT_READY";
        throw error;
      },
      async segmentQuestionStructure() {
        questionSegmenterCalls += 1;
        return {
          questions: baseQuestions(),
          ai_call: segmentationCall("question_segmentation"),
        };
      },
    });

    const missingError = await expectExtractMaterialsError(
      extractMaterials(input(), deps),
      "MATERIAL_NOT_READY",
    );
    expect(missingError.caller_fault).toBe(true);
    expect(missingError.retryable).toBe(true);
    expect(questionSegmenterCalls).toBe(0);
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
