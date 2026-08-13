const REQUEST_ID_HEADER_LOWER = "x-request-id";

export const REQUEST_ID_HEADER = "X-Request-Id";

export type RequestContextHeaders =
  | { get(name: string): string | null | undefined }
  | Record<string, string | string[] | undefined>;

export interface RequestContextInit {
  headers?: RequestContextHeaders;
  requestId?: string | null | undefined;
}

export interface RequestContext {
  requestId: string;
  /**
   * Matches the HTTP `X-Request-Id` value for downstream `correlation_id` use.
   */
  correlationId: string;
}

function normalizeRequestId(value: string | string[] | null | undefined): string | undefined {
  if (Array.isArray(value)) {
    return normalizeRequestId(value[0]);
  }

  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function getRequestIdFromHeaders(
  headers: RequestContextHeaders | undefined,
): string | undefined {
  if (!headers) {
    return undefined;
  }

  if ("get" in headers && typeof headers.get === "function") {
    return normalizeRequestId(
      headers.get(REQUEST_ID_HEADER) ?? headers.get(REQUEST_ID_HEADER_LOWER),
    );
  }

  const headerRecord = headers as Record<string, string | string[] | undefined>;

  return normalizeRequestId(
    headerRecord[REQUEST_ID_HEADER] ?? headerRecord[REQUEST_ID_HEADER_LOWER],
  );
}

export function generateRequestId(): string {
  const randomUuid = globalThis.crypto?.randomUUID?.bind(globalThis.crypto);

  if (!randomUuid) {
    throw new Error("crypto.randomUUID() is unavailable in this runtime.");
  }

  return randomUuid();
}

export function createRequestContext(
  init: RequestContextInit = {},
): RequestContext {
  const requestId =
    normalizeRequestId(init.requestId) ??
    getRequestIdFromHeaders(init.headers) ??
    generateRequestId();

  return {
    requestId,
    correlationId: requestId,
  };
}
