import { z } from "zod";

import type { FieldError } from "./auth";

export interface TeacherHomeBatch {
  id: string;
  name: string;
  subject: string;
  status: string;
  join_code: string;
  created_at: string;
  active_enrollment_count: number;
}

export interface TeacherHomeAssignment {
  id: string;
  title: string;
  subject: string;
  status: string;
}

export interface TeacherHomeDelivery {
  id: string;
  assignment_title: string;
  batch_name: string;
  status: string;
  deadline: string | null;
  created_at: string;
  diagnosis_summary: string | null;
}

export interface TeacherHomePlan {
  days_left: number;
  included_credits: number;
  spendable_balance: number;
}

export interface TeacherHomeResponse {
  teacher: {
    id: string;
    full_name: string;
    email: string;
  };
  plan: TeacherHomePlan | null;
  batches: TeacherHomeBatch[];
  assignments: TeacherHomeAssignment[];
  deliveries: TeacherHomeDelivery[];
}

export type TeacherDeliveryListItem = TeacherHomeDelivery;

export interface TeacherDeliveriesResponse {
  deliveries: TeacherDeliveryListItem[];
  limit: number;
}

export interface TeacherBatchPendingEnrollment {
  enrollment_id: string;
  student_name: string;
  requested_at: string | null;
}

export interface TeacherBatchRosterStudent {
  enrollment_id: string;
  student_id: string | null;
  student_name: string;
  joined_at: string | null;
}

export interface TeacherBatchDelivery {
  delivery_id: string;
  assignment_title: string;
  status: string;
  deadline: string | null;
  created_at: string;
}

export interface TeacherBatchDetailResponse {
  id: string;
  name: string;
  subject: string;
  description: string | null;
  status: string;
  join_code: string;
  pending: TeacherBatchPendingEnrollment[];
  roster: TeacherBatchRosterStudent[];
  deliveries: TeacherBatchDelivery[];
}

export type TeacherResultCell =
  | { kind: "graded"; awarded: number; max: number; answer_id: string }
  | { kind: "blank"; answer_id: string }
  | { kind: "unreadable"; answer_id: string }
  | { kind: "failed"; answer_id: string }
  | { kind: "pending" }
  | { kind: "missed" };

export type TeacherResultRowStatus =
  | "graded"
  | "missed"
  | "processing"
  | "in_progress"
  | "not_started";

export interface TeacherResultColumn {
  assignment_question_id: string;
  question_number: string;
  display_order: number;
  max_marks: number;
}

export interface TeacherResultRow {
  student_id: string;
  student_name: string;
  submission_status: string;
  row_status: TeacherResultRowStatus;
  cells: TeacherResultCell[];
  total_awarded: number | null;
  percent: number | null;
}

export interface TeacherResultsResponse {
  delivery_id: string;
  assignment_title: string;
  batch_name: string;
  deadline: string;
  total_max_marks: number;
  columns: TeacherResultColumn[];
  rows: TeacherResultRow[];
  student_count: number;
  submitted_count: number;
  graded_average: number | null;
}

export interface TeacherBillingSummary {
  teacher_id: string;
  spendable_balance: number;
  active_plan_expires_at: string | null;
}

export interface TeacherReceipt {
  id: string;
  product_name: string;
  amount_paisa: number;
  status: string;
  paid_at: string | null;
  created_at: string;
}

export interface TeacherBillingResponse {
  billing: TeacherBillingSummary;
  receipts: TeacherReceipt[];
}

export interface TeacherQuestionBankSubject {
  board: string;
  subject: string;
  question_count: number;
}

export interface TeacherQuestionBankTopic {
  id: string;
  board: string;
  subject: string;
  topic_number: number;
  topic_slug: string;
  topic_name: string;
  question_count: number;
}

export interface TeacherQuestionBankPreview {
  id: string;
  label: string;
  year: string | null;
  session: string | null;
  maxMarks: number | null;
  preview: string;
  text: string;
  hasDiagram: boolean;
}

export interface TeacherQuestionBankDetail {
  id: string;
  label: string;
  year: string | null;
  session: string | null;
  questionText: string;
  markSchemeText: string | null;
  maxMarks: number | null;
  hasDiagram: boolean;
}

export interface TeacherQuestionBankSubjectsResponse {
  subjects: TeacherQuestionBankSubject[];
}

export interface TeacherQuestionBankTopicsResponse {
  topics: TeacherQuestionBankTopic[];
}

export interface GenerateTeacherBankSetRequest {
  topic_id: string;
  count: number;
  exclude_ids?: string[];
}

export interface GenerateTeacherBankSetResponse {
  questions: TeacherQuestionBankPreview[];
  repeatsUsed: number;
  available: number;
}

export interface TeacherBankQuestionDetailsRequest {
  question_ids: string[];
}

export interface TeacherBankQuestionDetailsResponse {
  questions: TeacherQuestionBankDetail[];
}

export interface TeacherQuestionBankPdfResponse {
  question_id: string;
  signed_url: string;
}

export interface CreateTeacherAssignmentFromBankRequest {
  title?: string;
  subject?: string;
  topic_id: string;
  question_ids: string[];
}

export interface CreateTeacherAssignmentFromBankResponse {
  assignment_id: string;
  status: "ready";
}

export type GenerateTeacherBankSetParseResult =
  | { success: true; data: GenerateTeacherBankSetRequest }
  | { success: false; details: FieldError[] };

export type TeacherBankQuestionDetailsParseResult =
  | { success: true; data: TeacherBankQuestionDetailsRequest }
  | { success: false; details: FieldError[] };

export type CreateTeacherAssignmentFromBankParseResult =
  | { success: true; data: CreateTeacherAssignmentFromBankRequest }
  | { success: false; details: FieldError[] };

const generateTeacherBankSetSchema = z
  .object({
    topic_id: z.string().uuid(),
    count: z.number().int().min(1).max(25),
    exclude_ids: z.array(z.string().uuid()).max(200).optional(),
  })
  .strip();

const teacherBankQuestionDetailsSchema = z
  .object({
    question_ids: z.array(z.string().uuid()).min(1).max(50),
  })
  .strip();

const createTeacherAssignmentFromBankSchema = z
  .object({
    title: z.string().trim().max(160).optional(),
    subject: z.string().trim().max(80).optional(),
    topic_id: z.string().uuid(),
    question_ids: z.array(z.string().uuid()).min(1).max(50),
  })
  .strip();

function toFieldErrors(error: z.ZodError): FieldError[] {
  return error.issues.map((issue) => ({
    field: issue.path.join(".") || "body",
    code: issue.code,
    message: issue.message,
  }));
}

export function parseGenerateTeacherBankSetRequest(
  input: unknown,
): GenerateTeacherBankSetParseResult {
  const result = generateTeacherBankSetSchema.safeParse(input);
  if (!result.success) {
    return { success: false, details: toFieldErrors(result.error) };
  }
  return { success: true, data: result.data };
}

export function parseTeacherBankQuestionDetailsRequest(
  input: unknown,
): TeacherBankQuestionDetailsParseResult {
  const result = teacherBankQuestionDetailsSchema.safeParse(input);
  if (!result.success) {
    return { success: false, details: toFieldErrors(result.error) };
  }
  return { success: true, data: result.data };
}

export function parseCreateTeacherAssignmentFromBankRequest(
  input: unknown,
): CreateTeacherAssignmentFromBankParseResult {
  const result = createTeacherAssignmentFromBankSchema.safeParse(input);
  if (!result.success) {
    return { success: false, details: toFieldErrors(result.error) };
  }
  return { success: true, data: result.data };
}
