import type {
  CreateBatchRequest,
  CreateBatchResponse,
  CreateTeacherAssignmentFromBankRequest,
  CreateTeacherAssignmentFromBankResponse,
  DeliverAssignmentResponse,
  EnrollmentActionResponse,
  GenerateTeacherBankSetResponse,
  RegenerateJoinCodeResponse,
  TeacherBankQuestionDetailsResponse,
  TeacherBatchDetailResponse,
  TeacherBillingResponse,
  TeacherDeliveriesResponse,
  TeacherDeliveryListItem,
  TeacherHomeAssignment,
  TeacherHomeDelivery,
  TeacherHomeResponse,
  TeacherQuestionBankPdfResponse,
  TeacherQuestionBankSubjectsResponse,
  TeacherQuestionBankTopicsResponse,
  TeacherResultRow as ContractTeacherResultRow,
  TeacherResultsResponse as ContractTeacherResultsResponse,
} from "@bujhchi/contracts";

import { apiDelete, apiGet, apiPost, type ApiRequestDeps, type ApiResult } from "../api/client";

export type {
  CreateTeacherAssignmentFromBankRequest,
  CreateTeacherAssignmentFromBankResponse,
  GenerateTeacherBankSetResponse,
  TeacherBankQuestionDetailsResponse,
  TeacherBatchDelivery,
  TeacherBatchDetailResponse,
  TeacherBatchPendingEnrollment,
  TeacherBatchRosterStudent,
  TeacherBillingResponse,
  TeacherDeliveriesResponse,
  TeacherDeliveryListItem,
  TeacherHomeAssignment,
  TeacherHomeBatch,
  TeacherHomeDelivery,
  TeacherHomeResponse,
  TeacherQuestionBankDetail,
  TeacherQuestionBankPdfResponse,
  TeacherQuestionBankPreview,
  TeacherQuestionBankSubject,
  TeacherQuestionBankTopic,
  TeacherReceipt,
  TeacherResultCell,
  TeacherResultColumn,
} from "@bujhchi/contracts";

export type TeacherResultRow = Omit<ContractTeacherResultRow, "row_status"> & {
  row_status: ContractTeacherResultRow["row_status"] | "graded_unpublished";
};

export type TeacherResultsResponse = Omit<ContractTeacherResultsResponse, "rows"> & {
  rows: TeacherResultRow[];
  grading_mode: string;
  grades_published_at: string | null;
  all_answers_graded: boolean;
};

const makeKey = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

export async function fetchTeacherHome(
  deps?: ApiRequestDeps,
): Promise<ApiResult<TeacherHomeResponse>> {
  return apiGet<TeacherHomeResponse>("/api/v1/teacher/home", deps);
}

export async function createTeacherBatch(
  input: CreateBatchRequest,
  deps?: ApiRequestDeps,
): Promise<ApiResult<CreateBatchResponse>> {
  return apiPost<CreateBatchResponse>(
    "/api/v1/batches",
    { body: input, idempotencyKey: makeKey() },
    deps,
  );
}

export async function regenerateTeacherBatchJoinCode(
  batchId: string,
  deps?: ApiRequestDeps,
): Promise<ApiResult<RegenerateJoinCodeResponse>> {
  return apiPost<RegenerateJoinCodeResponse>(
    `/api/v1/batches/${encodeURIComponent(batchId)}/regenerate-join-code`,
    { idempotencyKey: makeKey() },
    deps,
  );
}

export async function fetchTeacherBatch(
  batchId: string,
  deps?: ApiRequestDeps,
): Promise<ApiResult<TeacherBatchDetailResponse>> {
  return apiGet<TeacherBatchDetailResponse>(
    `/api/v1/teacher/batches/${encodeURIComponent(batchId)}`,
    deps,
  );
}

export async function fetchTeacherDeliveries(
  input: { limit?: number } = {},
  deps?: ApiRequestDeps,
): Promise<ApiResult<TeacherDeliveriesResponse>> {
  const params = new URLSearchParams();
  if (input.limit) params.set("limit", String(input.limit));
  const suffix = params.toString() ? `?${params.toString()}` : "";
  return apiGet<TeacherDeliveriesResponse>(`/api/v1/teacher/deliveries${suffix}`, deps);
}

export async function archiveTeacherBatch(
  batchId: string,
  deps?: ApiRequestDeps,
): Promise<ApiResult<{ archived: boolean }>> {
  return apiDelete<{ archived: boolean }>(
    `/api/v1/teacher/batches/${encodeURIComponent(batchId)}`,
    deps,
  );
}

export async function archiveTeacherAssignment(
  assignmentId: string,
  deps?: ApiRequestDeps,
): Promise<ApiResult<{ archived: boolean }>> {
  return apiDelete<{ archived: boolean }>(
    `/api/v1/teacher/assignments/${encodeURIComponent(assignmentId)}`,
    deps,
  );
}

export async function archiveTeacherDelivery(
  deliveryId: string,
  deps?: ApiRequestDeps,
): Promise<ApiResult<{ archived: boolean }>> {
  return apiDelete<{ archived: boolean }>(
    `/api/v1/teacher/deliveries/${encodeURIComponent(deliveryId)}`,
    deps,
  );
}

export async function fetchTeacherResults(
  deliveryId: string,
  deps?: ApiRequestDeps,
): Promise<ApiResult<TeacherResultsResponse>> {
  return apiGet<TeacherResultsResponse>(
    `/api/v1/teacher/deliveries/${encodeURIComponent(deliveryId)}/results`,
    deps,
  );
}

export async function fetchTeacherBilling(
  deps?: ApiRequestDeps,
): Promise<ApiResult<TeacherBillingResponse>> {
  return apiGet<TeacherBillingResponse>("/api/v1/teacher/billing", deps);
}

export async function fetchTeacherQuestionBankSubjects(
  deps?: ApiRequestDeps,
): Promise<ApiResult<TeacherQuestionBankSubjectsResponse>> {
  return apiGet<TeacherQuestionBankSubjectsResponse>("/api/v1/teacher/question-bank/subjects", deps);
}

export async function fetchTeacherQuestionBankTopics(
  input: { board: string; subject: string },
  deps?: ApiRequestDeps,
): Promise<ApiResult<TeacherQuestionBankTopicsResponse>> {
  const params = new URLSearchParams({ board: input.board, subject: input.subject });
  return apiGet<TeacherQuestionBankTopicsResponse>(
    `/api/v1/teacher/question-bank/topics?${params.toString()}`,
    deps,
  );
}

export async function generateTeacherQuestionSet(
  input: { topicId: string; count: number; excludeIds?: string[] },
  deps?: ApiRequestDeps,
): Promise<ApiResult<GenerateTeacherBankSetResponse>> {
  return apiPost<GenerateTeacherBankSetResponse>(
    "/api/v1/teacher/question-bank/generate",
    { body: { topic_id: input.topicId, count: input.count, exclude_ids: input.excludeIds ?? [] } },
    deps,
  );
}

export async function fetchTeacherBankQuestionDetails(
  questionIds: string[],
  deps?: ApiRequestDeps,
): Promise<ApiResult<TeacherBankQuestionDetailsResponse>> {
  return apiPost<TeacherBankQuestionDetailsResponse>(
    "/api/v1/teacher/question-bank/details",
    { body: { question_ids: questionIds } },
    deps,
  );
}

export async function fetchTeacherBankQuestionPdf(
  questionId: string,
  deps?: ApiRequestDeps,
): Promise<ApiResult<TeacherQuestionBankPdfResponse>> {
  return apiGet<TeacherQuestionBankPdfResponse>(
    `/api/v1/teacher/question-bank/questions/${encodeURIComponent(questionId)}/pdf`,
    deps,
  );
}

export async function createTeacherAssignmentFromBank(
  body: CreateTeacherAssignmentFromBankRequest,
  deps?: ApiRequestDeps,
): Promise<ApiResult<CreateTeacherAssignmentFromBankResponse>> {
  return apiPost<CreateTeacherAssignmentFromBankResponse>(
    "/api/v1/teacher/question-bank/assignments",
    { body, idempotencyKey: makeKey() },
    deps,
  );
}

export async function deliverTeacherAssignment(
  input: { assignmentId: string; batchId: string; deadline: string },
  deps?: ApiRequestDeps,
): Promise<ApiResult<DeliverAssignmentResponse>> {
  return apiPost<DeliverAssignmentResponse>(
    `/api/v1/assignments/${encodeURIComponent(input.assignmentId)}/deliver`,
    {
      body: {
        assignment_id: input.assignmentId,
        batch_id: input.batchId,
        deadline: input.deadline,
      },
      idempotencyKey: makeKey(),
    },
    deps,
  );
}

export async function acceptEnrollment(
  enrollmentId: string,
  deps?: ApiRequestDeps,
): Promise<ApiResult<EnrollmentActionResponse>> {
  return apiPost<EnrollmentActionResponse>(
    `/api/v1/enrollments/${encodeURIComponent(enrollmentId)}/accept`,
    {},
    deps,
  );
}

export async function rejectEnrollment(
  enrollmentId: string,
  deps?: ApiRequestDeps,
): Promise<ApiResult<EnrollmentActionResponse>> {
  return apiPost<EnrollmentActionResponse>(
    `/api/v1/enrollments/${encodeURIComponent(enrollmentId)}/reject`,
    {},
    deps,
  );
}

export type TeacherWorkRow =
  | {
      kind: "delivery";
      id: string;
      title: string;
      context: string;
      status: string;
      detail: string;
    }
  | {
      kind: "assignment";
      id: string;
      title: string;
      context: string;
      status: string;
      detail: string;
    };

export function teacherWorkRows(
  home: TeacherHomeResponse,
  deliveryList: TeacherDeliveryListItem[] | TeacherHomeDelivery[] = home.deliveries,
): TeacherWorkRow[] {
  const deliveries = deliveryList.map((delivery): TeacherWorkRow => ({
    kind: "delivery",
    id: delivery.id,
    title: delivery.assignment_title,
    context: delivery.batch_name,
    status: delivery.status,
    detail: delivery.deadline ? `Deadline ${formatShortDate(delivery.deadline)}` : "No deadline",
  }));

  const assignments = home.assignments.map((assignment: TeacherHomeAssignment): TeacherWorkRow => ({
    kind: "assignment",
    id: assignment.id,
    title: assignment.title,
    context: assignment.subject || "Assignment",
    status: assignment.status,
    detail:
      assignment.status === "ready" || assignment.status === "ready_to_deliver"
        ? "Ready to deliver"
        : "Needs review on web",
  }));

  return [...deliveries, ...assignments];
}

export function formatShortDate(iso: string | null): string {
  if (!iso) return "--";
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return "--";
  return new Date(parsed).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatMoney(amountPaisa: number): string {
  return `Tk ${Math.round(amountPaisa / 100).toLocaleString()}`;
}

export function deliveryStatusLabel(status: string): string {
  switch (status) {
    case "open":
    case "published":
      return "Open";
    case "processing":
      return "Grading";
    case "held":
      return "Held";
    case "completed":
      return "Completed";
    case "cancelled":
    case "canceled":
      return "Cancelled";
    case "closed":
      return "Closed";
    case "ready":
    case "ready_to_deliver":
      return "Ready";
    case "draft":
      return "Draft";
    default:
      return status;
  }
}

export function resultRowStatusLabel(status: string, gradingMode = "ai"): string {
  switch (status) {
    case "graded":
      return "Released";
    case "graded_unpublished":
      return gradingMode === "ai" ? "Grading" : "Graded — not published";
    case "missed":
      return "Missed";
    case "processing":
      return gradingMode === "ai" ? "Grading" : "Awaiting grading";
    case "in_progress":
      return "In progress";
    default:
      return "Not started";
  }
}
