export type ClientPlatform = "web" | "android" | "ios";

export type ApiSuccess<T> = {
  ok: true;
  data: T;
  requestId: string;
};

export type ApiError = {
  ok: false;
  error: {
    code: string;
    message: string;
  };
  requestId: string;
};

export type ApiResponse<T> = ApiSuccess<T> | ApiError;

export {
  canonicalizeJson,
  parsePasswordResetRequest,
  parseSignupRequest,
} from "./auth";
export { JOIN_CODE_PATTERN, parseCreateBatchRequest } from "./classrooms";
export type {
  FieldError,
  PasswordResetRequest,
  PasswordResetResponse,
  SignupParseResult,
  SignupRequest,
  StudentSignupRequest,
  StudentSignupResponse,
  TeacherSignupRequest,
  TeacherSignupResponse,
} from "./auth";
export type {
  CreateBatchParseResult,
  CreateBatchRequest,
  CreateBatchResponse,
  RegenerateJoinCodeResponse,
} from "./classrooms";
