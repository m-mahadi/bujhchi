import { z } from "zod";

import type { FieldError } from "./auth";

export const ASSIGNMENT_QUESTION_PAPER_BUCKET = "assignment-question-papers" as const;
export const ASSIGNMENT_MARK_SCHEME_BUCKET = "assignment-mark-schemes" as const;

export const ASSIGNMENT_FILE_KINDS = ["question_paper", "mark_scheme"] as const;
export type AssignmentFileKind = (typeof ASSIGNMENT_FILE_KINDS)[number];

export interface CreateAssignmentRequest {
  title: string;
  subject: string;
  description?: string;
}

export interface CreateAssignmentResponse {
  assignment_id: string;
  title: string;
  status: "draft";
}

export interface UploadMaterialRequest {
  assignment_id: string;
  file_kind: AssignmentFileKind;
}

export interface UploadMaterialResponse {
  assignment_id: string;
  file_kind: AssignmentFileKind;
  storage_path: string;
  status: "uploaded";
  upload: {
    bucket: string;
    path: string;
    signed_url: string;
    token: string;
  };
}

export type CreateAssignmentParseResult =
  | { success: true; data: CreateAssignmentRequest }
  | { success: false; details: FieldError[] };

export type UploadMaterialParseResult =
  | { success: true; data: UploadMaterialRequest }
  | { success: false; details: FieldError[] };

const createAssignmentSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    subject: z.string().trim().min(1).max(80),
    description: z.string().trim().max(2000).optional(),
  })
  .strip();

const uploadMaterialSchema = z
  .object({
    assignment_id: z.string().uuid(),
    file_kind: z.enum(ASSIGNMENT_FILE_KINDS),
  })
  .strip();

function toFieldErrors(error: z.ZodError): FieldError[] {
  return error.issues.map((issue) => ({
    field: issue.path.join(".") || "body",
    code: issue.code,
    message: issue.message,
  }));
}

export function parseCreateAssignmentRequest(input: unknown): CreateAssignmentParseResult {
  const result = createAssignmentSchema.safeParse(input);
  if (!result.success) {
    return { success: false, details: toFieldErrors(result.error) };
  }
  return { success: true, data: result.data };
}

export function parseUploadMaterialRequest(input: unknown): UploadMaterialParseResult {
  const result = uploadMaterialSchema.safeParse(input);
  if (!result.success) {
    return { success: false, details: toFieldErrors(result.error) };
  }
  return { success: true, data: result.data };
}

export function bucketForAssignmentFileKind(fileKind: AssignmentFileKind): string {
  return fileKind === "question_paper"
    ? ASSIGNMENT_QUESTION_PAPER_BUCKET
    : ASSIGNMENT_MARK_SCHEME_BUCKET;
}

export function kindDirectoryForAssignmentFileKind(fileKind: AssignmentFileKind): string {
  return fileKind === "question_paper" ? "question-paper" : "mark-scheme";
}

export interface ConfirmQuestionItem {
  question_number: string;
  question_text: string;
  max_marks: number;
  mark_scheme_text: string;
  is_selected: boolean;
}

export interface ConfirmQuestionsRequest {
  assignment_id: string;
  questions: ConfirmQuestionItem[];
}

export interface ConfirmQuestionsResponse {
  assignment_id: string;
  status: "ready";
  extraction_status: "confirmed";
  total_max_marks: number;
  confirmed_question_count: number;
}

export interface QuestionReviewItem {
  display_order: number;
  question_number: string;
  question_text: string;
  max_marks: number;
  mark_scheme_text: string;
  is_selected: boolean;
  context_page_numbers: number[];
  context_regions: unknown[];
  context_document_storage_path: string | null;
}

export interface QuestionReviewResponse {
  assignment_id: string;
  title: string;
  extraction_status: string;
  status: string;
  questions: QuestionReviewItem[];
}

export interface MaterialReadUrlsResponse {
  assignment_id: string;
  question_paper: { signed_url: string; expires_in_seconds: number };
  mark_scheme: { signed_url: string; expires_in_seconds: number };
}

export type ConfirmQuestionsParseResult =
  | { success: true; data: ConfirmQuestionsRequest }
  | { success: false; details: FieldError[] };

const confirmQuestionItemSchema = z
  .object({
    question_number: z.string().trim().min(1).max(40),
    question_text: z.string().trim().max(50_000),
    max_marks: z.number().int().positive(),
    mark_scheme_text: z.string().trim().max(50_000),
    is_selected: z.boolean(),
  })
  .strip();

const confirmQuestionsSchema = z
  .object({
    assignment_id: z.string().uuid(),
    questions: z.array(confirmQuestionItemSchema).min(1).max(200),
  })
  .strip()
  .superRefine((data, ctx) => {
    const selected = data.questions.filter((q) => q.is_selected);
    if (selected.length === 0) {
      ctx.addIssue({
        code: "custom",
        message: "At least one question must be selected.",
        path: ["questions"],
      });
      return;
    }

    const numbers = new Set<string>();
    for (const question of selected) {
      if (!question.question_text) {
        ctx.addIssue({
          code: "custom",
          message: "Selected questions require question_text.",
          path: ["questions"],
        });
      }
      if (!question.mark_scheme_text) {
        ctx.addIssue({
          code: "custom",
          message: "Selected questions require mark_scheme_text.",
          path: ["questions"],
        });
      }
      if (numbers.has(question.question_number)) {
        ctx.addIssue({
          code: "custom",
          message: "Duplicate question_number among selected questions.",
          path: ["questions"],
        });
      }
      numbers.add(question.question_number);
    }
  });

export function parseConfirmQuestionsRequest(input: unknown): ConfirmQuestionsParseResult {
  const result = confirmQuestionsSchema.safeParse(input);
  if (!result.success) {
    return { success: false, details: toFieldErrors(result.error) };
  }
  return { success: true, data: result.data };
}
