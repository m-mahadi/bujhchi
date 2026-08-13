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
export {
  ASSIGNMENT_FILE_KINDS,
  ASSIGNMENT_MARK_SCHEME_BUCKET,
  ASSIGNMENT_QUESTION_PAPER_BUCKET,
  bucketForAssignmentFileKind,
  kindDirectoryForAssignmentFileKind,
  parseConfirmQuestionsRequest,
  parseCreateAssignmentRequest,
  parseDeliverAssignmentRequest,
  parseUploadMaterialRequest,
} from "./assignments";
export { JOIN_CODE_PATTERN, parseCreateBatchRequest, parseJoinBatchRequest } from "./classrooms";
export {
  parseCreateTeacherAssignmentFromBankRequest,
  parseGenerateTeacherBankSetRequest,
  parseTeacherBankQuestionDetailsRequest,
} from "./teacher";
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
  AssignmentFileKind,
  ConfirmQuestionItem,
  ConfirmQuestionsParseResult,
  ConfirmQuestionsRequest,
  ConfirmQuestionsResponse,
  CreateAssignmentParseResult,
  CreateAssignmentRequest,
  CreateAssignmentResponse,
  DeliveredQuestionSnapshot,
  DeliverAssignmentParseResult,
  DeliverAssignmentRequest,
  DeliverAssignmentResponse,
  DeliveryGradingQuestionSnapshot,
  DeliveryGradingSnapshot,
  MaterialReadUrlsResponse,
  PaperMatchReview,
  QuestionsSnapshot,
  QuestionReviewItem,
  QuestionReviewResponse,
  UploadMaterialParseResult,
  UploadMaterialRequest,
  UploadMaterialResponse,
} from "./assignments";
export type {
  CreateBatchParseResult,
  CreateBatchRequest,
  CreateBatchResponse,
  EnrollmentActionResponse,
  JoinBatchParseResult,
  JoinBatchRequest,
  JoinBatchResponse,
  RegenerateJoinCodeResponse,
  StudentBatchSummary,
  StudentBatchesResponse,
} from "./classrooms";
export type {
  StudentDeliveryDetailResponse,
  StudentDeliveryListItem,
  StudentDeliveryListResponse,
  StudentDeliveryQuestion,
  StudentQuestionPdfResponse,
} from "./student";
export type {
  CreateTeacherAssignmentFromBankParseResult,
  CreateTeacherAssignmentFromBankRequest,
  CreateTeacherAssignmentFromBankResponse,
  GenerateTeacherBankSetParseResult,
  GenerateTeacherBankSetRequest,
  GenerateTeacherBankSetResponse,
  TeacherBankQuestionDetailsParseResult,
  TeacherBankQuestionDetailsRequest,
  TeacherBankQuestionDetailsResponse,
  TeacherQuestionBankDetail,
  TeacherQuestionBankPdfResponse,
  TeacherQuestionBankPreview,
  TeacherQuestionBankSubject,
  TeacherQuestionBankSubjectsResponse,
  TeacherQuestionBankTopic,
  TeacherQuestionBankTopicsResponse,
  TeacherBatchDelivery,
  TeacherBatchDetailResponse,
  TeacherBatchPendingEnrollment,
  TeacherBatchRosterStudent,
  TeacherBillingResponse,
  TeacherBillingSummary,
  TeacherDeliveriesResponse,
  TeacherDeliveryListItem,
  TeacherHomeAssignment,
  TeacherHomeBatch,
  TeacherHomeDelivery,
  TeacherHomePlan,
  TeacherHomeResponse,
  TeacherReceipt,
  TeacherResultCell,
  TeacherResultColumn,
  TeacherResultRow,
  TeacherResultRowStatus,
  TeacherResultsResponse,
} from "./teacher";
export type { SignedEvidenceUrlResponse } from "./evidence";
export { parseAnswerAnnotationsRequest, parseMcqGradeRequest, parseMcqKeyRequest, parseOnlineAnswerRequest, parseOnlineAssignmentRequest, parseRubricItemRequest, parseRubricMarkRequest } from "./grading";
export type { AnswerAnnotation } from "./grading";
export {
  isStudentProductType,
  isTeacherProductType,
  parseCreateOrderRequest,
  productBeneficiaryRole,
  STUDENT_PRODUCT_TYPES,
  TEACHER_PRODUCT_TYPES,
} from "./payments";
export type {
  CheckoutInitiatedResponse,
  CreateOrderParseResult,
  CreateOrderRequest,
  CreateOrderResponse,
  OrderChannel,
  OrderItemSnapshot,
  PayerType,
  ProductType,
  PurchaseType,
  StudentProductType,
  StudentPurchaseType,
  TeacherProductType,
  TeacherPurchaseType,
} from "./payments";
export {
  ACTIVE_PRICE_BOOK_VERSION,
  PRICE_BOOK_STUDENT_V1,
  PRICE_BOOK_V1,
  PRICE_BOOK_VERSION_V1,
  resolvePriceBookEntry,
} from "./price-book";
export type { PriceBookEntry, ResolvedPriceBookEntry } from "./price-book";
export {
  bucketForSelfPracticeFileKind,
  kindDirectoryForSelfPracticeFileKind,
  parseCreateSessionRequest,
  parseSelfPracticeFinalizeAnswerUploadRequest,
  parseSelfPracticeInitiateAnswerUploadRequest,
  parseSelfPracticeUploadRequest,
  parseShareSessionRequest,
  SELF_PRACTICE_FILE_KINDS,
  SELF_PRACTICE_MARK_SCHEME_BUCKET,
  SELF_PRACTICE_QUESTION_PAPER_BUCKET,
  SELF_PRACTICE_SESSION_TYPES,
  SELF_PRACTICE_SETUP_STATUSES,
} from "./self-practice";
export type {
  CreateSessionParseResult,
  CreateSessionRequest,
  CreateSessionResponse,
  DeleteSessionResponse,
  ExtractedSelfPracticeQuestion,
  SelfPracticeFileKind,
  SelfPracticeFinalizeAnswerUploadParseResult,
  SelfPracticeFinalizeAnswerUploadRequest,
  SelfPracticeFinalizeAnswerUploadResponse,
  SelfPracticeInitiateAnswerUploadParseResult,
  SelfPracticeInitiateAnswerUploadRequest,
  SelfPracticeInitiateAnswerUploadResponse,
  SelfPracticeInitiateAnswerUploadUrl,
  SelfPracticeQuestionResult,
  SelfPracticeResultsResponse,
  RevokeShareResult,
  ShareResult,
  ShareSessionParseResult,
  ShareSessionRequest,
  SelfPracticeSessionListItem,
  SelfPracticeSessionListResponse,
  SelfPracticeSubpartResult,
  SelfPracticeSessionStatusResponse,
  SelfPracticeSessionType,
  SelfPracticeSetupStatus,
  SelfPracticeStartSetupResponse,
  SelfPracticeUploadParseResult,
  SelfPracticeUploadRequest,
  SelfPracticeUploadResponse,
} from "./self-practice";
export {
  parseFinalizeUploadRequest,
  parseInitiateUploadRequest,
} from "./uploads";
export type {
  ReopenSubmissionResponse,
  SubmitSubmissionResponse,
} from "./submissions";
export type {
  FinalizeUploadParseResult,
  FinalizeUploadRequest,
  FinalizeUploadResponse,
  InitiateUploadParseResult,
  InitiateUploadRequest,
  InitiateUploadResponse,
  InitiateUploadUrl,
} from "./uploads";
