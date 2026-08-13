// Decide whether an uploaded mark scheme actually corresponds to its question
// paper. Pure + network-free so it is trivially unit-testable and runs the same
// in the extraction worker and any review surface. Conservative by design: it
// only flags "needs_review" on a strong signal, because a false positive makes
// the teacher override a warning (annoying), while a false negative is the bug
// we are fixing (students graded on the wrong mark scheme).

export type PaperMatchStatus = "ok" | "needs_review";

export interface PaperMatchAssessment {
  status: PaperMatchStatus;
  /** Human-readable explanation, shown to the teacher when status is needs_review. */
  reason: string;
  qp_paper_code: string;
  ms_paper_code: string;
  unmatched_question_count: number;
  total_question_count: number;
}

export interface AssessPaperMatchInput {
  qpPaperCode: string;
  msPaperCode: string;
  questions: { mark_scheme_found: boolean }[];
}

/** Collapse separators/case so "9709/12/M/J/23" === "9709 12 m j 23". */
function normalizeCode(code: string): string {
  return code.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

/** Fraction of questions with no matching mark scheme above which we flag. */
export const UNMATCHED_REVIEW_THRESHOLD = 0.5;

export function assessPaperMatch(input: AssessPaperMatchInput): PaperMatchAssessment {
  const qp = input.qpPaperCode.trim();
  const ms = input.msPaperCode.trim();
  const total = input.questions.length;
  const unmatched = input.questions.filter((q) => !q.mark_scheme_found).length;

  const base = {
    qp_paper_code: qp,
    ms_paper_code: ms,
    unmatched_question_count: unmatched,
    total_question_count: total,
  };

  // 1. Strongest signal: both documents print a paper code and they differ.
  if (qp && ms && normalizeCode(qp) !== normalizeCode(ms)) {
    return {
      ...base,
      status: "needs_review",
      reason: `The question paper is "${qp}" but the mark scheme is "${ms}" — they look like different papers.`,
    };
  }

  // 2. Coverage signal: half or more questions had no matching mark scheme.
  if (total > 0 && unmatched / total >= UNMATCHED_REVIEW_THRESHOLD) {
    return {
      ...base,
      status: "needs_review",
      reason: `${unmatched} of ${total} questions had no matching mark scheme — the mark scheme may be for a different paper.`,
    };
  }

  return { ...base, status: "ok", reason: "" };
}
