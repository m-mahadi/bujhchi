import type {
  JoinBatchResponse,
  StudentBatchSummary,
  StudentBatchesResponse,
} from "@bujhchi/contracts";

import { apiGet, apiPost, type ApiRequestDeps, type ApiResult } from "../api/client";

export type { StudentBatchSummary };

/** Block 17: join a batch by its 10-character code. The teacher must accept
 * before the enrollment becomes active, so a success here means "request sent". */
export async function joinBatch(
  joinCode: string,
  deps?: ApiRequestDeps,
): Promise<ApiResult<JoinBatchResponse>> {
  return apiPost<JoinBatchResponse>(
    "/api/v1/enrollments/join",
    { body: { join_code: joinCode.trim().toUpperCase() } },
    deps,
  );
}

/** The student's own batch roster (requested + active enrollments). */
export async function fetchMyBatches(
  deps?: ApiRequestDeps,
): Promise<ApiResult<StudentBatchSummary[]>> {
  const result = await apiGet<StudentBatchesResponse>("/api/v1/student/batches", deps);
  if (!result.ok) {
    return result;
  }
  return { ok: true, data: result.data.batches ?? [] };
}

/** Short human label for an enrollment status, for chips/sublines. */
export function batchStatusLabel(status: StudentBatchSummary["status"]): string {
  switch (status) {
    case "active":
      return "Joined";
    case "requested":
      return "Pending approval";
    case "rejected":
      return "Not accepted";
    case "removed":
      return "Removed";
    case "left":
      return "Left";
    default:
      return status;
  }
}
