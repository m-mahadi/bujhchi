import type { GradingContext } from "@bujhchi/types";

import { createVertexGeminiProvider, type GradingProvider } from "./provider";
import type { ProviderMessage } from "./types";

/**
 * Default OCR/extraction model. Cheap multimodal model used ONCE per assignment
 * to read the question paper + mark scheme PDFs into structured text. Grading
 * (a separate, more capable model) then runs per answer on that text plus only
 * the student's answer image — so the QP/MS pictures are never re-sent at grade
 * time. Env-overridable so the model can be bumped without a code change.
 */
export const PAPER_EXTRACTION_MODEL =
  process.env.GEMINI_EXTRACTION_MODEL ?? "gemini-2.5-flash-lite";

/**
 * Output budget = the model's max. Vertex accepts maxOutputTokens in [1, 65536)
 * — i.e. 65535 is the ceiling (65536 is rejected with INVALID_ARGUMENT). Math/
 * structured content is token-dense (~1.3 chars/token), so a full paper +
 * verbatim mark scheme can exceed a smaller budget and truncate the JSON.
 */
const EXTRACTION_MAX_OUTPUT_TOKENS = 65_535;

/** A full paper transcription can take minutes; allow well beyond the 120s grade default. */
const EXTRACTION_TIMEOUT_MS = 300_000;

/**
 * Gemini responseSchema (OpenAPI subset) constraining the model to emit strictly
 * valid JSON. Without this, verbatim math/source text (unescaped quotes, LaTeX,
 * primes) routinely breaks JSON.parse. uppercase types are the Vertex convention.
 */
const EXTRACTION_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    questions: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          question_number: { type: "STRING" },
          question_text: { type: "STRING" },
          max_marks: { type: "INTEGER" },
          page_numbers: { type: "ARRAY", items: { type: "INTEGER" } },
          mark_scheme_text: { type: "STRING" },
        },
        required: [
          "question_number",
          "question_text",
          "max_marks",
          "page_numbers",
          "mark_scheme_text",
        ],
      },
    },
  },
  required: ["questions"],
} as const;

export class PaperExtractionError extends Error {
  readonly code: "EXTRACTION_EMPTY" | "EXTRACTION_PARSE_FAILED";
  constructor(code: PaperExtractionError["code"], message: string) {
    super(message);
    this.code = code;
    this.name = "PaperExtractionError";
  }
}

/**
 * One extracted question, shaped to match `assignments.draft_extraction.questions`
 * so the existing teacher review surface consumes it without remapping. Regions
 * are page-level only (`context_page_numbers`); pixel clip boxes are not produced
 * by this OCR path, so `context_regions` is always empty.
 */
export interface ExtractedPaperQuestion {
  display_order: number;
  question_number: string;
  question_text: string;
  max_marks: number;
  mark_scheme_text: string;
  context_page_numbers: number[];
  context_regions: never[];
}

export interface ExtractQuestionsInput {
  questionPaperPdf: Uint8Array;
  markSchemePdf: Uint8Array;
  /** Override the OCR model. Defaults to PAPER_EXTRACTION_MODEL. */
  modelId?: string;
  /** Injected for tests; defaults to the real Vertex Gemini provider. */
  provider?: GradingProvider;
  /**
   * Only extract the first N top-level questions. Used by self-practice trials
   * (which keep just the first 2) to cut model output — and so latency —
   * dramatically instead of transcribing the whole paper.
   */
  maxQuestions?: number;
}

export interface ExtractQuestionsResult {
  questions: ExtractedPaperQuestion[];
  provider: string;
  model: string;
  latency_ms: number;
}

const SYSTEM_PROMPT = [
  "You are a meticulous parser of O/A-Level exam papers.",
  "You are given two PDFs: a QUESTION PAPER and its matching MARK SCHEME.",
  "Read both and return every top-level question on the question paper.",
  "Transcribe verbatim — do not summarise, answer, or invent content.",
].join(" ");

const INSTRUCTION = [
  "Return ONLY JSON of the form:",
  '{"questions":[{"question_number":"1","question_text":"...","max_marks":5,"page_numbers":[2,3],"mark_scheme_text":"..."}]}',
  "Rules:",
  "- One entry per top-level question (e.g. 1, 2, 3); fold sub-parts (a),(b),(i) into that entry's question_text.",
  "- question_text: the full question wording from the QUESTION PAPER, verbatim, including any shared stem, figures' captions, and source text the student must read.",
  "- max_marks: the integer total marks for the whole question.",
  "- page_numbers: the 1-based PDF page number(s) of the QUESTION PAPER where this question appears.",
  "- mark_scheme_text: the matching marking guidance for this question copied verbatim from the MARK SCHEME (never from the question paper).",
  "- If a value is genuinely absent, use an empty string or empty array; never guess.",
].join("\n");

function buildExtractionMessages(
  questionPaperPdf: Uint8Array,
  markSchemePdf: Uint8Array,
  maxQuestions?: number,
): ProviderMessage[] {
  const instruction =
    maxQuestions && maxQuestions > 0
      ? `${INSTRUCTION}\n- IMPORTANT: extract ONLY the first ${maxQuestions} top-level questions (in paper order). Ignore all later questions.`
      : INSTRUCTION;
  return [
    { role: "system", parts: [{ text: SYSTEM_PROMPT }] },
    {
      role: "user",
      parts: [
        { text: instruction },
        { text: "QUESTION PAPER PDF:" },
        {
          inlineData: {
            mimeType: "application/pdf",
            data: Buffer.from(questionPaperPdf).toString("base64"),
          },
        },
        { text: "MARK SCHEME PDF (teacher-only; use for mark_scheme_text):" },
        {
          inlineData: {
            mimeType: "application/pdf",
            data: Buffer.from(markSchemePdf).toString("base64"),
          },
        },
      ],
    },
  ];
}

interface RawExtractedQuestion {
  question_number?: unknown;
  question_text?: unknown;
  max_marks?: unknown;
  page_numbers?: unknown;
  mark_scheme_text?: unknown;
}

function coercePageNumbers(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  const pages = value
    .map((page) => (typeof page === "number" ? Math.trunc(page) : Number.parseInt(String(page), 10)))
    .filter((page) => Number.isInteger(page) && page > 0);
  return Array.from(new Set(pages)).sort((a, b) => a - b);
}

function coerceMaxMarks(value: unknown): number {
  const marks = typeof value === "number" ? value : Number.parseInt(String(value ?? ""), 10);
  return Number.isInteger(marks) && marks > 0 ? marks : 1;
}

function parseExtraction(text: string): ExtractedPaperQuestion[] {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  let payload: unknown;
  try {
    payload = JSON.parse(trimmed);
  } catch (error) {
    throw new PaperExtractionError(
      "EXTRACTION_PARSE_FAILED",
      `Extraction response was not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  const rawQuestions = Array.isArray(payload)
    ? payload
    : Array.isArray((payload as { questions?: unknown })?.questions)
      ? (payload as { questions: unknown[] }).questions
      : null;

  if (!rawQuestions) {
    throw new PaperExtractionError(
      "EXTRACTION_PARSE_FAILED",
      "Extraction response had no questions array.",
    );
  }

  const questions: ExtractedPaperQuestion[] = [];
  rawQuestions.forEach((item, index) => {
    const raw = (item ?? {}) as RawExtractedQuestion;
    const questionText = String(raw.question_text ?? "").trim();
    const questionNumber = String(raw.question_number ?? "").trim();
    if (questionText.length === 0 && questionNumber.length === 0) {
      return;
    }
    questions.push({
      display_order: index + 1,
      question_number: questionNumber || String(index + 1),
      question_text: questionText,
      max_marks: coerceMaxMarks(raw.max_marks),
      mark_scheme_text: String(raw.mark_scheme_text ?? "").trim(),
      context_page_numbers: coercePageNumbers(raw.page_numbers),
      context_regions: [],
    });
  });

  if (questions.length === 0) {
    throw new PaperExtractionError(
      "EXTRACTION_EMPTY",
      "Extraction produced no usable questions.",
    );
  }

  return questions;
}

/**
 * Reads a question paper + mark scheme into structured questions using a cheap
 * multimodal Gemini model. Reuses the grading provider (same Vertex/Gemini auth),
 * so no separate OCR provider or API key is needed.
 */
export async function extractQuestionsFromPaper(
  input: ExtractQuestionsInput,
): Promise<ExtractQuestionsResult> {
  const modelId = input.modelId ?? PAPER_EXTRACTION_MODEL;
  const provider =
    input.provider ??
    createVertexGeminiProvider({
      defaultModel: modelId,
      fallbackModel: modelId,
      maxOutputTokens: EXTRACTION_MAX_OUTPUT_TOKENS,
      // Transcribing a full paper + mark scheme can generate tens of thousands of
      // tokens, which exceeds the 120s grading default. Allow up to 5 minutes.
      timeoutMs: EXTRACTION_TIMEOUT_MS,
    });

  const messages = buildExtractionMessages(
    input.questionPaperPdf,
    input.markSchemePdf,
    input.maxQuestions,
  );
  const ctx: GradingContext = {
    question_text: "",
    question_max_marks: 0,
    mark_scheme_text: "",
    answer_images: [],
    prompt_version: "paper-extraction-v1",
    model_id: modelId,
  };

  const result = await provider.generate(ctx, messages, {
    responseSchema: EXTRACTION_RESPONSE_SCHEMA,
    maxOutputTokens: EXTRACTION_MAX_OUTPUT_TOKENS,
  });
  const questions = parseExtraction(result.text);

  return {
    questions,
    provider: result.provider,
    model: result.model,
    latency_ms: result.latency_ms,
  };
}
