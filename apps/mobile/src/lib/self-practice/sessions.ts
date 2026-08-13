import type {
  CreateSessionRequest,
  CreateSessionResponse,
  DeleteSessionResponse,
  SelfPracticeSessionListResponse,
  SelfPracticeSessionStatusResponse,
  SelfPracticeStartSetupResponse,
} from "@bujhchi/contracts";

import { apiDelete, apiGet, apiPost, type ApiRequestDeps, type ApiResult } from "../api/client";

/** Lists the student's own self-practice papers for the resume list. */
export async function listSelfPracticeSessions(
  deps?: ApiRequestDeps,
): Promise<ApiResult<SelfPracticeSessionListResponse>> {
  return apiGet<SelfPracticeSessionListResponse>("/api/v1/self-practice/sessions", deps);
}

export type {
  CreateSessionRequest,
  CreateSessionResponse,
  SelfPracticeSessionStatusResponse,
};

const makeKey = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** Block 42: create a self-practice session (trial or paid). */
export async function createSelfPracticeSession(
  body: CreateSessionRequest,
  deps?: ApiRequestDeps,
): Promise<ApiResult<CreateSessionResponse>> {
  return apiPost<CreateSessionResponse>(
    "/api/v1/self-practice/sessions",
    { body, idempotencyKey: makeKey() },
    deps,
  );
}

/** Kicks off async setup (OCR + segmentation) once both PDFs are uploaded. */
export async function startSelfPracticeSetup(
  sessionId: string,
  deps?: ApiRequestDeps,
): Promise<ApiResult<SelfPracticeStartSetupResponse>> {
  return apiPost<SelfPracticeStartSetupResponse>(
    `/api/v1/self-practice/sessions/${encodeURIComponent(sessionId)}/start-setup`,
    { idempotencyKey: makeKey() },
    deps,
  );
}

/** Soft-deletes (archives) one of the student's own papers. Idempotent. */
export async function deleteSelfPracticeSession(
  sessionId: string,
  deps?: ApiRequestDeps,
): Promise<ApiResult<DeleteSessionResponse>> {
  return apiDelete<DeleteSessionResponse>(
    `/api/v1/self-practice/sessions/${encodeURIComponent(sessionId)}`,
    deps,
  );
}

/** Polls session setup status; carries extracted questions once setup completes. */
export async function fetchSelfPracticeSession(
  sessionId: string,
  deps?: ApiRequestDeps,
): Promise<ApiResult<SelfPracticeSessionStatusResponse>> {
  return apiGet<SelfPracticeSessionStatusResponse>(
    `/api/v1/self-practice/sessions/${encodeURIComponent(sessionId)}`,
    deps,
  );
}
