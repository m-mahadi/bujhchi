import type {
  PaperMatchReview,
  QuestionReviewItem,
  QuestionReviewResponse,
} from "@bujhchi/contracts";

import type { OwnedAssignmentRow } from "./assignment-ownership";

type DraftQuestion = {
  display_order?: number;
  question_number?: string;
  question_text?: string;
  max_marks?: number;
  mark_scheme_text?: string;
  context_page_numbers?: number[];
  context_regions?: unknown[];
  context_document?: { storage_path?: string };
};

function normalizeDraftQuestions(draft: unknown): DraftQuestion[] {
  if (!draft || typeof draft !== "object") {
    return [];
  }

  const questions = (draft as { questions?: unknown }).questions;
  if (!Array.isArray(questions)) {
    return [];
  }

  return questions as DraftQuestion[];
}

function normalizeMatchAssessment(draft: unknown): PaperMatchReview | null {
  if (!draft || typeof draft !== "object") {
    return null;
  }
  const raw = (draft as { match_assessment?: unknown }).match_assessment;
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const m = raw as Partial<PaperMatchReview>;
  if (m.status !== "ok" && m.status !== "needs_review") {
    return null;
  }
  return {
    status: m.status,
    reason: typeof m.reason === "string" ? m.reason : "",
    qp_paper_code: typeof m.qp_paper_code === "string" ? m.qp_paper_code : "",
    ms_paper_code: typeof m.ms_paper_code === "string" ? m.ms_paper_code : "",
    unmatched_question_count:
      typeof m.unmatched_question_count === "number" ? m.unmatched_question_count : 0,
    total_question_count:
      typeof m.total_question_count === "number" ? m.total_question_count : 0,
  };
}

export function buildQuestionReviewResponse(
  assignment: OwnedAssignmentRow,
): QuestionReviewResponse {
  const draftQuestions = normalizeDraftQuestions(assignment.draft_extraction);

  const questions: QuestionReviewItem[] = draftQuestions.map((question, index) => ({
    display_order:
      typeof question.display_order === "number" && question.display_order > 0
        ? question.display_order
        : index + 1,
    question_number: String(question.question_number ?? "").trim(),
    question_text: String(question.question_text ?? "").trim(),
    max_marks:
      typeof question.max_marks === "number" && question.max_marks > 0 ? question.max_marks : 1,
    mark_scheme_text: String(question.mark_scheme_text ?? "").trim(),
    is_selected: true,
    context_page_numbers: Array.isArray(question.context_page_numbers)
      ? question.context_page_numbers.filter((page) => typeof page === "number")
      : [],
    context_regions: Array.isArray(question.context_regions) ? question.context_regions : [],
    context_document_storage_path:
      typeof question.context_document?.storage_path === "string"
        ? question.context_document.storage_path
        : null,
  }));

  return {
    assignment_id: assignment.id,
    title: assignment.title,
    extraction_status: assignment.extraction_status,
    status: assignment.status,
    questions,
    match_assessment: normalizeMatchAssessment(assignment.draft_extraction),
  };
}
