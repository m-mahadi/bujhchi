import type { FinalizeUploadResponse, InitiateUploadResponse } from "@bujhchi/contracts";

import { apiPost, type ApiRequestDeps, type ApiResult } from "../api/client";
import type { CapturedAnswer } from "../capture/types";

/**
 * PUTs a single page's bytes to its short-lived signed Storage URL. Mirrors the
 * self-practice uploader: on RN `fetch(uri)` resolves the local file into a Blob
 * the PUT streams, so the server never holds the bytes (Block 25 direct-to-
 * Storage). Injectable for tests.
 */
export type PutPageFn = (input: { signedUploadUrl: string; uri: string }) => Promise<{ ok: boolean }>;

const defaultPutPage: PutPageFn = async ({ signedUploadUrl, uri }) => {
  const file = await fetch(uri);
  const blob = await file.blob();
  const response = await fetch(signedUploadUrl, {
    method: "PUT",
    headers: { "Content-Type": blob.type || "image/jpeg" },
    body: blob,
  });
  return { ok: response.ok };
};

export interface UploadDeliveryAnswerDeps extends ApiRequestDeps {
  putPage?: PutPageFn;
  makeKey?: () => string;
}

/**
 * Block 25 batch-assignment answer upload: initiate (mint signed URLs for a
 * submission_answer) -> PUT each captured page in order -> finalize. Returns a
 * discriminated result so the capture flow renders a calm error without throwing.
 */
export async function uploadDeliveryAnswer(
  submissionAnswerId: string,
  answer: CapturedAnswer,
  deps: UploadDeliveryAnswerDeps = {},
): Promise<ApiResult<{ answer_upload_id: string }>> {
  const putPage = deps.putPage ?? defaultPutPage;
  const makeKey = deps.makeKey ?? (() => `${Date.now()}-${Math.random().toString(36).slice(2)}`);

  if (answer.pages.length === 0) {
    return { ok: false, code: "NO_PAGES", message: "Add at least one page before uploading." };
  }

  const initiate = await apiPost<InitiateUploadResponse>(
    "/api/v1/uploads/initiate",
    {
      body: { submission_answer_id: submissionAnswerId, page_count: answer.pages.length },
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
    const result = await putPage({
      signedUploadUrl: orderedUrls[i]!.signed_upload_url,
      uri: orderedPages[i]!.uri,
    });
    if (!result.ok) {
      return { ok: false, code: "UPLOAD_FAILED", message: "A page failed to upload. Please retry." };
    }
  }

  const finalize = await apiPost<FinalizeUploadResponse>(
    `/api/v1/uploads/${encodeURIComponent(initiate.data.answer_upload_id)}/finalize`,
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
