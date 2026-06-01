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
