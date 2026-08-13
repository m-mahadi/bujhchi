import { z } from "zod";

import type { FieldError } from "./auth";

// Answer upload request/response contracts (Block 25). Two-step direct-to-Storage
// upload: initiate creates rows + signed URLs; the device PUTs bytes; finalize
// confirms. Mark scheme / read URLs are never part of these shapes.

export interface InitiateUploadRequest {
  submission_answer_id: string;
  page_count: number;
}

export interface InitiateUploadUrl {
  page_index: number;
  signed_upload_url: string;
  answer_upload_image_id: string;
}

export interface InitiateUploadResponse {
  answer_upload_id: string;
  upload_urls: InitiateUploadUrl[];
}

export interface FinalizeUploadRequest {
  answer_upload_id: string;
  pages_uploaded: number;
}

export interface FinalizeUploadResponse {
  answer_upload_id: string;
  status: "uploaded";
}

export type InitiateUploadParseResult =
  | { success: true; data: InitiateUploadRequest }
  | { success: false; details: FieldError[] };

export type FinalizeUploadParseResult =
  | { success: true; data: FinalizeUploadRequest }
  | { success: false; details: FieldError[] };

// page_count is hard-capped at 10 (DoS guard on cheap-to-request, expensive
// signed-URL bursts). pages_uploaded is coarsely capped here; the RPC enforces
// the precise "<= number of images created" bound.
const initiateUploadSchema = z
  .object({
    submission_answer_id: z.string().uuid(),
    page_count: z.number().int().min(1).max(10),
  })
  .strip();

const finalizeUploadSchema = z
  .object({
    answer_upload_id: z.string().uuid(),
    pages_uploaded: z.number().int().min(1).max(10),
  })
  .strip();

function toFieldErrors(error: z.ZodError): FieldError[] {
  return error.issues.map((issue) => ({
    field: issue.path.join(".") || "body",
    code: issue.code,
    message: issue.message,
  }));
}

export function parseInitiateUploadRequest(input: unknown): InitiateUploadParseResult {
  const result = initiateUploadSchema.safeParse(input);
  if (!result.success) {
    return { success: false, details: toFieldErrors(result.error) };
  }
  return { success: true, data: result.data };
}

export function parseFinalizeUploadRequest(input: unknown): FinalizeUploadParseResult {
  const result = finalizeUploadSchema.safeParse(input);
  if (!result.success) {
    return { success: false, details: toFieldErrors(result.error) };
  }
  return { success: true, data: result.data };
}
