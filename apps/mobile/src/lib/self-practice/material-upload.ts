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
  // RN's `fetch(uri).blob()` does NOT reliably read a local file's bytes on a
  // real device — it PUTs an empty/invalid body, so the object never lands in
  // Storage (the record succeeds but the file is missing). expo-file-system
  // streams the actual file to the signed URL. Lazy-imported so unit tests
  // (which inject putFile) never load the native module.
  const FileSystem = await import("expo-file-system/legacy");
  const result = await FileSystem.uploadAsync(signedUploadUrl, uri, {
    httpMethod: "PUT",
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    headers: { "Content-Type": "application/pdf" },
  });
  return { ok: result.status >= 200 && result.status < 300 };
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

  // uploadAsync (and the lazy native import) can THROW on flaky networks, not
  // just return a bad status — an uncaught throw here aborted the whole setup
  // flow after the QP record, leaving sessions stuck pending with no MS.
  let result: { ok: boolean };
  try {
    result = await putFile({ signedUploadUrl: record.data.upload.signed_url, uri });
  } catch {
    result = { ok: false };
  }
  if (!result.ok) {
    return { ok: false, code: "UPLOAD_FAILED", message: "The file failed to upload. Please retry." };
  }

  return { ok: true, data: { storage_path: record.data.storage_path } };
}
