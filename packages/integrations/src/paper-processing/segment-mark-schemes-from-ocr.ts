import type {
  ExtractedMarkSchemeDraft,
  ExtractedQuestionDraft,
  MaterialOcrPage,
} from "../../../domain/src/assignments/index";

export const SEGMENT_MARK_SCHEMES_FROM_OCR_VERSION = "segment-mark-schemes-from-ocr-v1";

const QUESTION_BOUNDARY =
  /^(?:\*\*)?(?:Question\s+)?(\d+(?:\s*\([a-z]\))?(?:\([ivx]+\))?)\s*(?:\*\*)?/i;

export interface SegmentMarkSchemesFromOcrInput {
  pages: MaterialOcrPage[];
  questions: ExtractedQuestionDraft[];
}

export interface SegmentMarkSchemesFromOcrResult {
  mark_schemes: ExtractedMarkSchemeDraft[];
  needs_review: boolean;
}

export function segmentMarkSchemesFromOcr(
  input: SegmentMarkSchemesFromOcrInput,
): SegmentMarkSchemesFromOcrResult {
  const lines = flattenOcrPages(input.pages);
  const blocks = splitMarkSchemeBlocks(lines);
  let needsReview = false;

  const markSchemes = input.questions.map((question) => {
    const normalizedTarget = normalizeQuestionNumber(question.question_number);
    const block =
      blocks.find((candidate) => normalizeQuestionNumber(candidate.questionNumber) === normalizedTarget) ??
      blocks.find((candidate) => candidate.questionNumber.startsWith(normalizedTarget));

    if (!block || !block.text.trim()) {
      needsReview = true;
      return {
        question_number: question.question_number,
        mark_scheme_text: "Mark scheme not found in OCR output.",
        needs_review: true,
      };
    }

    return {
      question_number: question.question_number,
      mark_scheme_text: block.text.trim(),
      ...(block.needsReview ? { needs_review: true } : {}),
    };
  });

  return { mark_schemes: markSchemes, needs_review: needsReview };
}

interface MarkSchemeBlock {
  questionNumber: string;
  text: string;
  needsReview: boolean;
}

interface AnnotatedLine {
  text: string;
}

function flattenOcrPages(pages: MaterialOcrPage[]): AnnotatedLine[] {
  const lines: AnnotatedLine[] = [];
  for (const page of pages) {
    for (const line of page.markdown.replace(/\r\n/g, "\n").split("\n")) {
      const trimmed = line.trim();
      if (trimmed) lines.push({ text: trimmed });
    }
  }
  return lines;
}

function splitMarkSchemeBlocks(lines: AnnotatedLine[]): MarkSchemeBlock[] {
  const blocks: MarkSchemeBlock[] = [];
  let current: MarkSchemeBlock | null = null;

  for (const line of lines) {
    const match = line.text.match(QUESTION_BOUNDARY);
    if (match) {
      if (current) blocks.push(current);
      current = {
        questionNumber: normalizeQuestionLabel(match[1] ?? line.text),
        text: line.text.slice(match[0].length).trim(),
        needsReview: false,
      };
      continue;
    }

    if (current) {
      current.text = current.text ? `${current.text}\n${line.text}` : line.text;
    }
  }

  if (current) blocks.push(current);
  return blocks;
}

function normalizeQuestionLabel(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

function normalizeQuestionNumber(questionNumber: string): string {
  return questionNumber.trim().toLowerCase().replace(/\s+/g, "");
}
