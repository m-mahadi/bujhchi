import { z } from "zod";

export interface FieldError {
  field: string;
  code: string;
  message: string;
}

export interface TeacherSignupRequest {
  full_name: string;
  email: string;
  password: string;
}

export type StudentSignupRequest = TeacherSignupRequest;

export interface PasswordResetRequest {
  email: string;
}

export interface TeacherSignupResponse {
  teacher_id: string;
  email: string;
}

export interface StudentSignupResponse {
  student_id: string;
  email: string;
}

export interface PasswordResetResponse {
  accepted: true;
}

export type SignupRequest = TeacherSignupRequest;

export type SignupParseResult =
  | { success: true; data: SignupRequest }
  | { success: false; details: FieldError[] };

export type PasswordResetParseResult =
  | { success: true; data: PasswordResetRequest }
  | { success: false; details: FieldError[] };

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(254)
  .refine((value) => {
    const parts = value.split("@");
    if (parts.length !== 2) return false;
    const [local, domain] = parts;
    return Boolean(local && domain && domain.includes("."));
  }, "Invalid email address.");

const signupSchema = z
  .object({
    full_name: z.string().trim().min(2).max(120),
    email: emailSchema,
    password: z.string().min(8).max(72),
  })
  .strip();

const passwordResetSchema = z
  .object({
    email: emailSchema,
  })
  .strip();

function toFieldErrors(error: z.ZodError): FieldError[] {
  return error.issues.map((issue) => ({
    field: issue.path.join(".") || "body",
    code: issue.code,
    message:
      issue.path[0] === "password"
        ? "Password must be between 8 and 72 characters."
        : issue.message,
  }));
}

export function parseSignupRequest(input: unknown): SignupParseResult {
  const result = signupSchema.safeParse(input);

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

export function parsePasswordResetRequest(input: unknown): PasswordResetParseResult {
  const result = passwordResetSchema.safeParse(input);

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

export function canonicalizeJson(input: unknown): string {
  return JSON.stringify(sortJson(input));
}

function sortJson(input: unknown): unknown {
  if (Array.isArray(input)) {
    return input.map((item) => sortJson(item));
  }

  if (input && typeof input === "object") {
    return Object.fromEntries(
      Object.entries(input as Record<string, unknown>)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, value]) => [key, sortJson(value)]),
    );
  }

  return input;
}
