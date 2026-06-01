import type { QuestionReviewItem, QuestionReviewResponse } from "@bujhchi/contracts";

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
  };
}
