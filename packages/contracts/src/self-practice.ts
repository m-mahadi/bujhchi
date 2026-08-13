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
  /**
   * Short-lived signed read URL for the student's own question paper (never the
   * mark scheme). Present only once setup_status === "setup_complete" so the app
   * can show the relevant page per question. QP-only — the mark scheme stays
   * service-isolated while the student is still answering.
   */
  question_paper_url?: { signed_url: string; expires_in_seconds: number };
}

/** Soft delete: the row is archived, never destroyed, so grades stay auditable. */
export interface DeleteSessionResponse {
  session_id: string;
  status: "archived";
}

/** One of the student's own self-practice papers, for the resume list. */
export interface SelfPracticeSessionListItem {
  session_id: string;
  session_type: SelfPracticeSessionType;
  setup_status: SelfPracticeSetupStatus;
  subject: string | null;
  board: string | null;
  paper_type: string | null;
  question_count: number;
  created_at: string;
}

export interface SelfPracticeSessionListResponse {
  self_practice_enabled: boolean;
  trial_available: boolean;
  papers_remaining: number;
  sessions: SelfPracticeSessionListItem[];
}

// ---------------------------------------------------------------------------
// Block 43 — answer capture + upload + grading.
// Two-step direct-to-Storage answer upload (mirrors Block 25), keyed by the
// session + question_number rather than a submission_answer_id.
// ---------------------------------------------------------------------------

export interface SelfPracticeInitiateAnswerUploadRequest {
  question_number: string;
  page_count: number;
}

export interface SelfPracticeInitiateAnswerUploadUrl {
  page_index: number;
  signed_upload_url: string;
  answer_upload_image_id: string;
}

export interface SelfPracticeInitiateAnswerUploadResponse {
  self_practice_answer_id: string;
  answer_upload_id: string;
  upload_urls: SelfPracticeInitiateAnswerUploadUrl[];
}

export interface SelfPracticeFinalizeAnswerUploadRequest {
  answer_upload_id: string;
  pages_uploaded: number;
}

export interface SelfPracticeFinalizeAnswerUploadResponse {
  answer_upload_id: string;
  status: "uploaded";
}

/** One per-question grade in a self-practice results read (student-safe only). */
export interface SelfPracticeQuestionResult {
  question_number: string;
  status: "not_started" | "uploaded" | "blank" | "graded" | "input_unreadable" | "system_failure";
  awarded_marks: number | null;
  max_marks: number;
  /** Present once a grade has been released. */
  student_feedback: string | null;
  /** Per-mark-point breakdown (e.g. M1/A1/B1) explaining each mark earned/lost. */
  subpart_breakdown: SelfPracticeSubpartResult[];
  tags: string[];
  results_released_at: string | null;
}

export interface SelfPracticeSubpartResult {
  label: string;
  awarded_marks: number;
  max_marks: number;
  comment: string;
}

export interface SelfPracticeResultsResponse {
  session_id: string;
  results: SelfPracticeQuestionResult[];
}

// ---------------------------------------------------------------------------
// Block 44 — result sharing + revocation.
// ---------------------------------------------------------------------------

export interface ShareSessionRequest {
  teacher_id: string;
}

export interface ShareResult {
  result_share_id: string;
  is_active: true;
}

export interface RevokeShareResult {
  result_share_id: string;
  is_active: false;
  revoked_at: string | null;
}

export type ShareSessionParseResult =
  | { success: true; data: ShareSessionRequest }
  | { success: false; details: FieldError[] };

export type CreateSessionParseResult =
  | { success: true; data: CreateSessionRequest }
  | { success: false; details: FieldError[] };

export type SelfPracticeUploadParseResult =
  | { success: true; data: SelfPracticeUploadRequest }
  | { success: false; details: FieldError[] };

export type SelfPracticeInitiateAnswerUploadParseResult =
  | { success: true; data: SelfPracticeInitiateAnswerUploadRequest }
  | { success: false; details: FieldError[] };

export type SelfPracticeFinalizeAnswerUploadParseResult =
  | { success: true; data: SelfPracticeFinalizeAnswerUploadRequest }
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

const initiateAnswerUploadSchema = z
  .object({
    question_number: z.string().trim().min(1).max(40),
    page_count: z.number().int().min(1).max(10),
  })
  .strip();

const finalizeAnswerUploadSchema = z
  .object({
    answer_upload_id: z.string().uuid(),
    pages_uploaded: z.number().int().min(1).max(10),
  })
  .strip();

export function parseSelfPracticeInitiateAnswerUploadRequest(
  input: unknown,
): SelfPracticeInitiateAnswerUploadParseResult {
  const result = initiateAnswerUploadSchema.safeParse(input);
  if (!result.success) {
    return { success: false, details: toFieldErrors(result.error) };
  }
  return { success: true, data: result.data };
}

export function parseSelfPracticeFinalizeAnswerUploadRequest(
  input: unknown,
): SelfPracticeFinalizeAnswerUploadParseResult {
  const result = finalizeAnswerUploadSchema.safeParse(input);
  if (!result.success) {
    return { success: false, details: toFieldErrors(result.error) };
  }
  return { success: true, data: result.data };
}

const shareSessionSchema = z
  .object({
    teacher_id: z.string().uuid(),
  })
  .strip();

export function parseShareSessionRequest(input: unknown): ShareSessionParseResult {
  const result = shareSessionSchema.safeParse(input);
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
