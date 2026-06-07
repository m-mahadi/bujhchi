import type { ExtractQuestionsResult } from "@bujhchi/grading";

import type { ServiceClient } from "../lib/supabase.js";

// Inlined (the worker does not depend on @bujhchi/contracts); these bucket names
// are the stable Block 19 assignment material buckets.
export const ASSIGNMENT_QP_BUCKET = "assignment-question-papers";
export const ASSIGNMENT_MS_BUCKET = "assignment-mark-schemes";

// Extraction is a slow multimodal model call (a full paper can take minutes).
// Process ONE per cycle so a slow extraction never starves grading/notification
// for the whole batch; remaining ones are picked up on later cycles.
export const MAX_ASSIGNMENTS_PER_RUN = 1;

export type AssignmentExtractFn = (input: {
  questionPaperPdf: Uint8Array;
  markSchemePdf: Uint8Array;
}) => Promise<ExtractQuestionsResult>;

export interface AssignmentExtractionDeps {
  supabase: ServiceClient;
  /** Injected for tests; run-once wires the real Gemini extractor. */
  extract: AssignmentExtractFn;
}

export interface AssignmentExtractionRunOnceSummary {
  picked: number;
  extracted: number;
  failed: number;
}
