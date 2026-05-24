import { getSubjectProfile } from "./profiles.js";
import type { MarkSchemeItem, MarkingMode, OcrDocument, QuestionItem, SubjectProfileId } from "./types.js";

export const PAPER_SEGMENTATION_VERSION = "paper-segmentation.v0.1";

const questionStartPattern = /(?:^|\n)\s*(?:question\s*)?(\d{1,2})(?:\s*\([a-z]\))?[\).\s:-]/gi;

export function segmentQuestionPaper(ocr: OcrDocument, subjectProfile: SubjectProfileId): QuestionItem[] {
  const profile = getSubjectProfile(subjectProfile);
  const combined = ocr.pages.map((page) => `\n[page ${page.pageNumber}]\n${page.markdown || page.text || ""}`).join("\n");
  const detectedNumbers = Array.from(new Set(Array.from(combined.matchAll(questionStartPattern)).map((match) => match[1]).filter(isString)));
  const numbers = detectedNumbers.length > 0 ? detectedNumbers.slice(0, 40) : defaultQuestionNumbers(profile.totalMarks);

  return numbers.map((questionNumber, index) => {
    const selectedPage = ocr.pages[Math.min(index, ocr.pages.length - 1)]?.pageNumber ?? 1;
    const mode = inferQuestionMarkingMode(subjectProfile, questionNumber);
    const confidence = detectedNumbers.length > 0 ? 0.72 : 0.38;
    const ambiguityFlags = detectedNumbers.length > 0 ? [] : ["question_numbers_not_detected_from_ocr", "manual_review_recommended"];

    return {
      id: `q-${questionNumber}`,
      questionNumber,
      label: `Question ${questionNumber}`,
      sourceFileHash: ocr.fileHash,
      selectedPages: [selectedPage],
      extractedText: extractWindow(combined, questionNumber, selectedPage),
      markingMode: mode,
      confidence,
      ambiguityFlags
    };
  });
}

export function segmentMarkScheme(ocr: OcrDocument, subjectProfile: SubjectProfileId): MarkSchemeItem[] {
  const combined = ocr.pages.map((page) => `\n[page ${page.pageNumber}]\n${page.markdown || page.text || ""}`).join("\n");
  const detectedNumbers = Array.from(new Set(Array.from(combined.matchAll(questionStartPattern)).map((match) => match[1]).filter(isString)));
  const fallbackCount = Math.min(defaultQuestionNumbers(getSubjectProfile(subjectProfile).totalMarks).length, 20);
  const numbers = detectedNumbers.length > 0 ? detectedNumbers.slice(0, 40) : defaultQuestionNumbers(fallbackCount);

  return numbers.map((questionNumber, index) => {
    const selectedPage = ocr.pages[Math.min(index, ocr.pages.length - 1)]?.pageNumber ?? 1;
    const kind = inferMarkSchemeKind(subjectProfile);
    const confidence = detectedNumbers.length > 0 ? 0.7 : 0.36;
    const ambiguityFlags = detectedNumbers.length > 0 ? [] : ["mark_scheme_items_not_detected_from_ocr", "manual_slice_correction_recommended"];

    return {
      id: `ms-${questionNumber}`,
      questionNumber,
      label: `Mark scheme ${questionNumber}`,
      sourceFileHash: ocr.fileHash,
      selectedPages: [selectedPage],
      extractedText: extractWindow(combined, questionNumber, selectedPage),
      markSchemeKind: kind,
      confidence,
      ambiguityFlags
    };
  });
}

function defaultQuestionNumbers(totalMarksOrCount: number): string[] {
  const count = totalMarksOrCount > 30 ? 20 : Math.max(5, totalMarksOrCount);
  return Array.from({ length: count }, (_, index) => String(index + 1));
}

function inferQuestionMarkingMode(subjectProfile: SubjectProfileId, questionNumber: string): MarkingMode {
  if (subjectProfile === "maths_b_4mb1_paper1" || subjectProfile === "further_pure_4pm1_paper1") return "math_method_marks";
  if (subjectProfile === "physics_4ph1_1p") return Number(questionNumber) <= 6 ? "exact_short_answer" : "science_point_marks";
  if (subjectProfile === "bangla_4ba0_paper1") return Number(questionNumber) >= 8 ? "levels_based_response" : "exact_short_answer";
  if (subjectProfile === "english_4eb1_paper1") return Number(questionNumber) >= 6 ? "levels_based_response" : "exact_short_answer";
  return "unclassified_manual_review";
}

function inferMarkSchemeKind(subjectProfile: SubjectProfileId): MarkSchemeItem["markSchemeKind"] {
  if (subjectProfile === "maths_b_4mb1_paper1" || subjectProfile === "further_pure_4pm1_paper1") return "mixed";
  if (subjectProfile === "physics_4ph1_1p") return "answers";
  return "mixed";
}

function extractWindow(text: string, questionNumber: string, selectedPage: number): string {
  const labelPattern = new RegExp(`(?:question\\s*)?${questionNumber}[\\).\\s:-]`, "i");
  const match = labelPattern.exec(text);
  if (!match) return `[page ${selectedPage}] OCR text needs manual slice review.`;
  return text.slice(Math.max(0, match.index - 80), Math.min(text.length, match.index + 1600)).trim();
}

function isString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}
