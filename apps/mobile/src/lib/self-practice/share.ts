import type { ShareResult, ShareSessionRequest } from "@bujhchi/contracts";

import { apiPost, type ApiRequestDeps, type ApiResult } from "../api/client";

const makeKey = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** Block 44: share a self-practice result with one teacher (revocable later). */
export async function shareSelfPracticeResult(
  sessionId: string,
  body: ShareSessionRequest,
  deps?: ApiRequestDeps,
): Promise<ApiResult<ShareResult>> {
  return apiPost<ShareResult>(
    `/api/v1/self-practice/sessions/${encodeURIComponent(sessionId)}/share`,
    { body, idempotencyKey: makeKey() },
    deps,
  );
}
