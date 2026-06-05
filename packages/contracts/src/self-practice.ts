import { z } from "zod";

import type { FieldError } from "./auth";

export const SELF_PRACTICE_QUESTION_PAPER_BUCKET = "self-practice-question-papers" as const;
export const SELF_PRACTICE_MARK_SCHEME_BUCKET = "self-practice-mark-schemes" as const;

export const SELF_PRACTICE_FILE_KINDS = ["question_paper", "mark_scheme"] as const;
export type SelfPracticeFileKind = (typeof SELF_PRACTICE_FILE_KINDS)[number];

export const SELF_PRACTICE_SESSION_TYPES = ["trial", "paid"] as const;
export type SelfPracticeSessionType = (typeof SELF_PRACTICE_SESSION_TYPES)[number];

export const SELF_PRACTICE_SETUP_STATUSES = [
  "pending",
  "setup_complete",
  "setup_failed",
] as const;
export type SelfPracticeSetupStatus = (typeof SELF_PRACTICE_SETUP_STATUSES)[number];

export interface CreateSessionRequest {
  session_type: SelfPracticeSessionType;
  subject: string;
  board: string;
  paper_type: string;
}

export interface CreateSessionResponse {
  session_id: string;
  session_type: SelfPracticeSessionType;
  /** Projected papers left after this paid session's setup succeeds; null for trial. */
  papers_remaining_after: number | null;
  status: "setup";
}

export interface SelfPracticeUploadRequest {
  file_kind: SelfPracticeFileKind;
}

export interface SelfPracticeUploadResponse {
  session_id: string;
  file_kind: SelfPracticeFileKind;
  storage_path: string;
  status: "uploaded";
  upload: {
    bucket: string;
    path: string;
    signed_url: string;
    token: string;
  };
}

export interface SelfPracticeStartSetupResponse {
  session_id: string;
  status: "processing";
}

/**
 * Student-safe question. Never carries mark-scheme text — that lives in the
 * service-only self_practice_grading_snapshots table.
 */
export interface ExtractedSelfPracticeQuestion {
  display_order: number;
  question_number: string;
  question_text: string;
  max_marks: number;
  context_document_storage_path: string | null;
  context_page_numbers: number[];
}

export interface SelfPracticeSessionStatusResponse {
  session_id: string;
  session_type: SelfPracticeSessionType;
  setup_status: SelfPracticeSetupStatus;
  subject: string | null;
  board: string | null;
  paper_type: string | null;
  /** Present only once setup_status === "setup_complete". */
  extracted_questions?: ExtractedSelfPracticeQuestion[];
}

export type CreateSessionParseResult =
  | { success: true; data: CreateSessionRequest }
  | { success: false; details: FieldError[] };

export type SelfPracticeUploadParseResult =
  | { success: true; data: SelfPracticeUploadRequest }
  | { success: false; details: FieldError[] };

const createSessionSchema = z
  .object({
    session_type: z.enum(SELF_PRACTICE_SESSION_TYPES),
    subject: z.string().trim().min(1).max(80),
    board: z.string().trim().min(1).max(80),
    paper_type: z.string().trim().min(1).max(80),
  })
  .strip();

const selfPracticeUploadSchema = z
  .object({
    file_kind: z.enum(SELF_PRACTICE_FILE_KINDS),
  })
  .strip();

function toFieldErrors(error: z.ZodError): FieldError[] {
  return error.issues.map((issue) => ({
    field: issue.path.join(".") || "body",
    code: issue.code,
    message: issue.message,
  }));
}

export function parseCreateSessionRequest(input: unknown): CreateSessionParseResult {
  const result = createSessionSchema.safeParse(input);
  if (!result.success) {
    return { success: false, details: toFieldErrors(result.error) };
  }
  return { success: true, data: result.data };
}

export function parseSelfPracticeUploadRequest(input: unknown): SelfPracticeUploadParseResult {
  const result = selfPracticeUploadSchema.safeParse(input);
  if (!result.success) {
    return { success: false, details: toFieldErrors(result.error) };
  }
  return { success: true, data: result.data };
}

export function bucketForSelfPracticeFileKind(fileKind: SelfPracticeFileKind): string {
  return fileKind === "question_paper"
    ? SELF_PRACTICE_QUESTION_PAPER_BUCKET
    : SELF_PRACTICE_MARK_SCHEME_BUCKET;
}

export function kindDirectoryForSelfPracticeFileKind(fileKind: SelfPracticeFileKind): string {
  return fileKind === "question_paper" ? "question-paper" : "mark-scheme";
}
