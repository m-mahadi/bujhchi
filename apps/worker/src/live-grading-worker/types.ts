import { ACTIVE_PROMPT_VERSION } from "@bujhchi/grading";
import type { Grader } from "@bujhchi/types";

import type { AnswerImageFetcher } from "../grading-worker/types.js";
import type { ServiceClient } from "../lib/supabase.js";
import type { PushSender } from "../notification-worker/push-sender.js";

export const LIVE_GRADING_JOBS_QUEUE = "live_grading_jobs";
// One bounded grade() attempt chain stays under this (120 + 80 + 80 = 280s).
export const VT = 300;
export const MAX_READ_CT = 3;
export const MAX_MESSAGES_PER_RUN = 25;

export const LIVE_GRADING_PROMPT_VERSION = ACTIVE_PROMPT_VERSION;
export const LIVE_GRADING_FAKE_MODEL_ID = "fake-grade";

export interface LiveGradingJobPayload {
  answer_upload_id: string;
  submission_answer_id: string;
}

export interface LiveGradingWorkerDeps {
  supabase: ServiceClient;
  grader: Grader;
  imageFetcher: AnswerImageFetcher;
  pushSender?: PushSender;
  /** Real model id when USE_REAL_GRADING is on; otherwise the fake label. */
  modelId?: string;
  /** Whether a successful grade spends 1 teacher credit (real grading only). */
  chargeCredit: boolean;
}

export type LiveGradingFailureCode =
  | "MALFORMED_JOB"
  | "SNAPSHOT_QUESTION_NOT_FOUND"
  | "TRANSIENT_DB_ERROR"
  | "IMAGE_FETCH_FAILED"
  | "GRADER_UNAVAILABLE"
  | "INVALID_GRADE_OUTCOME"
  | "LIVE_UPLOAD_NOT_FOUND"
  | "COMPLETE_FAILED";

export interface LiveGradingWorkerFailure {
  kind: "failure";
  code: LiveGradingFailureCode;
  retryable: boolean;
  answer_upload_id: string | null;
  message?: string;
}

export interface LiveGradingWorkerSuccess {
  kind: "success";
  outcome:
    | "graded_written"
    | "failure_recorded"
    | "superseded_by_run"
    | "insufficient_credits"
    | "already_graded"
    | "stale"
    | "not_actionable";
  answer_upload_id: string;
}

export type LiveGradingWorkerResult = LiveGradingWorkerSuccess | LiveGradingWorkerFailure;

export interface LiveGradingRunOnceSummary {
  messages_read: number;
  messages_acked: number;
  messages_failed: number;
  messages_dead_lettered: number;
}
