import { z } from "zod";

import type { FieldError } from "./auth";

export interface CreateBatchRequest {
  name: string;
  subject: string;
  description?: string;
}

export interface CreateBatchResponse {
  batch_id: string;
  join_code: string;
  name: string;
  subject: string;
  description: string | null;
}

export interface RegenerateJoinCodeResponse {
  batch_id: string;
  join_code: string;
  join_code_rotated_at: string;
  rejected_enrollment_count: number;
}

export interface JoinBatchRequest {
  join_code: string;
}

export interface JoinBatchResponse {
  enrollment_id: string;
  batch_name: string;
  teacher_name: string;
  status: "requested";
}

export interface EnrollmentActionResponse {
  enrollment_id: string;
  status: "active" | "rejected";
  student_name: string;
}

/** The student's own view of one batch they have joined or requested to join. */
export interface StudentBatchSummary {
  enrollment_id: string;
  batch_id: string;
  batch_name: string;
  subject: string;
  /** Needed so the app can target this teacher in self-practice result shares. */
  teacher_id: string;
  teacher_name: string;
  /** Mirrors enrollments.status; students only ever see their own row. */
  status: "requested" | "active" | "left" | "removed" | "rejected";
  joined_at: string | null; // ISO 8601 UTC, null until the teacher accepts
}

export interface StudentBatchesResponse {
  batches: StudentBatchSummary[];
}

export type JoinBatchParseResult =
  | { success: true; data: JoinBatchRequest }
  | { success: false; details: FieldError[] };

export type CreateBatchParseResult =
  | { success: true; data: CreateBatchRequest }
  | { success: false; details: FieldError[] };

const createBatchSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    subject: z.string().trim().min(1).max(80),
    description: z.string().trim().max(2000).optional(),
  })
  .strip();

function toFieldErrors(error: z.ZodError): FieldError[] {
  return error.issues.map((issue) => ({
    field: issue.path.join(".") || "body",
    code: issue.code,
    message: issue.message,
  }));
}

const joinBatchSchema = z
  .object({
    join_code: z
      .string()
      .trim()
      .transform((value) => value.toUpperCase())
      .refine((value) => JOIN_CODE_PATTERN.test(value), {
        message: "Join code must be 10 characters from the unambiguous alphabet.",
      }),
  })
  .strip();

export function parseJoinBatchRequest(input: unknown): JoinBatchParseResult {
  const result = joinBatchSchema.safeParse(input);

  if (!result.success) {
    return {
      success: false,
      details: toFieldErrors(result.error),
    };
  }

  return {
    success: true,
    data: result.data,
  };
}

export function parseCreateBatchRequest(input: unknown): CreateBatchParseResult {
  const result = createBatchSchema.safeParse(input);

  if (!result.success) {
    return {
      success: false,
      details: toFieldErrors(result.error),
    };
  }

  return {
    success: true,
    data: result.data,
  };
}

export const JOIN_CODE_PATTERN = /^[BCDFGHJKMNPQRSTVWXYZ2-9]{10}$/;
