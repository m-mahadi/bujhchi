import type {
  SelfPracticeFileKind,
  SelfPracticeUploadResponse,
} from "@bujhchi/contracts";

import { apiPost, type ApiRequestDeps, type ApiResult } from "../api/client";

/**
 * PUTs a picked PDF's bytes to its short-lived signed Storage URL. Mirrors the
 * answer-page uploader: `fetch(uri)` resolves the local (cache) file into a Blob
 * the PUT streams, so the server never holds the bytes (Block 42 direct-to-
 * Storage). Requires the picker to copy into the cache dir so the uri is
 * fetchable. Injectable for tests.
 */
export type PutFileFn = (input: { signedUploadUrl: string; uri: string }) => Promise<{ ok: boolean }>;

const defaultPutFile: PutFileFn = async ({ signedUploadUrl, uri }) => {
  const file = await fetch(uri);
  const blob = await file.blob();
  const response = await fetch(signedUploadUrl, {
    method: "PUT",
    headers: { "Content-Type": blob.type || "application/pdf" },
    body: blob,
  });
  return { ok: response.ok };
};

export interface UploadSelfPracticeMaterialDeps extends ApiRequestDeps {
  putFile?: PutFileFn;
  makeKey?: () => string;
}

/**
 * Block 42 material upload: record the material (mints a signed Storage URL) ->
 * PUT the PDF bytes. Returns a discriminated result so the setup screen renders a
 * calm error without throwing.
 */
export async function uploadSelfPracticeMaterial(
  sessionId: string,
  fileKind: SelfPracticeFileKind,
  uri: string,
  deps: UploadSelfPracticeMaterialDeps = {},
): Promise<ApiResult<{ storage_path: string }>> {
  const putFile = deps.putFile ?? defaultPutFile;
  const makeKey = deps.makeKey ?? (() => `${Date.now()}-${Math.random().toString(36).slice(2)}`);

  const record = await apiPost<SelfPracticeUploadResponse>(
    `/api/v1/self-practice/sessions/${encodeURIComponent(sessionId)}/upload-material`,
    { body: { file_kind: fileKind }, idempotencyKey: makeKey() },
    deps,
  );
  if (!record.ok) {
    return record;
  }

  const result = await putFile({ signedUploadUrl: record.data.upload.signed_url, uri });
  if (!result.ok) {
    return { ok: false, code: "UPLOAD_FAILED", message: "The file failed to upload. Please retry." };
  }

  return { ok: true, data: { storage_path: record.data.storage_path } };
}
