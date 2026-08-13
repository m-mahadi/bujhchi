import { describe, expect, it } from "vitest";

import { uploadSelfPracticeMaterial } from "../src/lib/self-practice/material-upload";

const record = {
  session_id: "s1",
  file_kind: "question_paper",
  storage_path: "students/x/self-practice/s1/question-paper/f.pdf",
  status: "uploaded",
  upload: { bucket: "b", signed_url: "https://signed.example/put" },
};

const fetchImpl = (async () => ({ ok: true, status: 200, json: async () => record })) as unknown as typeof fetch;
const deps = { fetchImpl, getToken: async () => "t", baseUrl: "http://10.0.2.2:3000" };

describe("uploadSelfPracticeMaterial", () => {
  it("returns UPLOAD_FAILED instead of throwing when the byte upload throws", async () => {
    // Regression: uploadAsync throws (not just non-2xx) on flaky networks; an
    // uncaught throw aborted paper setup after the QP record, stranding the
    // session pending with no mark scheme.
    const result = await uploadSelfPracticeMaterial("s1", "question_paper", "file:///qp.pdf", {
      ...deps,
      putFile: async () => {
        throw new Error("network dropped mid-PUT");
      },
    });
    expect(result).toEqual({
      ok: false,
      code: "UPLOAD_FAILED",
      message: "The file failed to upload. Please retry.",
    });
  });

  it("succeeds when the byte upload succeeds", async () => {
    const result = await uploadSelfPracticeMaterial("s1", "question_paper", "file:///qp.pdf", {
      ...deps,
      putFile: async () => ({ ok: true }),
    });
    expect(result.ok).toBe(true);
  });
});
