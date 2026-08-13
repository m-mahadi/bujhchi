import type { StudentQuestionPdfResponse } from "@bujhchi/contracts";

import { apiGet, type ApiRequestDeps, type ApiResult } from "../api/client";

export async function fetchStudentQuestionPdf(
  submissionAnswerId: string,
  deps?: ApiRequestDeps,
): Promise<ApiResult<StudentQuestionPdfResponse>> {
  return apiGet<StudentQuestionPdfResponse>(
    `/api/v1/student/question-pdf/${encodeURIComponent(submissionAnswerId)}`,
    deps,
  );
}
