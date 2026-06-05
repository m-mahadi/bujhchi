import type { ExtractedQuestion } from "../assignments/index";

/** Default lifetime trial entitlement: only the first two questions of a paper. */
export const TRIAL_QUESTION_LIMIT = 2;

/**
 * Student-safe question projection. Deliberately omits `mark_scheme_text` and
 * raw OCR/provider fields — those must never reach a student-readable surface.
 */
export interface SelfPracticeStudentQuestion {
  display_order: number;
  question_number: string;
  question_text: string;
  max_marks: number;
  context_document_storage_path: string | null;
  context_page_numbers: number[];
}

/** Service-only per-question mark scheme used by the Block 43 grading path. */
export interface SelfPracticeGradingQuestion {
  question_number: string;
  mark_scheme_text: string;
  max_marks: number;
}

export interface SelfPracticeSetupProjection {
  extracted_questions: SelfPracticeStudentQuestion[];
  grading_snapshot: SelfPracticeGradingQuestion[];
}

export interface BuildSelfPracticeSetupOptions {
  /** When the session is a trial, cap to the first N questions (by display order). */
  trial: boolean;
  trialLimit?: number;
}

/**
 * Split an extraction result into the student-safe questions and the
 * service-only grading snapshot, applying the trial question cap. Sorting and
 * capping are by `display_order` so the trial always exposes the first two
 * questions of the paper. Both outputs are derived from the SAME capped set so
 * a trial never stores a mark scheme for a question the student cannot reach.
 */
export function buildSelfPracticeSetup(
  questions: ExtractedQuestion[],
  options: BuildSelfPracticeSetupOptions,
): SelfPracticeSetupProjection {
  const sorted = [...questions].sort((a, b) => a.display_order - b.display_order);
  const limit = options.trial ? (options.trialLimit ?? TRIAL_QUESTION_LIMIT) : sorted.length;
  const capped = sorted.slice(0, limit);

  return {
    extracted_questions: capped.map((q) => ({
      display_order: q.display_order,
      question_number: q.question_number,
      question_text: q.question_text,
      max_marks: q.max_marks,
      context_document_storage_path: q.context_document?.storage_path ?? null,
      context_page_numbers: [...q.context_page_numbers],
    })),
    grading_snapshot: capped.map((q) => ({
      question_number: q.question_number,
      mark_scheme_text: q.mark_scheme_text,
      max_marks: q.max_marks,
    })),
  };
}
