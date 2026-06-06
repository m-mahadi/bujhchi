import { ACTIVE_PROMPT_VERSION } from "@bujhchi/grading";
import type { AiProviderCallInput, CostAlert } from "@bujhchi/grading";
import type { Grader } from "@bujhchi/types";

import type { ServiceClient } from "../lib/supabase.js";

export const GRADING_JOBS_QUEUE = "grading_jobs";
export const NOTIFICATION_EVENTS_QUEUE = "notification_events";
export const GRADING_JOBS_DEAD_LETTERS_QUEUE = "grading_jobs_dead_letters";
export const VT = 300;
export const MAX_READ_CT = 3;
export const MAX_MESSAGES_PER_RUN = 1000;
export const ANSWER_IMAGES_BUCKET = "answer-images";
export const GRADING_PROMPT_VERSION = ACTIVE_PROMPT_VERSION;
export const GRADING_MODEL_ID = "fake-grade";
// Grading runs the more capable model on the answer image + extracted question/
// mark-scheme text. The cheaper gemini-2.5-flash-lite is used only for the
// one-time QP/MS OCR (see @bujhchi/grading PAPER_EXTRACTION_MODEL).
export const DEFAULT_REAL_GRADING_MODEL_ID = "gemini-3.1-flash-lite";

export function resolveRealGradingModelId(
  env: Record<string, string | undefined> = process.env,
): string {
  return (
    env.BLOCK06_GEMINI_MODEL ??
    env.GEMINI_GRADING_MODEL ??
    env.BLOCK02_GEMINI_MODEL ??
    DEFAULT_REAL_GRADING_MODEL_ID
  );
}

export interface AnswerImageRef {
  page_order: number;
  storage_path: string;
}

export type AnswerImageFetcher = (images: AnswerImageRef[]) => Promise<Buffer[]>;

export interface GradingWorkerDeps {
  supabase: ServiceClient;
  grader: Grader;
  imageFetcher: AnswerImageFetcher;
  now?: () => Date;
  // Block 36 (optional, additive): when absent the worker behaves exactly as
  // before (single injected `grader`, default `fakeGrade`, no flag/kill read).
  realGrader?: Grader;
  isRealGradingEnabledFor?: (teacherId: string) => Promise<boolean>;
  killSwitch?: () => boolean;
  recordProviderCall?: (row: AiProviderCallInput) => Promise<void>;
  onCostAlert?: (alert: CostAlert) => void;
}

export interface GradingJobPayload {
  run_id: string;
  submission_answer_id: string;
  answer_upload_id: string;
  correlation_id?: string | null;
  worker_job_id?: string;
  job_type?: string;
}

export type GradingFailureCode =
  | "MALFORMED_JOB"
  | "GRADING_RUN_NOT_FOUND"
  | "INVALID_GRADE_OUTCOME"
  | "WORKER_JOB_NOT_FOUND"
  | "SNAPSHOT_QUESTION_NOT_FOUND"
  | "IMAGE_FETCH_FAILED"
  | "GRADER_UNAVAILABLE"
  | "PROVIDER_KILLED"
  | "TRANSIENT_DB_ERROR"
  | "COMPLETE_GRADING_JOB_FAILED";

export interface GradingWorkerSuccess {
  kind: "success";
  outcome:
    | "graded_written"
    | "failure_recorded"
    | "already_completed"
    | "not_actionable";
  run_completed: boolean;
  run_id: string;
  answer_upload_id: string;
  submission_answer_id: string;
  correlation_id: string | null;
  delivery_id?: string;
  teacher_id?: string;
  completed_at?: string | null;
}

export interface GradingWorkerFailure {
  kind: "failure";
  code: GradingFailureCode;
  retryable: boolean;
  run_id?: string;
  answer_upload_id?: string;
  submission_answer_id?: string;
  correlation_id: string | null;
  message?: string;
}

export type GradingWorkerResult = GradingWorkerSuccess | GradingWorkerFailure;

export interface GradingWorkerRunOnceSummary {
  messages_read: number;
  messages_acked: number;
  messages_failed: number;
  messages_dead_lettered: number;
  runs_completed: number;
}
