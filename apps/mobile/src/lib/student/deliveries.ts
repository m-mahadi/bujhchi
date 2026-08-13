import type {
  StudentDeliveryDetailResponse as ContractStudentDeliveryDetailResponse,
  StudentDeliveryListItem,
  StudentDeliveryListResponse,
  StudentDeliveryQuestion as ContractStudentDeliveryQuestion,
} from "@bujhchi/contracts";

import { apiGet, type ApiRequestDeps, type ApiResult } from "../api/client";

export interface StudentDeliveryQuestion
  extends Omit<ContractStudentDeliveryQuestion, "response_type"> {
  response_type?: string;
}

export type StudentDeliveryDetailResponse = Omit<
  ContractStudentDeliveryDetailResponse,
  "questions"
> & { questions: StudentDeliveryQuestion[] };

export type { StudentDeliveryListItem };

export async function fetchStudentDeliveries(
  deps?: ApiRequestDeps,
): Promise<ApiResult<StudentDeliveryListItem[]>> {
  const result = await apiGet<StudentDeliveryListResponse>("/api/v1/student/deliveries", deps);
  if (!result.ok) {
    return result;
  }
  return { ok: true, data: result.data.deliveries ?? [] };
}

export async function fetchStudentDelivery(
  deliveryId: string,
  deps?: ApiRequestDeps,
): Promise<ApiResult<StudentDeliveryDetailResponse>> {
  return apiGet<StudentDeliveryDetailResponse>(
    `/api/v1/student/deliveries/${encodeURIComponent(deliveryId)}`,
    deps,
  );
}

/**
 * Formats an ISO 8601 deadline in the device's local timezone (Block 23
 * requires the deadline to display in the student's local time). Falls back to
 * the raw string if it can't be parsed.
 */
export function formatDeadline(iso: string): string {
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) {
    return iso;
  }
  return new Date(parsed).toLocaleString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}
