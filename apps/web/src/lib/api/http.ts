import { REQUEST_ID_HEADER, createRequestContext } from "@bujhchi/shared";

import type { ApiErrorCode } from "./errors";
import { createErrorBody } from "./errors";
import type { RateLimitResult } from "./rate-limit";
import { rateLimitHeaders } from "./rate-limit";
import type { FieldError } from "@bujhchi/contracts";

export interface RequestContextForApi {
  requestId: string;
  correlationId: string;
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export function requestContext(request: Request): RequestContextForApi {
  return createRequestContext({ headers: request.headers });
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return (
    forwarded ||
    request.headers.get("x-real-ip")?.trim() ||
    "unknown"
  );
}

export function jsonResponse(
  body: unknown,
  status: number,
  requestId: string,
  rateLimit: RateLimitResult,
  extraHeaders: HeadersInit = {},
): Response {
  const headers = new Headers(extraHeaders);
  headers.set("content-type", "application/json");
  headers.set(REQUEST_ID_HEADER, requestId);
  for (const [key, value] of Object.entries(rateLimitHeaders(rateLimit))) {
    headers.set(key, value);
  }

  return new Response(JSON.stringify(body), {
    status,
    headers,
  });
}

export function errorResponse(
  code: ApiErrorCode,
  message: string,
  status: number,
  requestId: string,
  rateLimit: RateLimitResult,
  details?: FieldError[],
  extraHeaders: HeadersInit = {},
): Response {
  return jsonResponse(
    createErrorBody(code, message, requestId, details),
    status,
    requestId,
    rateLimit,
    extraHeaders,
  );
}
