import type {
  SelfPracticeFinalizeAnswerUploadResponse,
  SelfPracticeInitiateAnswerUploadResponse,
} from "@bujhchi/contracts";

import { apiPost, type ApiRequestDeps, type ApiResult } from "../api/client";
import type { CapturedAnswer } from "../capture/types";

/**
 * PUTs a single page's bytes to its short-lived signed Storage URL. On React
 * Native, `fetch(uri)` resolves the local file into a Blob the upload PUT can
 * stream — the server never holds the bytes (Block 25 direct-to-Storage).
 * Injectable for tests.
 */
export type PutPageFn = (input: {
  signedUploadUrl: string;
  uri: string;
}) => Promise<{ ok: boolean }>;

const defaultPutPage: PutPageFn = async ({ signedUploadUrl, uri }) => {
  // RN's `fetch(uri).blob()` does NOT reliably read a local file's bytes on a
  // real device — it PUTs an empty body, so the answer page never reaches
  // Storage and grading has nothing to grade. expo-file-system streams the real
  // file. Lazy-imported so unit tests (which inject putPage) stay hermetic.
  const FileSystem = await import("expo-file-system/legacy");
  const result = await FileSystem.uploadAsync(signedUploadUrl, uri, {
    httpMethod: "PUT",
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    headers: { "Content-Type": "image/jpeg" },
  });
  return { ok: result.status >= 200 && result.status < 300 };
};

export interface UploadSelfPracticeAnswerDeps extends ApiRequestDeps {
  /** Injectable page uploader; defaults to a direct PUT of the file blob. */
  putPage?: PutPageFn;
  /** Injectable idempotency key generator (tests want deterministic keys). */
  makeKey?: () => string;
}

/**
 * Orchestrates the Block 43 self-practice answer upload: initiate (mint signed
 * URLs) -> PUT each captured page in order -> finalize (which enqueues grading).
 * Pure control flow over injected effects; returns a discriminated result so the
 * capture screen can render a calm error without throwing.
 */
export async function uploadSelfPracticeAnswer(
  sessionId: string,
  answer: CapturedAnswer,
  deps: UploadSelfPracticeAnswerDeps = {},
): Promise<ApiResult<{ answer_upload_id: string }>> {
  const putPage = deps.putPage ?? defaultPutPage;
  const makeKey =
    deps.makeKey ?? (() => `${Date.now()}-${Math.random().toString(36).slice(2)}`);

  if (answer.pages.length === 0) {
    return { ok: false, code: "NO_PAGES", message: "Add at least one page before uploading." };
  }

  const initiate = await apiPost<SelfPracticeInitiateAnswerUploadResponse>(
    `/api/v1/self-practice/sessions/${encodeURIComponent(sessionId)}/answers/initiate`,
    {
      body: { question_number: answer.question_number, page_count: answer.pages.length },
      idempotencyKey: makeKey(),
    },
    deps,
  );
  if (!initiate.ok) {
    return initiate;
  }

  const orderedUrls = [...initiate.data.upload_urls].sort((a, b) => a.page_index - b.page_index);
  const orderedPages = [...answer.pages].sort((a, b) => a.page_index - b.page_index);

  if (orderedUrls.length !== orderedPages.length) {
    return { ok: false, code: "UPLOAD_URL_MISMATCH", message: "Upload could not be prepared. Please retry." };
  }

  for (let i = 0; i < orderedUrls.length; i += 1) {
    // uploadAsync can throw (not just fail) on flaky networks — surface it as
    // the same retryable error instead of aborting the flow.
    let result: { ok: boolean };
    try {
      result = await putPage({
        signedUploadUrl: orderedUrls[i]!.signed_upload_url,
        uri: orderedPages[i]!.uri,
      });
    } catch {
      result = { ok: false };
    }
    if (!result.ok) {
      return { ok: false, code: "UPLOAD_FAILED", message: "A page failed to upload. Please retry." };
    }
  }

  const finalize = await apiPost<SelfPracticeFinalizeAnswerUploadResponse>(
    `/api/v1/self-practice/sessions/${encodeURIComponent(sessionId)}/answers/${encodeURIComponent(
      initiate.data.answer_upload_id,
    )}/finalize`,
    {
      body: { answer_upload_id: initiate.data.answer_upload_id, pages_uploaded: orderedPages.length },
      idempotencyKey: makeKey(),
    },
    deps,
  );
  if (!finalize.ok) {
    return finalize;
  }

  return { ok: true, data: { answer_upload_id: finalize.data.answer_upload_id } };
}
