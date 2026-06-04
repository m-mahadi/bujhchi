import type { FieldError } from "@bujhchi/contracts";

export type ApiErrorCode =
  | "VALIDATION_FAILED"
  | "IDEMPOTENCY_KEY_REQUIRED"
  | "IDEMPOTENCY_KEY_REUSED"
  | "IDEMPOTENCY_IN_PROGRESS"
  | "EMAIL_ALREADY_REGISTERED"
  | "SIGNUP_DISABLED"
  | "RATE_LIMIT_EXCEEDED"
  | "AUTH_PROVIDER_UNAVAILABLE"
  | "PROFILE_CREATE_FAILED"
  | "COMPENSATION_PENDING"
  | "PASSWORD_RESET_UNAVAILABLE"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "BATCH_NOT_FOUND"
  | "JOIN_CODE_GENERATION_FAILED"
  | "JOIN_CODE_INVALID"
  | "ENROLLMENT_NOT_FOUND"
  | "ENROLLMENT_NOT_PENDING"
  | "ALREADY_ENROLLED"
  | "ENROLLMENT_REMOVED"
  | "ASSIGNMENT_NOT_FOUND"
  | "ASSIGNMENT_ALREADY_DELIVERED"
  | "DELIVERY_NOT_FOUND"
  | "DELIVERY_CLOSED"
  | "REOPEN_NOT_ALLOWED"
  | "UPLOAD_WINDOW_CLOSED"
  | "EXTRACTION_NOT_READY"
  | "MATERIAL_NOT_READY"
  | "STORAGE_UPLOAD_URL_FAILED"
  | "STORAGE_READ_URL_FAILED"
  | "EVIDENCE_NOT_FOUND"
  | "INVALID_PRODUCT_TYPE"
  | "ORDER_NOT_FOUND"
  | "ORDER_FORBIDDEN"
  | "ORDER_NOT_CHECKOUTABLE"
  | "GATEWAY_INIT_FAILED"
  | "WEBHOOK_SIGNATURE_INVALID"
  | "WEBHOOK_AMOUNT_MISMATCH"
  | "WEBHOOK_ATTEMPT_MISMATCH"
  | "WEBHOOK_ORDER_NOT_FOUND"
  | "WEBHOOK_ORDER_NOT_FULFILLABLE"
  | "WEBHOOK_NOT_CONFIGURED"
  | "STEP_UP_REQUIRED"
  | "STEP_UP_FAILED"
  | "TEACHER_NOT_FOUND"
  | "ORDER_NOT_REFUNDABLE"
  | "ADMIN_EMAIL_TAKEN"
  | "DEAD_LETTER_NOT_FOUND"
  | "DEAD_LETTER_NOT_RETRYABLE"
  | "INTERNAL_ERROR";

export interface ApiErrorBody {
  error: {
    code: ApiErrorCode;
    message: string;
    details?: FieldError[];
    request_id: string;
  };
}

export function createErrorBody(
  code: ApiErrorCode,
  message: string,
  requestId: string,
  details?: FieldError[],
): ApiErrorBody {
  return {
    error: {
      code,
      message,
      ...(details && details.length > 0 ? { details } : {}),
      request_id: requestId,
    },
  };
}
