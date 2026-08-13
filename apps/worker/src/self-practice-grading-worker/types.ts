import { ACTIVE_PROMPT_VERSION } from "@bujhchi/grading";
import type { Grader } from "@bujhchi/types";

import type { AnswerImageFetcher } from "../grading-worker/types.js";
import type { ServiceClient } from "../lib/supabase.js";

export const SELF_PRACTICE_GRADING_JOBS_QUEUE = "self_practice_grading_jobs";
export const SELF_PRACTICE_GRADING_DEAD_LETTERS_QUEUE =
  "self_practice_grading_jobs_dead_letters";
export const VT = 300;
export const MAX_READ_CT = 3;
export const MAX_MESSAGES_PER_RUN = 1000;
export const SELF_PRACTICE_GRADING_PROMPT_VERSION = ACTIVE_PROMPT_VERSION;
export const SELF_PRACTICE_GRADING_MODEL_ID = "fake-grade";

export interface SelfPracticeGradingWorkerDeps {
  supabase: ServiceClient;
  grader: Grader;
  imageFetcher: AnswerImageFetcher;
  /** Real-grading model id (gemini-3.1-flash-lite). Falls back to the fake label. */
  modelId?: string;
}

export interface SelfPracticeGradingJobPayload {
  self_practice_session_id: string;
  self_practice_answer_id: string;
  answer_upload_id: string;
  student_id?: string | null;
}

export type SelfPracticeGradingFailureCode =
  | "MALFORMED_JOB"
  | "SELF_PRACTICE_QUESTION_NOT_FOUND"
  | "IMAGE_FETCH_FAILED"
  | "GRADER_UNAVAILABLE"
  | "INVALID_GRADE_OUTCOME"
  | "SELF_PRACTICE_UPLOAD_NOT_FOUND"
  | "TRANSIENT_DB_ERROR"
  | "COMPLETE_FAILED";

export interface SelfPracticeGradingWorkerSuccess {
  kind: "success";
  outcome: "graded_written" | "failure_recorded" | "already_completed" | "not_actionable";
  answer_upload_id: string;
}

export interface SelfPracticeGradingWorkerFailure {
  kind: "failure";
  code: SelfPracticeGradingFailureCode;
  retryable: boolean;
  answer_upload_id: string | null;
  message?: string;
}

export type SelfPracticeGradingWorkerResult =
  | SelfPracticeGradingWorkerSuccess
  | SelfPracticeGradingWorkerFailure;

export interface SelfPracticeGradingRunOnceSummary {
  messages_read: number;
  messages_acked: number;
  messages_failed: number;
  messages_dead_lettered: number;
}
