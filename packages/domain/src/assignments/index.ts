export const MATERIAL_PDF_PAGE_LIMIT = 30;
export const MATERIAL_EXTRACTION_SCHEMA_VERSION = 1;

export type AssignmentMaterialKind = "question_paper" | "mark_scheme";

export type MaterialPdfPageMimeType = "image/png" | "image/jpeg" | "image/webp";

export interface ExtractMaterialsInput {
  assignment_id: string;
  question_paper_storage_path: string;
  mark_scheme_storage_path: string;
}

export interface ExtractedQuestion {
  display_order: number;
  question_number: string;
  question_text: string;
  max_marks: number;
  raw_page_numbers: number[];
  mark_scheme_text: string;
}

export interface ExtractMaterialsResult {
  assignment_id: string;
  questions: ExtractedQuestion[];
  needs_review: boolean;
  pages_processed: number;
  estimated_cost_paisa: number;
}

export interface MaterialPdfPage {
  page_number: number;
  image: Uint8Array;
  mime_type: MaterialPdfPageMimeType;
}

export interface LoadedMaterialPdf {
  file_kind: AssignmentMaterialKind;
  page_count: number;
  pages: MaterialPdfPage[];
}

export interface ExtractedQuestionDraft {
  display_order: number;
  question_number: string;
  question_text: string;
  max_marks: number;
  raw_page_numbers: number[];
  needs_review?: boolean;
}

export interface ExtractedMarkSchemeDraft {
  question_number: string;
  mark_scheme_text: string;
  needs_review?: boolean;
}

export type MaterialExtractionOperation = "question_extraction" | "mark_scheme_extraction";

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
  image_count: number;
  estimated_cost_paisa: number;
  latency_ms?: number;
}

export interface QuestionStructureExtractionResult {
  questions: ExtractedQuestionDraft[];
  ai_call: MaterialExtractionAiCall;
  needs_review?: boolean;
}

export interface MarkSchemeTextExtractionResult {
  mark_schemes: ExtractedMarkSchemeDraft[];
  ai_call: MaterialExtractionAiCall;
  needs_review?: boolean;
}

export type MaterialPdfLoaderErrorCode =
  | "MATERIAL_NOT_READY"
  | "PDF_UNREADABLE"
  | "PDF_PAGE_LIMIT_EXCEEDED";

export interface MaterialPdfLoaderError extends Error {
  code: MaterialPdfLoaderErrorCode;
}

export type MaterialPdfLoader = (input: {
  assignment_id: string;
  file_kind: AssignmentMaterialKind;
  storage_path: string;
  max_pages: number;
}) => Promise<LoadedMaterialPdf>;

export type QuestionStructureExtractor = (input: {
  assignment_id: string;
  pages: MaterialPdfPage[];
}) => Promise<QuestionStructureExtractionResult>;

export type MarkSchemeTextExtractor = (input: {
  assignment_id: string;
  pages: MaterialPdfPage[];
  questions: ExtractedQuestionDraft[];
}) => Promise<MarkSchemeTextExtractionResult>;

export type AiProviderCallRecorder = (call: MaterialExtractionAiCall) => Promise<void>;

export interface ExtractMaterialsDependencies {
  loadPdfPages: MaterialPdfLoader;
  extractQuestionStructure: QuestionStructureExtractor;
  extractMarkSchemeText: MarkSchemeTextExtractor;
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

const MATERIAL_PDF_PAGE_MIME_TYPES = new Set<MaterialPdfPageMimeType>([
  "image/png",
  "image/jpeg",
  "image/webp",
]);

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
    loadMaterialPdf("question_paper", normalizedInput.question_paper_storage_path, normalizedInput, deps),
    loadMaterialPdf("mark_scheme", normalizedInput.mark_scheme_storage_path, normalizedInput, deps),
  ]);

  const questionExtraction = await callQuestionExtractor(normalizedInput, deps, questionPaper);
  const questionAiCall = await validateAiCallOrRecordInvalid(
    deps,
    questionExtraction.ai_call,
    "question_extraction",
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
    questionExtraction.questions,
    questionPaper.page_count,
    deps,
    questionAiCall,
  );
  await recordAiCall(deps, questionAiCall);

  const markSchemeExtraction = await callMarkSchemeExtractor(
    normalizedInput,
    deps,
    markScheme,
    normalizedQuestions,
  );
  const markSchemeAiCall = await validateAiCallOrRecordInvalid(
    deps,
    markSchemeExtraction.ai_call,
    "mark_scheme_extraction",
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
    markSchemeExtraction.mark_schemes,
    normalizedQuestions,
    deps,
    markSchemeAiCall,
  );
  await recordAiCall(deps, markSchemeAiCall);

  const questions = normalizedQuestions.map((question) => {
    const normalizedQuestionNumber = normalizeQuestionNumber(question.question_number);
    const markSchemeText = markSchemes.byQuestionNumber.get(normalizedQuestionNumber);
    if (!markSchemeText) {
      throw new ExtractMaterialsError("MARK_SCHEME_ALIGNMENT_FAILED");
    }

    return {
      display_order: question.display_order,
      question_number: question.question_number,
      question_text: question.question_text,
      max_marks: question.max_marks,
      raw_page_numbers: question.raw_page_numbers,
      mark_scheme_text: markSchemeText,
    };
  });

  const estimatedCostPaisa =
    questionAiCall.estimated_cost_paisa + markSchemeAiCall.estimated_cost_paisa;
  const costNeedsReview =
    questionAiCall.estimated_cost_paisa > deps.perExtractionCostWarningThresholdPaisa ||
    markSchemeAiCall.estimated_cost_paisa > deps.perExtractionCostWarningThresholdPaisa;

  return {
    assignment_id: normalizedInput.assignment_id,
    questions,
    needs_review:
      Boolean(questionExtraction.needs_review) ||
      Boolean(markSchemeExtraction.needs_review) ||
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
    typeof deps.loadPdfPages !== "function" ||
    typeof deps.extractQuestionStructure !== "function" ||
    typeof deps.extractMarkSchemeText !== "function" ||
    typeof deps.recordAiProviderCall !== "function" ||
    !isNonNegativeInteger(deps.perExtractionCostWarningThresholdPaisa)
  ) {
    throw new ExtractMaterialsError("INVALID_INPUT");
  }
}

async function loadMaterialPdf(
  fileKind: AssignmentMaterialKind,
  storagePath: string,
  input: ExtractMaterialsInput,
  deps: ExtractMaterialsDependencies,
): Promise<LoadedMaterialPdf> {
  let loaded: LoadedMaterialPdf;
  try {
    loaded = await deps.loadPdfPages({
      assignment_id: input.assignment_id,
      file_kind: fileKind,
      storage_path: storagePath,
      max_pages: MATERIAL_PDF_PAGE_LIMIT,
    });
  } catch (error) {
    throw loaderErrorToExtractMaterialsError(error);
  }

  validateLoadedMaterialPdf(loaded, fileKind);
  return loaded;
}

function validateLoadedMaterialPdf(
  loaded: LoadedMaterialPdf,
  expectedKind: AssignmentMaterialKind,
): void {
  if (
    !isRecord(loaded) ||
    loaded.file_kind !== expectedKind ||
    !isPositiveInteger(loaded.page_count) ||
    loaded.page_count > MATERIAL_PDF_PAGE_LIMIT ||
    !Array.isArray(loaded.pages) ||
    loaded.pages.length !== loaded.page_count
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
      page.page_number > loaded.page_count ||
      seenPages.has(page.page_number) ||
      !(page.image instanceof Uint8Array) ||
      !MATERIAL_PDF_PAGE_MIME_TYPES.has(page.mime_type as MaterialPdfPageMimeType)
    ) {
      throw new ExtractMaterialsError("PDF_UNREADABLE");
    }
    seenPages.add(page.page_number);
  }
}

async function callQuestionExtractor(
  input: ExtractMaterialsInput,
  deps: ExtractMaterialsDependencies,
  questionPaper: LoadedMaterialPdf,
): Promise<QuestionStructureExtractionResult> {
  try {
    return await deps.extractQuestionStructure({
      assignment_id: input.assignment_id,
      pages: questionPaper.pages,
    });
  } catch (error) {
    throw new ExtractMaterialsError("QUESTION_EXTRACTION_FAILED", { cause: error });
  }
}

async function callMarkSchemeExtractor(
  input: ExtractMaterialsInput,
  deps: ExtractMaterialsDependencies,
  markScheme: LoadedMaterialPdf,
  questions: ExtractedQuestionDraft[],
): Promise<MarkSchemeTextExtractionResult> {
  try {
    return await deps.extractMarkSchemeText({
      assignment_id: input.assignment_id,
      pages: markScheme.pages,
      questions,
    });
  } catch (error) {
    throw new ExtractMaterialsError("MARK_SCHEME_EXTRACTION_FAILED", { cause: error });
  }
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
    const questionText = trimmedString(question.question_text);
    const rawPageNumbers = normalizeRawPageNumbers(question.raw_page_numbers, pageCount);

    if (
      !isPositiveInteger(question.display_order) ||
      displayOrders.has(question.display_order) ||
      !questionNumber ||
      !normalizedQuestionNumber ||
      questionNumbers.has(normalizedQuestionNumber) ||
      !questionText ||
      !isPositiveInteger(question.max_marks) ||
      rawPageNumbers.length === 0
    ) {
      await recordInvalidOutput(deps, aiCall, "QUESTION_EXTRACTION_INVALID_OUTPUT");
    }

    displayOrders.add(question.display_order);
    questionNumbers.add(normalizedQuestionNumber);
    normalizedQuestions.push({
      display_order: question.display_order,
      question_number: questionNumber,
      question_text: questionText,
      max_marks: question.max_marks,
      raw_page_numbers: rawPageNumbers,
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
    | "MARK_SCHEME_EXTRACTION_INVALID_OUTPUT",
): Promise<MaterialExtractionAiCall> {
  if (
    !isRecord(aiCall) ||
    aiCall.feature !== "paper_structure_extraction" ||
    aiCall.operation !== operation ||
    !trimmedString(aiCall.provider) ||
    !trimmedString(aiCall.model_id) ||
    !AI_CALL_STATUSES.has(aiCall.status as MaterialExtractionAiCallStatus) ||
    !isNonNegativeInteger(aiCall.image_count) ||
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
    image_count: aiCall.image_count,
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
    image_count: isNonNegativeInteger(record.image_count) ? record.image_count : 0,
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

function trimmedString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isPositiveInteger(value: unknown): value is number {
  return Number.isInteger(value) && typeof value === "number" && value > 0;
}

function isNonNegativeInteger(value: unknown): value is number {
  return Number.isInteger(value) && typeof value === "number" && value >= 0;
}

function isOptionalNonNegativeInteger(value: unknown): boolean {
  return value === undefined || isNonNegativeInteger(value);
}

function optionalNonNegativeInteger(value: unknown): number | undefined {
  return isNonNegativeInteger(value) ? value : undefined;
}
