import type { ReopenSubmissionResponse, SubmitSubmissionResponse } from "@bujhchi/contracts";

import { apiPost, type ApiRequestDeps, type ApiResult } from "../api/client";

const makeKey = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** Block 26: hand a submission in (locks it for grading after the deadline grace). */
export async function submitSubmission(
  submissionId: string,
  deps?: ApiRequestDeps,
): Promise<ApiResult<SubmitSubmissionResponse>> {
  return apiPost<SubmitSubmissionResponse>(
    `/api/v1/submissions/${encodeURIComponent(submissionId)}/submit`,
    { idempotencyKey: makeKey() },
    deps,
  );
}

/** Block 26: reopen a submitted (not yet locked) submission to keep editing. */
export async function reopenSubmission(
  submissionId: string,
  deps?: ApiRequestDeps,
): Promise<ApiResult<ReopenSubmissionResponse>> {
  return apiPost<ReopenSubmissionResponse>(
    `/api/v1/submissions/${encodeURIComponent(submissionId)}/reopen`,
    { idempotencyKey: makeKey() },
    deps,
  );
}
