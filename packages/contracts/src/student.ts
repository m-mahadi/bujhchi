import type { AnswerAnnotation } from "./grading";

// Student-facing sanitized delivery read contracts (Block 23).
//
// These are RESPONSE shapes only: the student dashboard and question view are
// GET endpoints with no request body. The student never sees mark scheme text,
// so it is absent from every shape here by construction.

export interface StudentDeliveryListItem {
  delivery_id: string;
  assignment_title: string;
  batch_name: string;
  deadline: string; // ISO 8601 UTC
  submission_status: string; // submissions.status for the requesting student
  question_count: number;
  total_max_marks: number;
}

export interface StudentDeliveryListResponse {
  deliveries: StudentDeliveryListItem[];
}

export interface StudentDeliveryQuestion {
  display_order: number;
  question_number: string;
  question_text: string;
  max_marks: number;
  has_diagram: boolean;
  question_pdf_path: string | null;
  /**
   * The student's own answer slot for this question (created at deliver time).
   * The device uploads answer pages against this id via `/uploads/initiate`.
   */
  submission_answer_id: string;
  /** submission_answers.status: not_started | uploaded | blank | graded | ... */
  answer_status: string;
  /**
   * Released marks/feedback. Populated only once the parent submission is
   * `results_ready` AND the grade is released. Always student-safe — the
   * mark scheme and teacher-only feedback are never included by construction.
   */
  awarded_marks: number | null;
    student_feedback: string | null;
    tags: string[];
    /** Teacher-applied rubric lines, exposed only after manual grades are released. */
    applied_rubric_items: Array<{ label: string; points: number }>;
    /** Teacher-drawn overlays, exposed only after manual grades are released. */
  annotations: AnswerAnnotation[];
  /** Evidence image ids needed to render released overlays. */
  answer_image_ids: string[];
  response_type: "file_upload" | "mcq" | "free_response";
  online_options: string[];
  online_response: { selected_choice?: string; text?: string } | null;
}

export interface StudentDeliveryDetailResponse {
  delivery_id: string;
  assignment_title: string;
  batch_name: string;
  deadline: string; // ISO 8601 UTC
  /** The student's submission for this delivery; submit/reopen key off this id. */
  submission_id: string;
  submission_status: string;
  /** True once marks + student feedback are released for this submission. */
  results_released: boolean;
  question_count: number;
  total_max_marks: number;
  /** Sum of awarded marks, present only once results are released. */
  awarded_total: number | null;
  questions: StudentDeliveryQuestion[];
}

export interface StudentQuestionPdfResponse {
  signed_url: string;
  expires_in_seconds: number;
}
