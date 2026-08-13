import type { ApiRequestDeps, ApiResult } from "../../lib/api/client";
import { getApiBaseUrl } from "../../lib/api/env";
import { getAccessToken } from "../../lib/auth/session";

type ApiErrorEnvelope = {
  error?: { code?: unknown; message?: unknown };
};

type StepUpResponse = {
  step_up_token?: unknown;
};

export type AdminStepUpMutationDeps = ApiRequestDeps & {
  randomUUID?: () => string;
};

const FALLBACK_ERROR = "The admin action failed. Please try again.";

export async function runAdminStepUpMutation<T>(
  options: { password: string; path: string; body?: unknown },
  deps: AdminStepUpMutationDeps = {},
): Promise<ApiResult<T>> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const getToken = deps.getToken ?? getAccessToken;
  const baseUrl = deps.baseUrl ?? getApiBaseUrl();

  const bearer = await getToken();
  if (!bearer) {
    return { ok: false, code: "UNAUTHORIZED", message: "Please sign in again." };
  }

  const stepUp = await postJson<StepUpResponse>(
    fetchImpl,
    `${baseUrl}/api/v1/admin/step-up`,
    {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${bearer}`,
    },
    { password: options.password },
  );
  if (!stepUp.ok) {
    return stepUp;
  }

  const stepUpToken = stepUp.data.step_up_token;
  if (typeof stepUpToken !== "string" || !stepUpToken) {
    return { ok: false, code: "STEP_UP_FAILED", message: "Step-up authentication failed." };
  }

  return postJson<T>(
    fetchImpl,
    `${baseUrl}${options.path}`,
    {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${bearer}`,
      "X-Step-Up-Token": stepUpToken,
      "Idempotency-Key": createIdempotencyKey(deps),
    },
    options.body ?? {},
  );
}

async function postJson<T>(
  fetchImpl: typeof fetch,
  url: string,
  headers: Record<string, string>,
  body: unknown,
): Promise<ApiResult<T>> {
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
  } catch {
    return {
      ok: false,
      code: "NETWORK_ERROR",
      message: "Couldn't reach the server. Check your connection and try again.",
    };
  }

  let parsed: unknown = null;
  try {
    parsed = await response.json();
  } catch {
    parsed = null;
  }

  if (response.ok) {
    return { ok: true, data: parsed as T };
  }

  const envelope = (parsed ?? {}) as ApiErrorEnvelope;
  const code = typeof envelope.error?.code === "string" ? envelope.error.code : "REQUEST_FAILED";
  const message = typeof envelope.error?.message === "string" ? envelope.error.message : FALLBACK_ERROR;
  return { ok: false, code, message };
}

function createIdempotencyKey(deps: AdminStepUpMutationDeps): string {
  if (deps.randomUUID) {
    return deps.randomUUID();
  }
  const randomUUID = globalThis.crypto?.randomUUID;
  if (randomUUID) {
    return randomUUID.call(globalThis.crypto);
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
