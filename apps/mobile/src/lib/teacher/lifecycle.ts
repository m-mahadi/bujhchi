import { apiPost, type ApiRequestDeps, type ApiResult } from "../api/client";

const makeKey = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

export type TeacherDeliveryLifecycleResponse = {
  delivery_id: string;
  status: string;
  deadline?: string | null;
  [key: string]: unknown;
};

export type DuplicateTeacherAssignmentResponse = {
  assignment_id: string;
  title?: string;
  [key: string]: unknown;
};

export async function cancelTeacherDelivery(
  deliveryId: string,
  deps?: ApiRequestDeps,
): Promise<ApiResult<TeacherDeliveryLifecycleResponse>> {
  return apiPost<TeacherDeliveryLifecycleResponse>(
    `/api/v1/teacher/deliveries/${encodeURIComponent(deliveryId)}/cancel`,
    {},
    deps,
  );
}

export async function updateTeacherDeliveryDeadline(
  deliveryId: string,
  deadline: string,
  deps?: ApiRequestDeps,
): Promise<ApiResult<TeacherDeliveryLifecycleResponse>> {
  return apiPost<TeacherDeliveryLifecycleResponse>(
    `/api/v1/teacher/deliveries/${encodeURIComponent(deliveryId)}/deadline`,
    { body: { deadline } },
    deps,
  );
}

export async function restoreTeacherDelivery(
  deliveryId: string,
  input: { deadline?: string | null } = {},
  deps?: ApiRequestDeps,
): Promise<ApiResult<TeacherDeliveryLifecycleResponse>> {
  return apiPost<TeacherDeliveryLifecycleResponse>(
    `/api/v1/teacher/deliveries/${encodeURIComponent(deliveryId)}/restore`,
    { body: input.deadline ? { deadline: input.deadline } : {} },
    deps,
  );
}

export async function duplicateTeacherAssignment(
  assignmentId: string,
  deps?: ApiRequestDeps,
): Promise<ApiResult<DuplicateTeacherAssignmentResponse>> {
  return apiPost<DuplicateTeacherAssignmentResponse>(
    `/api/v1/teacher/assignments/${encodeURIComponent(assignmentId)}/duplicate`,
    { idempotencyKey: makeKey() },
    deps,
  );
}
