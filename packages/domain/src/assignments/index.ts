export const MATERIAL_PDF_PAGE_LIMIT = 60;
export const MATERIAL_EXTRACTION_SCHEMA_VERSION = 4;

export type AssignmentMaterialKind = "question_paper" | "mark_scheme";

export interface ExtractMaterialsInput {
  assignment_id: string;
  question_paper_storage_path: string;
  mark_scheme_storage_path: string;
}

export interface QuestionContextDocument {
  storage_path: string;
  source_file_kind: "question_paper";
  page_numbers: number[];
  regions: QuestionContextRegion[];
  page_count: number;
  mime_type: "application/pdf";
  byte_size?: number;
  sha256?: string;
}

export type QuestionContextRegionKind = "question" | "context_prelude" | "source_context";

export interface PdfClipBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface QuestionContextRegion {
  page_number: number;
  kind: QuestionContextRegionKind;
  clip?: PdfClipBox;
  label?: string;
}

export interface ExtractedQuestion {
  display_order: number;
  question_number: string;
  /** OCR transcript for search/review. The mini PDF is the authoritative context. */
  context_text: string | null;
  /** The assessable prompt only, not a replacement for diagrams or source layout. */
  question_text: string;
  max_marks: number;
  raw_page_numbers: number[];
  context_page_numbers: number[];
  context_regions: QuestionContextRegion[];
  context_document: QuestionContextDocument;
  mark_scheme_text: string;
}

export interface ExtractMaterialsResult {
  assignment_id: string;
  questions: ExtractedQuestion[];
  needs_review: boolean;
  pages_processed: number;
  estimated_cost_paisa: number;
}

export interface MaterialOcrPage {
  page_number: number;
  markdown: string;
  source_pdf_page_number: number;
}

export interface LoadedMaterialOcrDocument {
  file_kind: AssignmentMaterialKind;
  page_count: number;
  pages: MaterialOcrPage[];
  ocr_ai_call: MaterialExtractionAiCall;
}

export interface ExtractedQuestionDraft {
  display_order: number;
  question_number: string;
  context_text?: string;
  question_text: string;
  max_marks: number;
  raw_page_numbers: number[];
  context_page_numbers?: number[];
  context_regions?: QuestionContextRegion[];
  needs_review?: boolean;
}

export interface ExtractedMarkSchemeDraft {
  question_number: string;
  mark_scheme_text: string;
  needs_review?: boolean;
}

export type MaterialExtractionOperation =
  | "ocr"
  | "question_segmentation"
  | "mark_scheme_segmentation";

export type MaterialExtractionAiCallStatus =
  | "succeeded"
  | "invalid_output"
  | "provider_error"
  | "rate_limited";

export interface MaterialExtractionAiCall {
  feature: "paper_structure_extraction";
  operation: MaterialExtractionOperation;
  provider: string;
  model_id: string;
  status: MaterialExtractionAiCallStatus;
  input_token_count?: number;
  output_token_count?: number;
  page_count: number;
  estimated_cost_paisa: number;
  latency_ms?: number;
}

export interface QuestionStructureSegmentationResult {
  questions: ExtractedQuestionDraft[];
  ai_call: MaterialExtractionAiCall;
  needs_review?: boolean;
}

export interface MarkSchemeTextSegmentationResult {
  mark_schemes: ExtractedMarkSchemeDraft[];
  ai_call: MaterialExtractionAiCall;
  needs_review?: boolean;
}

export type MaterialOcrLoaderErrorCode =
  | "MATERIAL_NOT_READY"
  | "PDF_UNREADABLE"
  | "PDF_PAGE_LIMIT_EXCEEDED";

export interface MaterialOcrLoaderError extends Error {
  code: MaterialOcrLoaderErrorCode;
}

export type MaterialOcrLoader = (input: {
  assignment_id: string;
  file_kind: AssignmentMaterialKind;
  storage_path: string;
  max_pages: number;
}) => Promise<LoadedMaterialOcrDocument>;

export type QuestionStructureSegmenter = (input: {
  assignment_id: string;
  pages: MaterialOcrPage[];
}) => Promise<QuestionStructureSegmentationResult>;

export type MarkSchemeTextSegmenter = (input: {
  assignment_id: string;
  pages: MaterialOcrPage[];
  questions: ExtractedQuestionDraft[];
}) => Promise<MarkSchemeTextSegmentationResult>;

export interface DerivedContextPdfRequest {
  display_order: number;
  question_number: string;
  page_numbers: number[];
  regions: QuestionContextRegion[];
}

export interface CutQuestionContextPdfsInput {
  assignment_id: string;
  source_storage_path: string;
  documents: DerivedContextPdfRequest[];
}

export type QuestionContextPdfCutter = (
  input: CutQuestionContextPdfsInput,
) => Promise<QuestionContextDocument[]>;

export type AiProviderCallRecorder = (call: MaterialExtractionAiCall) => Promise<void>;

export interface ExtractMaterialsDependencies {
  loadMaterialOcr: MaterialOcrLoader;
  segmentQuestionStructure: QuestionStructureSegmenter;
  segmentMarkSchemeText: MarkSchemeTextSegmenter;
  cutQuestionContextPdf: QuestionContextPdfCutter;
  recordAiProviderCall: AiProviderCallRecorder;
  perExtractionCostWarningThresholdPaisa: number;
}

export type ExtractMaterialsErrorCode =
  | "INVALID_INPUT"
  | "MATERIAL_NOT_READY"
  | "PDF_UNREADABLE"
  | "PDF_PAGE_LIMIT_EXCEEDED"
  | "QUESTION_EXTRACTION_FAILED"
  | "QUESTION_EXTRACTION_INVALID_OUTPUT"
  | "MARK_SCHEME_EXTRACTION_FAILED"
  | "MARK_SCHEME_EXTRACTION_INVALID_OUTPUT"
  | "MARK_SCHEME_ALIGNMENT_FAILED"
  | "CONTEXT_PDF_CUT_FAILED"
  | "CONTEXT_PDF_INVALID_OUTPUT"
  | "AI_PROVIDER_CALL_RECORD_FAILED";

interface ErrorMeta {
  caller_fault: boolean;
  retryable: boolean;
  message: string;
}

const ERROR_META: Record<ExtractMaterialsErrorCode, ErrorMeta> = {
  INVALID_INPUT: {
    caller_fault: true,
    retryable: false,
    message: "Extraction input is invalid.",
  },
  MATERIAL_NOT_READY: {
    caller_fault: true,
    retryable: true,
    message: "Required assignment material is not ready for extraction.",
  },
  PDF_UNREADABLE: {
    caller_fault: true,
    retryable: false,
    message: "Assignment material could not be read as a supported PDF.",
  },
  PDF_PAGE_LIMIT_EXCEEDED: {
    caller_fault: true,
    retryable: false,
    message: "Assignment material exceeds the page limit.",
  },
  QUESTION_EXTRACTION_FAILED: {
    caller_fault: false,
    retryable: true,
    message: "Question extraction failed.",
  },
  QUESTION_EXTRACTION_INVALID_OUTPUT: {
    caller_fault: false,
    retryable: true,
    message: "Question extraction returned invalid output.",
  },
  MARK_SCHEME_EXTRACTION_FAILED: {
    caller_fault: false,
    retryable: true,
    message: "Mark scheme extraction failed.",
  },
  MARK_SCHEME_EXTRACTION_INVALID_OUTPUT: {
    caller_fault: false,
    retryable: true,
    message: "Mark scheme extraction returned invalid output.",
  },
  MARK_SCHEME_ALIGNMENT_FAILED: {
    caller_fault: false,
    retryable: true,
    message: "Mark scheme extraction could not be aligned to the extracted questions.",
  },
  CONTEXT_PDF_CUT_FAILED: {
    caller_fault: false,
    retryable: true,
    message: "Question context PDF could not be created.",
  },
  CONTEXT_PDF_INVALID_OUTPUT: {
    caller_fault: false,
    retryable: true,
    message: "Question context PDF output is invalid.",
  },
  AI_PROVIDER_CALL_RECORD_FAILED: {
    caller_fault: false,
    retryable: true,
    message: "AI provider call audit could not be recorded.",
  },
};

export class ExtractMaterialsError extends Error {
  readonly code: ExtractMaterialsErrorCode;
  readonly caller_fault: boolean;
  readonly retryable: boolean;

  constructor(code: ExtractMaterialsErrorCode, options: { cause?: unknown } = {}) {
    const meta = ERROR_META[code];
    super(meta.message, { cause: options.cause });
    this.name = "ExtractMaterialsError";
    this.code = code;
    this.caller_fault = meta.caller_fault;
    this.retryable = meta.retryable;
  }
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const AI_CALL_STATUSES = new Set<MaterialExtractionAiCallStatus>([
  "succeeded",
  "invalid_output",
  "provider_error",
  "rate_limited",
]);

export async function extractMaterials(
  input: ExtractMaterialsInput,
  deps: ExtractMaterialsDependencies,
): Promise<ExtractMaterialsResult> {
  const normalizedInput = validateInput(input);
  validateDependencies(deps);

  const [questionPaper, markScheme] = await Promise.all([
    loadMaterialOcr("question_paper", normalizedInput.question_paper_storage_path, normalizedInput, deps),
    loadMaterialOcr("mark_scheme", normalizedInput.mark_scheme_storage_path, normalizedInput, deps),
  ]);

  const questionPaperOcrCall = await validateAndRecordOcrCall(deps, questionPaper.ocr_ai_call);
  const markSchemeOcrCall = await validateAndRecordOcrCall(deps, markScheme.ocr_ai_call);

  const questionSegmentation = await callQuestionSegmenter(normalizedInput, deps, questionPaper);
  const questionAiCall = await validateAiCallOrRecordInvalid(
    deps,
    questionSegmentation.ai_call,
    "question_segmentation",
    "QUESTION_EXTRACTION_INVALID_OUTPUT",
  );
  if (questionAiCall.status !== "succeeded") {
    await recordAiCall(deps, questionAiCall);
    throw new ExtractMaterialsError(
      questionAiCall.status === "invalid_output"
        ? "QUESTION_EXTRACTION_INVALID_OUTPUT"
        : "QUESTION_EXTRACTION_FAILED",
    );
  }

  const normalizedQuestions = await normalizeQuestionDrafts(
    questionSegmentation.questions,
    questionPaper.page_count,
    deps,
    questionAiCall,
  );
  await recordAiCall(deps, questionAiCall);

  const markSchemeSegmentation = await callMarkSchemeSegmenter(
    normalizedInput,
    deps,
    markScheme,
    normalizedQuestions,
  );
  const markSchemeAiCall = await validateAiCallOrRecordInvalid(
    deps,
    markSchemeSegmentation.ai_call,
    "mark_scheme_segmentation",
    "MARK_SCHEME_EXTRACTION_INVALID_OUTPUT",
  );
  if (markSchemeAiCall.status !== "succeeded") {
    await recordAiCall(deps, markSchemeAiCall);
    throw new ExtractMaterialsError(
      markSchemeAiCall.status === "invalid_output"
        ? "MARK_SCHEME_EXTRACTION_INVALID_OUTPUT"
        : "MARK_SCHEME_EXTRACTION_FAILED",
    );
  }

  const markSchemes = await normalizeMarkSchemes(
    markSchemeSegmentation.mark_schemes,
    normalizedQuestions,
    deps,
    markSchemeAiCall,
  );
  await recordAiCall(deps, markSchemeAiCall);

  const contextRequests = normalizedQuestions.map((question) => ({
    display_order: question.display_order,
    question_number: question.question_number,
    page_numbers: question.context_page_numbers ?? question.raw_page_numbers,
    regions:
      question.context_regions ??
      (question.context_page_numbers ?? question.raw_page_numbers).map((pageNumber) => ({
        page_number: pageNumber,
        kind: "question" as const,
      })),
  }));
  const contextDocuments = await cutQuestionContextPdfs(
    normalizedInput,
    deps,
    contextRequests,
    questionPaper.page_count,
  );

  const questions: ExtractedQuestion[] = [];
  for (let index = 0; index < normalizedQuestions.length; index += 1) {
    const question = normalizedQuestions[index];
    const contextRequest = contextRequests[index];
    const contextDocument = contextDocuments[index];
    if (!question || !contextRequest || !contextDocument) {
      throw new ExtractMaterialsError("CONTEXT_PDF_INVALID_OUTPUT");
    }

    const normalizedQuestionNumber = normalizeQuestionNumber(question.question_number);
    const markSchemeText = markSchemes.byQuestionNumber.get(normalizedQuestionNumber);
    if (!markSchemeText) {
      throw new ExtractMaterialsError("MARK_SCHEME_ALIGNMENT_FAILED");
    }

    questions.push({
      display_order: question.display_order,
      question_number: question.question_number,
      context_text: question.context_text ?? null,
      question_text: question.question_text,
      max_marks: question.max_marks,
      raw_page_numbers: question.raw_page_numbers,
      context_page_numbers: contextRequest.page_numbers,
      context_regions: contextRequest.regions,
      context_document: contextDocument,
      mark_scheme_text: markSchemeText,
    });
  }

  const estimatedCostPaisa =
    questionPaperOcrCall.estimated_cost_paisa +
    markSchemeOcrCall.estimated_cost_paisa +
    questionAiCall.estimated_cost_paisa +
    markSchemeAiCall.estimated_cost_paisa;
  const costNeedsReview =
    questionPaperOcrCall.estimated_cost_paisa > deps.perExtractionCostWarningThresholdPaisa ||
    markSchemeOcrCall.estimated_cost_paisa > deps.perExtractionCostWarningThresholdPaisa ||
    questionAiCall.estimated_cost_paisa > deps.perExtractionCostWarningThresholdPaisa ||
    markSchemeAiCall.estimated_cost_paisa > deps.perExtractionCostWarningThresholdPaisa;

  return {
    assignment_id: normalizedInput.assignment_id,
    questions,
    needs_review:
      Boolean(questionSegmentation.needs_review) ||
      Boolean(markSchemeSegmentation.needs_review) ||
      normalizedQuestions.some((question) => question.needs_review === true) ||
      markSchemes.needsReview ||
      costNeedsReview,
    pages_processed: questionPaper.page_count + markScheme.page_count,
    estimated_cost_paisa: estimatedCostPaisa,
  };
}

function validateInput(input: ExtractMaterialsInput): ExtractMaterialsInput {
  if (!isRecord(input)) {
    throw new ExtractMaterialsError("INVALID_INPUT");
  }

  const assignmentId = trimmedString(input.assignment_id);
  const questionPaperStoragePath = trimmedString(input.question_paper_storage_path);
  const markSchemeStoragePath = trimmedString(input.mark_scheme_storage_path);

  if (
    !assignmentId ||
    !UUID_PATTERN.test(assignmentId) ||
    !isSafeRelativeStoragePath(questionPaperStoragePath) ||
    !isSafeRelativeStoragePath(markSchemeStoragePath)
  ) {
    throw new ExtractMaterialsError("INVALID_INPUT");
  }

  return {
    assignment_id: assignmentId,
    question_paper_storage_path: questionPaperStoragePath,
    mark_scheme_storage_path: markSchemeStoragePath,
  };
}

function validateDependencies(deps: ExtractMaterialsDependencies): void {
  if (
    !deps ||
    typeof deps.loadMaterialOcr !== "function" ||
    typeof deps.segmentQuestionStructure !== "function" ||
    typeof deps.segmentMarkSchemeText !== "function" ||
    typeof deps.cutQuestionContextPdf !== "function" ||
    typeof deps.recordAiProviderCall !== "function" ||
    !isNonNegativeInteger(deps.perExtractionCostWarningThresholdPaisa)
  ) {
    throw new ExtractMaterialsError("INVALID_INPUT");
  }
}

async function loadMaterialOcr(
  fileKind: AssignmentMaterialKind,
  storagePath: string,
  input: ExtractMaterialsInput,
  deps: ExtractMaterialsDependencies,
): Promise<LoadedMaterialOcrDocument> {
  let loaded: LoadedMaterialOcrDocument;
  try {
    loaded = await deps.loadMaterialOcr({
      assignment_id: input.assignment_id,
      file_kind: fileKind,
      storage_path: storagePath,
      max_pages: MATERIAL_PDF_PAGE_LIMIT,
    });
  } catch (error) {
    throw loaderErrorToExtractMaterialsError(error);
  }

  validateLoadedMaterialOcrDocument(loaded, fileKind);
  return loaded;
}

function validateLoadedMaterialOcrDocument(
  loaded: LoadedMaterialOcrDocument,
  expectedKind: AssignmentMaterialKind,
): void {
  if (
    !isRecord(loaded) ||
    loaded.file_kind !== expectedKind ||
    !isPositiveInteger(loaded.page_count) ||
    loaded.page_count > MATERIAL_PDF_PAGE_LIMIT ||
    !Array.isArray(loaded.pages) ||
    loaded.pages.length === 0 ||
    !isRecord(loaded.ocr_ai_call)
  ) {
    throw new ExtractMaterialsError(
      isRecord(loaded) &&
        typeof loaded.page_count === "number" &&
        loaded.page_count > MATERIAL_PDF_PAGE_LIMIT
        ? "PDF_PAGE_LIMIT_EXCEEDED"
        : "PDF_UNREADABLE",
    );
  }

  const seenPages = new Set<number>();
  for (const page of loaded.pages) {
    if (
      !isRecord(page) ||
      !isPositiveInteger(page.page_number) ||
      seenPages.has(page.page_number) ||
      typeof page.markdown !== "string" ||
      !isPositiveInteger(page.source_pdf_page_number) ||
      page.source_pdf_page_number > loaded.page_count
    ) {
      throw new ExtractMaterialsError("PDF_UNREADABLE");
    }
    seenPages.add(page.page_number);
  }
}

async function validateAndRecordOcrCall(
  deps: ExtractMaterialsDependencies,
  aiCall: MaterialExtractionAiCall,
): Promise<MaterialExtractionAiCall> {
  const validated = await validateAiCallOrRecordInvalid(
    deps,
    aiCall,
    "ocr",
    "PDF_UNREADABLE",
  );
  if (validated.status !== "succeeded") {
    await recordAiCall(deps, validated);
    throw new ExtractMaterialsError("PDF_UNREADABLE");
  }
  await recordAiCall(deps, validated);
  return validated;
}

async function callQuestionSegmenter(
  input: ExtractMaterialsInput,
  deps: ExtractMaterialsDependencies,
  questionPaper: LoadedMaterialOcrDocument,
): Promise<QuestionStructureSegmentationResult> {
  try {
    return await deps.segmentQuestionStructure({
      assignment_id: input.assignment_id,
      pages: questionPaper.pages,
    });
  } catch (error) {
    throw new ExtractMaterialsError("QUESTION_EXTRACTION_FAILED", { cause: error });
  }
}

async function callMarkSchemeSegmenter(
  input: ExtractMaterialsInput,
  deps: ExtractMaterialsDependencies,
  markScheme: LoadedMaterialOcrDocument,
  questions: ExtractedQuestionDraft[],
): Promise<MarkSchemeTextSegmentationResult> {
  try {
    return await deps.segmentMarkSchemeText({
      assignment_id: input.assignment_id,
      pages: markScheme.pages,
      questions,
    });
  } catch (error) {
    throw new ExtractMaterialsError("MARK_SCHEME_EXTRACTION_FAILED", { cause: error });
  }
}

async function cutQuestionContextPdfs(
  input: ExtractMaterialsInput,
  deps: ExtractMaterialsDependencies,
  requests: DerivedContextPdfRequest[],
  sourcePageCount: number,
): Promise<QuestionContextDocument[]> {
  let contextDocuments: QuestionContextDocument[];
  try {
    contextDocuments = await deps.cutQuestionContextPdf({
      assignment_id: input.assignment_id,
      source_storage_path: input.question_paper_storage_path,
      documents: requests.map((request) => ({
        display_order: request.display_order,
        question_number: request.question_number,
        page_numbers: [...request.page_numbers],
        regions: request.regions.map((region) => cloneQuestionContextRegion(region)),
      })),
    });
  } catch (error) {
    throw new ExtractMaterialsError("CONTEXT_PDF_CUT_FAILED", { cause: error });
  }

  if (!Array.isArray(contextDocuments) || contextDocuments.length !== requests.length) {
    throw new ExtractMaterialsError("CONTEXT_PDF_INVALID_OUTPUT");
  }

  return contextDocuments.map((contextDocument, index) => {
    const request = requests[index];
    if (!request) {
      throw new ExtractMaterialsError("CONTEXT_PDF_INVALID_OUTPUT");
    }
    return validateQuestionContextDocument(
      contextDocument,
      request.page_numbers,
      request.regions,
      sourcePageCount,
    );
  });
}

async function normalizeQuestionDrafts(
  questions: ExtractedQuestionDraft[],
  pageCount: number,
  deps: ExtractMaterialsDependencies,
  aiCall: MaterialExtractionAiCall,
): Promise<ExtractedQuestionDraft[]> {
  if (!Array.isArray(questions) || questions.length === 0) {
    await recordInvalidOutput(deps, aiCall, "QUESTION_EXTRACTION_INVALID_OUTPUT");
  }

  const displayOrders = new Set<number>();
  const questionNumbers = new Set<string>();
  const normalizedQuestions: ExtractedQuestionDraft[] = [];

  for (const question of questions) {
    if (!isRecord(question)) {
      await recordInvalidOutput(deps, aiCall, "QUESTION_EXTRACTION_INVALID_OUTPUT");
    }

    const questionNumber = trimmedString(question.question_number);
    const normalizedQuestionNumber = normalizeQuestionNumber(questionNumber);
    const contextText = trimmedString(question.context_text);
    const questionText = trimmedString(question.question_text);
    const rawPageNumbers = normalizeRawPageNumbers(question.raw_page_numbers, pageCount);
    const contextRegions =
      question.context_regions === undefined
        ? undefined
        : normalizeQuestionContextRegions(question.context_regions, pageCount);
    const contextPageNumbers = normalizeRawPageNumbers(
      question.context_page_numbers === undefined
        ? contextRegions === undefined
          ? question.raw_page_numbers
          : contextRegions.map((region) => region.page_number)
        : question.context_page_numbers,
      pageCount,
    );
    const derivedContextRegions =
      contextRegions ??
      contextPageNumbers.map((pageNumber) => ({
        page_number: pageNumber,
        kind: "question" as const,
      }));

    if (
      !isPositiveInteger(question.display_order) ||
      displayOrders.has(question.display_order) ||
      !questionNumber ||
      !normalizedQuestionNumber ||
      questionNumbers.has(normalizedQuestionNumber) ||
      !questionText ||
      !isPositiveInteger(question.max_marks) ||
      rawPageNumbers.length === 0 ||
      contextPageNumbers.length === 0 ||
      derivedContextRegions.length === 0 ||
      !includesAllPageNumbers(contextPageNumbers, rawPageNumbers) ||
      !includesAllPageNumbers(
        contextPageNumbers,
        derivedContextRegions.map((region) => region.page_number),
      )
    ) {
      await recordInvalidOutput(deps, aiCall, "QUESTION_EXTRACTION_INVALID_OUTPUT");
    }

    displayOrders.add(question.display_order);
    questionNumbers.add(normalizedQuestionNumber);
    normalizedQuestions.push({
      display_order: question.display_order,
      question_number: questionNumber,
      ...(contextText ? { context_text: contextText } : {}),
      question_text: questionText,
      max_marks: question.max_marks,
      raw_page_numbers: rawPageNumbers,
      context_page_numbers: contextPageNumbers,
      context_regions: derivedContextRegions,
      ...(question.needs_review === true ? { needs_review: true } : {}),
    });
  }

  return normalizedQuestions.sort((a, b) => a.display_order - b.display_order);
}

async function normalizeMarkSchemes(
  markSchemes: ExtractedMarkSchemeDraft[],
  questions: ExtractedQuestionDraft[],
  deps: ExtractMaterialsDependencies,
  aiCall: MaterialExtractionAiCall,
): Promise<{ byQuestionNumber: Map<string, string>; needsReview: boolean }> {
  if (!Array.isArray(markSchemes)) {
    await recordInvalidOutput(deps, aiCall, "MARK_SCHEME_EXTRACTION_INVALID_OUTPUT");
  }

  const expectedQuestionNumbers = new Set(
    questions.map((question) => normalizeQuestionNumber(question.question_number)),
  );
  const byQuestionNumber = new Map<string, string>();
  let needsReview = false;

  for (const markScheme of markSchemes) {
    if (
      !isRecord(markScheme) ||
      typeof markScheme.question_number !== "string" ||
      typeof markScheme.mark_scheme_text !== "string"
    ) {
      await recordInvalidOutput(deps, aiCall, "MARK_SCHEME_EXTRACTION_INVALID_OUTPUT");
    }

    const questionNumber = trimmedString(markScheme.question_number);
    const normalizedQuestionNumber = normalizeQuestionNumber(questionNumber);
    const markSchemeText = trimmedString(markScheme.mark_scheme_text);

    if (
      !normalizedQuestionNumber ||
      !markSchemeText ||
      !expectedQuestionNumbers.has(normalizedQuestionNumber) ||
      byQuestionNumber.has(normalizedQuestionNumber)
    ) {
      await recordInvalidOutput(deps, aiCall, "MARK_SCHEME_ALIGNMENT_FAILED");
    }

    if (markScheme.needs_review === true) {
      needsReview = true;
    }

    byQuestionNumber.set(normalizedQuestionNumber, markSchemeText);
  }

  if (byQuestionNumber.size !== expectedQuestionNumbers.size) {
    await recordInvalidOutput(deps, aiCall, "MARK_SCHEME_ALIGNMENT_FAILED");
  }

  return { byQuestionNumber, needsReview };
}

function validateQuestionContextDocument(
  contextDocument: QuestionContextDocument,
  requestedPageNumbers: number[],
  requestedRegions: QuestionContextRegion[],
  sourcePageCount: number,
): QuestionContextDocument {
  if (!isRecord(contextDocument)) {
    throw new ExtractMaterialsError("CONTEXT_PDF_INVALID_OUTPUT");
  }

  const storagePath = trimmedString(contextDocument.storage_path);
  const pageNumbers = normalizeRawPageNumbers(contextDocument.page_numbers, sourcePageCount);
  const regions = normalizeQuestionContextRegions(contextDocument.regions, sourcePageCount);
  const byteSize = optionalPositiveInteger(contextDocument.byte_size);
  const sha256 =
    typeof contextDocument.sha256 === "string" && isLowercaseSha256(contextDocument.sha256)
      ? contextDocument.sha256
      : undefined;

  if (
    !isSafeRelativeStoragePath(storagePath) ||
    !isQuestionPaperContextStoragePath(storagePath) ||
    contextDocument.source_file_kind !== "question_paper" ||
    contextDocument.mime_type !== "application/pdf" ||
    pageNumbers.length === 0 ||
    !sameNumberArray(pageNumbers, requestedPageNumbers) ||
    regions.length === 0 ||
    !sameQuestionContextRegions(regions, requestedRegions) ||
    !isPositiveInteger(contextDocument.page_count) ||
    contextDocument.page_count !== requestedRegions.length ||
    (contextDocument.byte_size !== undefined && byteSize === undefined) ||
    (contextDocument.sha256 !== undefined && sha256 === undefined)
  ) {
    throw new ExtractMaterialsError("CONTEXT_PDF_INVALID_OUTPUT");
  }

  return {
    storage_path: storagePath,
    source_file_kind: "question_paper",
    page_numbers: pageNumbers,
    regions,
    page_count: contextDocument.page_count,
    mime_type: "application/pdf",
    ...(byteSize !== undefined ? { byte_size: byteSize } : {}),
    ...(sha256 !== undefined ? { sha256 } : {}),
  };
}

async function recordInvalidOutput(
  deps: ExtractMaterialsDependencies,
  aiCall: MaterialExtractionAiCall,
  code:
    | "QUESTION_EXTRACTION_INVALID_OUTPUT"
    | "MARK_SCHEME_EXTRACTION_INVALID_OUTPUT"
    | "MARK_SCHEME_ALIGNMENT_FAILED",
): Promise<never> {
  await recordAiCall(deps, { ...aiCall, status: "invalid_output" });
  throw new ExtractMaterialsError(code);
}

async function recordAiCall(
  deps: ExtractMaterialsDependencies,
  aiCall: MaterialExtractionAiCall,
): Promise<void> {
  try {
    await deps.recordAiProviderCall({ ...aiCall });
  } catch (error) {
    throw new ExtractMaterialsError("AI_PROVIDER_CALL_RECORD_FAILED", { cause: error });
  }
}

async function validateAiCallOrRecordInvalid(
  deps: ExtractMaterialsDependencies,
  aiCall: MaterialExtractionAiCall,
  operation: MaterialExtractionOperation,
  errorCode:
    | "QUESTION_EXTRACTION_INVALID_OUTPUT"
    | "MARK_SCHEME_EXTRACTION_INVALID_OUTPUT"
    | "PDF_UNREADABLE",
): Promise<MaterialExtractionAiCall> {
  if (
    !isRecord(aiCall) ||
    aiCall.feature !== "paper_structure_extraction" ||
    aiCall.operation !== operation ||
    !trimmedString(aiCall.provider) ||
    !trimmedString(aiCall.model_id) ||
    !AI_CALL_STATUSES.has(aiCall.status as MaterialExtractionAiCallStatus) ||
    !isNonNegativeInteger(aiCall.page_count) ||
    !isNonNegativeInteger(aiCall.estimated_cost_paisa) ||
    !isOptionalNonNegativeInteger(aiCall.input_token_count) ||
    !isOptionalNonNegativeInteger(aiCall.output_token_count) ||
    !isOptionalNonNegativeInteger(aiCall.latency_ms)
  ) {
    await recordAiCall(deps, sanitizedInvalidAiCall(aiCall, operation));
    throw new ExtractMaterialsError(errorCode);
  }

  return {
    feature: "paper_structure_extraction",
    operation,
    provider: trimmedString(aiCall.provider),
    model_id: trimmedString(aiCall.model_id),
    status: aiCall.status,
    ...(aiCall.input_token_count !== undefined
      ? { input_token_count: aiCall.input_token_count }
      : {}),
    ...(aiCall.output_token_count !== undefined
      ? { output_token_count: aiCall.output_token_count }
      : {}),
    page_count: aiCall.page_count,
    estimated_cost_paisa: aiCall.estimated_cost_paisa,
    ...(aiCall.latency_ms !== undefined ? { latency_ms: aiCall.latency_ms } : {}),
  };
}

function sanitizedInvalidAiCall(
  aiCall: unknown,
  operation: MaterialExtractionOperation,
): MaterialExtractionAiCall {
  const record = isRecord(aiCall) ? aiCall : {};
  const provider = trimmedString(record.provider) || "unknown";
  const modelId = trimmedString(record.model_id) || "unknown";
  const inputTokenCount = optionalNonNegativeInteger(record.input_token_count);
  const outputTokenCount = optionalNonNegativeInteger(record.output_token_count);
  const latencyMs = optionalNonNegativeInteger(record.latency_ms);

  return {
    feature: "paper_structure_extraction",
    operation,
    provider,
    model_id: modelId,
    status: "invalid_output",
    ...(inputTokenCount !== undefined ? { input_token_count: inputTokenCount } : {}),
    ...(outputTokenCount !== undefined ? { output_token_count: outputTokenCount } : {}),
    page_count: isNonNegativeInteger(record.page_count) ? record.page_count : 0,
    estimated_cost_paisa: isNonNegativeInteger(record.estimated_cost_paisa)
      ? record.estimated_cost_paisa
      : 0,
    ...(latencyMs !== undefined ? { latency_ms: latencyMs } : {}),
  };
}

function normalizeRawPageNumbers(rawPageNumbers: unknown, pageCount: number): number[] {
  if (!Array.isArray(rawPageNumbers)) return [];

  const seen = new Set<number>();
  const normalized: number[] = [];
  for (const pageNumber of rawPageNumbers) {
    if (
      !isPositiveInteger(pageNumber) ||
      pageNumber > pageCount ||
      seen.has(pageNumber)
    ) {
      return [];
    }
    seen.add(pageNumber);
    normalized.push(pageNumber);
  }

  return normalized.sort((a, b) => a - b);
}

function normalizeQuestionContextRegions(
  rawRegions: unknown,
  pageCount: number,
): QuestionContextRegion[] {
  if (!Array.isArray(rawRegions)) return [];

  const normalized: QuestionContextRegion[] = [];
  for (const rawRegion of rawRegions) {
    if (!isRecord(rawRegion)) return [];

    const pageNumber = rawRegion.page_number;
    const kind = rawRegion.kind;
    const label = trimmedString(rawRegion.label);
    const clip = normalizePdfClipBox(rawRegion.clip);

    if (
      !isPositiveInteger(pageNumber) ||
      pageNumber > pageCount ||
      !isQuestionContextRegionKind(kind) ||
      (rawRegion.clip !== undefined && clip === undefined)
    ) {
      return [];
    }

    normalized.push({
      page_number: pageNumber,
      kind,
      ...(clip ? { clip } : {}),
      ...(label ? { label } : {}),
    });
  }

  return normalized;
}

function normalizePdfClipBox(rawClip: unknown): PdfClipBox | undefined {
  if (rawClip === undefined) return undefined;
  if (!isRecord(rawClip)) return undefined;

  const { x0, y0, x1, y1 } = rawClip;
  if (
    !isFiniteNonNegativeNumber(x0) ||
    !isFiniteNonNegativeNumber(y0) ||
    !isFiniteNonNegativeNumber(x1) ||
    !isFiniteNonNegativeNumber(y1) ||
    x1 <= x0 ||
    y1 <= y0
  ) {
    return undefined;
  }

  return { x0, y0, x1, y1 };
}

function cloneQuestionContextRegion(region: QuestionContextRegion): QuestionContextRegion {
  return {
    page_number: region.page_number,
    kind: region.kind,
    ...(region.clip ? { clip: { ...region.clip } } : {}),
    ...(region.label ? { label: region.label } : {}),
  };
}

function sameQuestionContextRegions(
  left: QuestionContextRegion[],
  right: QuestionContextRegion[],
): boolean {
  return (
    left.length === right.length &&
    left.every((leftRegion, index) => {
      const rightRegion = right[index];
      return (
        rightRegion !== undefined &&
        leftRegion.page_number === rightRegion.page_number &&
        leftRegion.kind === rightRegion.kind &&
        leftRegion.label === rightRegion.label &&
        samePdfClipBox(leftRegion.clip, rightRegion.clip)
      );
    })
  );
}

function samePdfClipBox(left: PdfClipBox | undefined, right: PdfClipBox | undefined): boolean {
  if (left === undefined || right === undefined) return left === right;
  return left.x0 === right.x0 && left.y0 === right.y0 && left.x1 === right.x1 && left.y1 === right.y1;
}

function includesAllPageNumbers(container: number[], required: number[]): boolean {
  const containerSet = new Set(container);
  return required.every((pageNumber) => containerSet.has(pageNumber));
}

function sameNumberArray(left: number[], right: number[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function loaderErrorToExtractMaterialsError(error: unknown): ExtractMaterialsError {
  if (
    isRecord(error) &&
    (error.code === "MATERIAL_NOT_READY" ||
      error.code === "PDF_UNREADABLE" ||
      error.code === "PDF_PAGE_LIMIT_EXCEEDED")
  ) {
    return new ExtractMaterialsError(error.code, { cause: error });
  }

  return new ExtractMaterialsError("PDF_UNREADABLE", { cause: error });
}

function normalizeQuestionNumber(questionNumber: string): string {
  return questionNumber.trim().toLowerCase().replace(/\s+/g, "");
}

function isSafeRelativeStoragePath(value: string): boolean {
  if (!value) return false;
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(value)) return false;
  if (value.startsWith("/") || value.startsWith("\\")) return false;
  if (/^[a-z]:[\\/]/i.test(value)) return false;
  if (value.includes("\\")) return false;
  return !value.split("/").some((segment) => segment === "..");
}

function isQuestionPaperContextStoragePath(value: string): boolean {
  const segments = value.split("/");
  return segments.includes("question-paper") && !segments.includes("mark-scheme");
}

function trimmedString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isQuestionContextRegionKind(value: unknown): value is QuestionContextRegionKind {
  return value === "question" || value === "context_prelude" || value === "source_context";
}

function isPositiveInteger(value: unknown): value is number {
  return Number.isInteger(value) && typeof value === "number" && value > 0;
}

function isFiniteNonNegativeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isNonNegativeInteger(value: unknown): value is number {
  return Number.isInteger(value) && typeof value === "number" && value >= 0;
}

function isOptionalNonNegativeInteger(value: unknown): boolean {
  return value === undefined || isNonNegativeInteger(value);
}

function optionalPositiveInteger(value: unknown): number | undefined {
  return isPositiveInteger(value) ? value : undefined;
}

function optionalNonNegativeInteger(value: unknown): number | undefined {
  return isNonNegativeInteger(value) ? value : undefined;
}

function isLowercaseSha256(value: string): boolean {
  return /^[0-9a-f]{64}$/.test(value);
}
