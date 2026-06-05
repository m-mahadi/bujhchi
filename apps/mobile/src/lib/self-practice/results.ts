import type {
  SelfPracticeQuestionResult,
  SelfPracticeResultsResponse,
} from "@bujhchi/contracts";

import { apiGet, type ApiRequestDeps, type ApiResult } from "../api/client";

export type { SelfPracticeQuestionResult };

/**
 * Fetches the per-question self-practice results for a session the student owns.
 * A self-practice grade is released immediately (Block 43), so a `graded` row
 * carries `student_feedback` + `tags` as soon as the grading worker finishes.
 */
export async function fetchSelfPracticeResults(
  sessionId: string,
  deps?: ApiRequestDeps,
): Promise<ApiResult<SelfPracticeQuestionResult[]>> {
  const result = await apiGet<SelfPracticeResultsResponse>(
    `/api/v1/self-practice/sessions/${encodeURIComponent(sessionId)}/results`,
    deps,
  );
  if (!result.ok) {
    return result;
  }
  return { ok: true, data: result.data.results ?? [] };
}
