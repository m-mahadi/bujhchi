import type { ExtractedQuestionDraft, MaterialOcrPage } from "../../../domain/src/assignments/index";

export const SEGMENT_QUESTIONS_FROM_OCR_VERSION = "segment-questions-from-ocr-v1";

const QUESTION_BOUNDARY =
  /^(?:\*\*)?(?:Question\s+)?(\d+(?:\s*\([a-z]\))?(?:\([ivx]+\))?)\s*(?:\*\*)?(?:\s*\((\d+)\s*marks?\))?/i;

const MARKS_IN_LINE = /\((\d+)\s*marks?\)/i;

const STIMULUS_HEADING = /^(?:#{1,4}\s*)?(Text\s+(?:One|Two|Three|\d+)|Source\s+(?:A|B|Material)|Reading\s+passage)/i;

const BOILERPLATE_LINE =
  /^(Turn over|Pearson|Instructions|Answer\s+ALL|Write your answers|DO NOT WRITE|Section\s+[A-Z]|©|\*+\s*)/i;

export interface SegmentQuestionsFromOcrInput {
  pages: MaterialOcrPage[];
}

export interface SegmentQuestionsFromOcrResult {
  questions: ExtractedQuestionDraft[];
  needs_review: boolean;
}

interface AnnotatedLine {
  text: string;
  pageNumber: number;
}

interface QuestionBlock {
  questionNumber: string;
  maxMarks: number | null;
  lines: AnnotatedLine[];
  startIndex: number;
}

export function segmentQuestionsFromOcr(
  input: SegmentQuestionsFromOcrInput,
): SegmentQuestionsFromOcrResult {
  const annotatedLines = flattenOcrPages(input.pages);
  if (annotatedLines.length === 0) {
    return { questions: [], needs_review: true };
  }

  const blocks = splitQuestionBlocks(annotatedLines);
  if (blocks.length === 0) {
    return { questions: [], needs_review: true };
  }

  let needsReview = false;
  const questions: ExtractedQuestionDraft[] = blocks.map((block, index) => {
    const contextLines = collectContextLines(annotatedLines, block.startIndex);
    const contextText = joinLines(contextLines);
    const questionText = joinLines(block.lines.map((line) => line.text));

    let questionNeedsReview = false;
    let maxMarks = block.maxMarks;
    if (maxMarks === null) {
      maxMarks = inferMarksFromText(questionText);
    }
    if (maxMarks === null) {
      maxMarks = 1;
      questionNeedsReview = true;
      needsReview = true;
    }

    if (!contextText && looksLikeContextDependentQuestion(questionText)) {
      questionNeedsReview = true;
      needsReview = true;
    }

    const rawPageNumbers = uniqueSortedPageNumbers([
      ...contextLines.map((line) => line.pageNumber),
      ...block.lines.map((line) => line.pageNumber),
    ]);

    return {
      display_order: index + 1,
      question_number: block.questionNumber,
      ...(contextText ? { context_text: contextText } : {}),
      question_text: questionText,
      max_marks: maxMarks,
      raw_page_numbers: rawPageNumbers,
      ...(questionNeedsReview ? { needs_review: true } : {}),
    };
  });

  return { questions, needs_review: needsReview };
}

function flattenOcrPages(pages: MaterialOcrPage[]): AnnotatedLine[] {
  const lines: AnnotatedLine[] = [];
  for (const page of pages) {
    const pageLines = page.markdown.replace(/\r\n/g, "\n").split("\n");
    for (const line of pageLines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      lines.push({ text: trimmed, pageNumber: page.source_pdf_page_number });
    }
  }
  return lines;
}

function splitQuestionBlocks(lines: AnnotatedLine[]): QuestionBlock[] {
  const blocks: QuestionBlock[] = [];
  let current: QuestionBlock | null = null;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!line) continue;
    const match = line.text.match(QUESTION_BOUNDARY);
    if (!match) continue;

    if (current) {
      blocks.push(current);
    }

    const questionNumber = normalizeQuestionLabel(match[1] ?? line.text);
    const explicitMarks = match[2] ? Number.parseInt(match[2], 10) : null;
    const remainder = line.text.slice(match[0].length).trim();

    current = {
      questionNumber,
      maxMarks: explicitMarks,
      lines: remainder ? [{ text: remainder, pageNumber: line.pageNumber }] : [],
      startIndex: index,
    };
  }

  if (current) {
    blocks.push(current);
  }

  for (let blockIndex = 0; blockIndex < blocks.length; blockIndex += 1) {
    const block = blocks[blockIndex];
    if (!block) continue;
    const nextStart = blocks[blockIndex + 1]?.startIndex ?? lines.length;
    for (let index = block.startIndex + 1; index < nextStart; index += 1) {
      const line = lines[index];
      if (!line) continue;
      if (QUESTION_BOUNDARY.test(line.text)) continue;
      block.lines.push(line);
    }
  }

  return blocks;
}

function collectContextLines(lines: AnnotatedLine[], questionStartIndex: number): AnnotatedLine[] {
  const previousQuestionStart = findPreviousQuestionStart(lines, questionStartIndex);
  const contextLines: AnnotatedLine[] = [];

  for (let index = previousQuestionStart; index < questionStartIndex; index += 1) {
    const line = lines[index];
    if (!line) continue;
    if (QUESTION_BOUNDARY.test(line.text)) continue;
    if (BOILERPLATE_LINE.test(line.text)) continue;
    contextLines.push(line);
  }

  if (contextLines.length === 0) {
    return collectStimulusWindow(lines, questionStartIndex);
  }

  const stimulusStart = contextLines.findIndex((line) => STIMULUS_HEADING.test(line.text));
  if (stimulusStart >= 0) {
    return contextLines.slice(stimulusStart);
  }

  return contextLines;
}

function collectStimulusWindow(lines: AnnotatedLine[], questionStartIndex: number): AnnotatedLine[] {
  let stimulusStart = -1;
  for (let index = questionStartIndex - 1; index >= 0; index -= 1) {
    const line = lines[index];
    if (!line) continue;
    if (STIMULUS_HEADING.test(line.text)) {
      stimulusStart = index;
      break;
    }
    if (QUESTION_BOUNDARY.test(line.text)) {
      break;
    }
  }

  if (stimulusStart < 0) {
    return [];
  }

  const window: AnnotatedLine[] = [];
  for (let index = stimulusStart; index < questionStartIndex; index += 1) {
    const line = lines[index];
    if (!line) continue;
    if (BOILERPLATE_LINE.test(line.text)) continue;
    window.push(line);
  }
  return window;
}

function findPreviousQuestionStart(lines: AnnotatedLine[], questionStartIndex: number): number {
  for (let index = questionStartIndex - 1; index >= 0; index -= 1) {
    const line = lines[index];
    if (line && QUESTION_BOUNDARY.test(line.text)) {
      return index + 1;
    }
  }
  return 0;
}

function inferMarksFromText(text: string): number | null {
  const match = text.match(MARKS_IN_LINE);
  if (!match) return null;
  const marksText = match[1];
  if (!marksText) return null;
  const marks = Number.parseInt(marksText, 10);
  return Number.isFinite(marks) && marks > 0 ? marks : null;
}

function looksLikeContextDependentQuestion(questionText: string): boolean {
  return /(?:in\s+'[^']+'|from\s+(?:Text|Source)\s+(?:One|Two|A|B))/i.test(questionText);
}

function normalizeQuestionLabel(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

function joinLines(lines: AnnotatedLine[] | string[]): string {
  if (lines.length === 0) return "";
  if (typeof lines[0] === "string") {
    return (lines as string[]).join("\n").trim();
  }
  return (lines as AnnotatedLine[]).map((line) => line.text).join("\n").trim();
}

function uniqueSortedPageNumbers(pageNumbers: number[]): number[] {
  return [...new Set(pageNumbers)].sort((a, b) => a - b);
}
