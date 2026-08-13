import { getAccessToken } from "../auth/session";
import { getApiBaseUrl } from "./env";

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: string; message: string };

type ApiErrorEnvelope = {
  error?: { code?: unknown; message?: unknown };
};

export type ApiRequestDeps = {
  /** Injectable for tests. Defaults to the global fetch. */
  fetchImpl?: typeof fetch;
  /** Injectable for tests. Defaults to the persisted Supabase access token. */
  getToken?: () => Promise<string | null>;
  baseUrl?: string;
};

const FALLBACK_ERROR =
  "Something went wrong loading your assignments. Please try again.";

/**
 * Authenticated GET against the web API. Returns a discriminated result rather
 * than throwing, so screens can render a calm error state. Success bodies are
 * the bare DTO (the web API does not wrap 2xx responses); error bodies follow
 * the `{ error: { code, message } }` envelope.
 */
export async function apiGet<T>(path: string, deps: ApiRequestDeps = {}): Promise<ApiResult<T>> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const getToken = deps.getToken ?? getAccessToken;
  const baseUrl = deps.baseUrl ?? getApiBaseUrl();

  const token = await getToken();
  if (!token) {
    return { ok: false, code: "UNAUTHORIZED", message: "Please sign in again." };
  }

  let response: Response;
  try {
    response = await fetchImpl(`${baseUrl}${path}`, {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    return {
      ok: false,
      code: "NETWORK_ERROR",
      message: "Couldn't reach the server. Check your connection and try again.",
    };
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (response.ok) {
    return { ok: true, data: body as T };
  }

  const envelope = (body ?? {}) as ApiErrorEnvelope;
  const code = typeof envelope.error?.code === "string" ? envelope.error.code : "REQUEST_FAILED";
  const message =
    typeof envelope.error?.message === "string" ? envelope.error.message : FALLBACK_ERROR;
  return { ok: false, code, message };
}

/** Authenticated DELETE against the web API. Mirrors {@link apiGet}. */
export async function apiDelete<T>(
  path: string,
  deps: ApiRequestDeps = {},
): Promise<ApiResult<T>> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const getToken = deps.getToken ?? getAccessToken;
  const baseUrl = deps.baseUrl ?? getApiBaseUrl();

  const token = await getToken();
  if (!token) {
    return { ok: false, code: "UNAUTHORIZED", message: "Please sign in again." };
  }

  let response: Response;
  try {
    response = await fetchImpl(`${baseUrl}${path}`, {
      method: "DELETE",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    return {
      ok: false,
      code: "NETWORK_ERROR",
      message: "Couldn't reach the server. Check your connection and try again.",
    };
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (response.ok) {
    return { ok: true, data: body as T };
  }

  const envelope = (body ?? {}) as ApiErrorEnvelope;
  const code = typeof envelope.error?.code === "string" ? envelope.error.code : "REQUEST_FAILED";
  const message =
    typeof envelope.error?.message === "string" ? envelope.error.message : FALLBACK_ERROR;
  return { ok: false, code, message };
}

/**
 * Authenticated POST against the web API. Mirrors {@link apiGet}: returns a
 * discriminated result instead of throwing, attaches the bearer token, and
 * sends an `Idempotency-Key` when one is supplied (the web API requires it on
 * state-changing self-practice POSTs).
 */
export async function apiPost<T>(
  path: string,
  options: { body?: unknown; idempotencyKey?: string } = {},
  deps: ApiRequestDeps = {},
): Promise<ApiResult<T>> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const getToken = deps.getToken ?? getAccessToken;
  const baseUrl = deps.baseUrl ?? getApiBaseUrl();

  const token = await getToken();
  if (!token) {
    return { ok: false, code: "UNAUTHORIZED", message: "Please sign in again." };
  }

  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };
  if (options.idempotencyKey) {
    headers["Idempotency-Key"] = options.idempotencyKey;
  }

  let response: Response;
  try {
    response = await fetchImpl(`${baseUrl}${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(options.body ?? {}),
    });
  } catch {
    return {
      ok: false,
      code: "NETWORK_ERROR",
      message: "Couldn't reach the server. Check your connection and try again.",
    };
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (response.ok) {
    return { ok: true, data: body as T };
  }

  const envelope = (body ?? {}) as ApiErrorEnvelope;
  const code = typeof envelope.error?.code === "string" ? envelope.error.code : "REQUEST_FAILED";
  const message =
    typeof envelope.error?.message === "string" ? envelope.error.message : FALLBACK_ERROR;
  return { ok: false, code, message };
}
