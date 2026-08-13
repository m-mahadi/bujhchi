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
    // Paper identity read INDEPENDENTLY from each document's own header (e.g.
    // "9709/12/M/J/23"). Used to detect a mark scheme that belongs to a
    // different paper than the question paper.
    qp_paper_code: { type: "STRING" },
    ms_paper_code: { type: "STRING" },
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
          // True only when the MARK SCHEME genuinely contains marking guidance
          // for THIS question; false when no matching guidance was found.
          mark_scheme_found: { type: "BOOLEAN" },
        },
        required: [
          "question_number",
          "question_text",
          "max_marks",
          "page_numbers",
          "mark_scheme_text",
          "mark_scheme_found",
        ],
      },
    },
  },
  required: ["qp_paper_code", "ms_paper_code", "questions"],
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
  /** Did the mark scheme actually contain guidance for this question? */
  mark_scheme_found: boolean;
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
  /** Paper code printed on the QUESTION PAPER itself ("" if none found). */
  qp_paper_code: string;
  /** Paper code printed on the MARK SCHEME itself ("" if none found). */
  ms_paper_code: string;
  provider: string;
  model: string;
  latency_ms: number;
}

const SYSTEM_PROMPT = [
  "You are a meticulous parser of O/A-Level exam papers.",
  "You are given two PDFs that are SUPPOSED to be a QUESTION PAPER and its MARK SCHEME,",
  "but they may NOT actually correspond — a teacher can upload a mismatched pair.",
  "Do not assume they match. Read each document on its own terms.",
  "Return every top-level question on the question paper.",
  "A top-level question is numbered 1, 2, 3, ...; its sub-parts (a), (b), (i), (ii) are NEVER separate entries.",
  "Transcribe verbatim — do not summarise, answer, or invent content.",
].join(" ");

const INSTRUCTION = [
  "Return ONLY JSON of the form:",
  '{"qp_paper_code":"9709/12/M/J/23","ms_paper_code":"9709/12/M/J/23","questions":[{"question_number":"1","question_text":"...","max_marks":5,"page_numbers":[2,3],"mark_scheme_text":"...","mark_scheme_found":true}]}',
  "Rules:",
  "- qp_paper_code: the paper/syllabus/component code printed on the QUESTION PAPER's own pages (e.g. '9709/12/M/J/23'). Read it ONLY from the question paper. Empty string if none is printed.",
  "- ms_paper_code: the paper/syllabus/component code printed on the MARK SCHEME's own pages. Read it ONLY from the mark scheme. Empty string if none is printed. Do NOT copy the question paper's code.",
  "- One entry per top-level question (e.g. 1, 2, 3); fold ALL sub-parts (a),(b),(i),(ii) into that entry's question_text, keeping their labels inline.",
  '- WRONG: two entries with question_number "3(a)" and "3(b)". RIGHT: one entry with question_number "3" whose question_text contains "(a) ..." and "(b) ..." and whose max_marks is the total of all parts.',
  "- question_number must be the bare top-level number only: \"3\", never \"3(a)\" or \"3a\".",
  "- question_text: the full question wording from the QUESTION PAPER, verbatim, including any shared stem, figures' captions, and source text the student must read.",
  "- max_marks: the integer total marks for the whole question.",
  "- page_numbers: the 1-based PDF page number(s) of the QUESTION PAPER where this question appears.",
  "- mark_scheme_text: the matching marking guidance for this question copied verbatim from the MARK SCHEME (never from the question paper).",
  "- mark_scheme_found: true ONLY if the MARK SCHEME genuinely contains marking guidance for THIS specific question; false if the mark scheme has nothing for it (e.g. it is a different paper). Be honest — do not set true to fill the gap.",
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
  mark_scheme_found?: unknown;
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

interface ParsedExtraction {
  questions: ExtractedPaperQuestion[];
  qpPaperCode: string;
  msPaperCode: string;
}

function parseExtraction(text: string): ParsedExtraction {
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

  const root = (payload && typeof payload === "object" ? payload : {}) as {
    qp_paper_code?: unknown;
    ms_paper_code?: unknown;
  };

  const questions: ExtractedPaperQuestion[] = [];
  rawQuestions.forEach((item, index) => {
    const raw = (item ?? {}) as RawExtractedQuestion;
    const questionText = String(raw.question_text ?? "").trim();
    const questionNumber = String(raw.question_number ?? "").trim();
    if (questionText.length === 0 && questionNumber.length === 0) {
      return;
    }
    const markSchemeText = String(raw.mark_scheme_text ?? "").trim();
    questions.push({
      display_order: index + 1,
      question_number: questionNumber || String(index + 1),
      question_text: questionText,
      max_marks: coerceMaxMarks(raw.max_marks),
      mark_scheme_text: markSchemeText,
      // Trust an explicit false from the model; otherwise infer from presence of
      // mark scheme text (older responses without the field still behave sanely).
      mark_scheme_found:
        raw.mark_scheme_found === false ? false : markSchemeText.length > 0,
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

  return {
    questions: mergeSubpartEntries(questions),
    qpPaperCode: String(root.qp_paper_code ?? "").trim(),
    msPaperCode: String(root.ms_paper_code ?? "").trim(),
  };
}

/** "3(a)(i)" / "3 (a)" / "3a" / "Q3b" -> { top: "3", label: "(a)(i)" }; null when no leading number. */
function splitQuestionLabel(questionNumber: string): { top: string; label: string } | null {
  const match = questionNumber.trim().match(/^(?:Q(?:uestion)?\s*)?(\d+)\s*(.*)$/i);
  if (!match?.[1]) return null;
  const rest = (match[2] ?? "").trim();
  if (!rest) return { top: match[1], label: "" };
  // Accept only sub-part shapes: (a), (a)(i), a, a(i), (ii). Anything else
  // (e.g. "3 continued" or a decimal like "3.2" paper style) is left alone.
  if (!/^[.\s]*\(?[a-z]{1,4}\)?(?:\s*\([a-z]{1,4}\))*$/i.test(rest)) return null;
  const label = rest
    .replace(/^[.\s]+/, "")
    .replace(/^\(?([a-z]{1,4})\)?/i, "($1)")
    .replace(/\s+/g, "");
  return { top: match[1], label };
}

/**
 * Deterministic guard against the model emitting sub-parts as separate entries
 * despite the prompt: entries sharing the same leading top-level number are
 * folded into one question. Texts are concatenated (keeping sub-part labels),
 * marks are summed, pages are unioned. A response that is already one entry per
 * top-level question passes through unchanged.
 */
export function mergeSubpartEntries(
  questions: ExtractedPaperQuestion[],
): ExtractedPaperQuestion[] {
  const byTop = new Map<string, ExtractedPaperQuestion>();
  const order: string[] = [];

  for (const question of questions) {
    const split = splitQuestionLabel(question.question_number);
    const key = split ? split.top : question.question_number;
    const labelledText =
      split && split.label && question.question_text
        ? `${split.label} ${question.question_text}`
        : question.question_text;
    const labelledMs =
      split && split.label && question.mark_scheme_text
        ? `${split.label} ${question.mark_scheme_text}`
        : question.mark_scheme_text;

    const existing = byTop.get(key);
    if (!existing) {
      byTop.set(key, {
        ...question,
        question_number: key,
        question_text: labelledText,
        mark_scheme_text: labelledMs,
      });
      order.push(key);
      continue;
    }

    existing.question_text = [existing.question_text, labelledText]
      .filter((t) => t.length > 0)
      .join("\n\n");
    existing.mark_scheme_text = [existing.mark_scheme_text, labelledMs]
      .filter((t) => t.length > 0)
      .join("\n\n");
    existing.max_marks += question.max_marks;
    existing.mark_scheme_found = existing.mark_scheme_found || question.mark_scheme_found;
    existing.context_page_numbers = Array.from(
      new Set([...existing.context_page_numbers, ...question.context_page_numbers]),
    ).sort((a, b) => a - b);
  }

  return order.map((key, index) => {
    const merged = byTop.get(key)!;
    merged.display_order = index + 1;
    return merged;
  });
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
  const parsed = parseExtraction(result.text);

  return {
    questions: parsed.questions,
    qp_paper_code: parsed.qpPaperCode,
    ms_paper_code: parsed.msPaperCode,
    provider: result.provider,
    model: result.model,
    latency_ms: result.latency_ms,
  };
}
