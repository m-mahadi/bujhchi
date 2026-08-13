import { describe, expect, it, vi } from "vitest";

import type { CapturedAnswer } from "../src/lib/capture/types";
import { uploadSelfPracticeAnswer } from "../src/lib/self-practice/upload";

const baseUrl = "http://10.0.2.2:3000";
const token = "test-access-token";

function answer(pageCount: number): CapturedAnswer {
  return {
    question_number: "1",
    pages: Array.from({ length: pageCount }, (_, i) => ({
      page_index: i,
      uri: `file:///page-${i}.jpg`,
      file_size_bytes: 1000,
      width: 800,
      height: 1000,
    })),
  };
}

/** Routes initiate -> finalize POSTs to scripted JSON responses by URL suffix. */
function scriptedFetch(responses: { initiate: unknown; finalize: unknown }): typeof fetch {
  return (async (url: string) => {
    const body = url.endsWith("/initiate") ? responses.initiate : responses.finalize;
    return { ok: true, status: 200, json: async () => body };
  }) as unknown as typeof fetch;
}

describe("uploadSelfPracticeAnswer", () => {
  it("initiates, PUTs each page in order, then finalizes", async () => {
    const putPage = vi.fn(async (_input: { signedUploadUrl: string; uri: string }) => ({ ok: true }));
    const fetchImpl = scriptedFetch({
      initiate: {
        self_practice_answer_id: "a1",
        answer_upload_id: "u1",
        upload_urls: [
          { page_index: 1, signed_upload_url: "https://s/1", answer_upload_image_id: "i1" },
          { page_index: 0, signed_upload_url: "https://s/0", answer_upload_image_id: "i0" },
        ],
      },
      finalize: { answer_upload_id: "u1", status: "uploaded" },
    });

    const result = await uploadSelfPracticeAnswer("sess1", answer(2), {
      fetchImpl,
      getToken: async () => token,
      baseUrl,
      putPage,
      makeKey: () => "k",
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.answer_upload_id).toBe("u1");
    }
    // PUTs happen in page_index order (0 then 1), matching the sorted pages.
    expect(putPage).toHaveBeenCalledTimes(2);
    expect(putPage.mock.calls[0]![0]).toMatchObject({ signedUploadUrl: "https://s/0", uri: "file:///page-0.jpg" });
    expect(putPage.mock.calls[1]![0]).toMatchObject({ signedUploadUrl: "https://s/1", uri: "file:///page-1.jpg" });
  });

  it("returns NO_PAGES when there is nothing to upload", async () => {
    const result = await uploadSelfPracticeAnswer("sess1", answer(0), {
      fetchImpl: scriptedFetch({ initiate: {}, finalize: {} }),
      getToken: async () => token,
      baseUrl,
    });
    expect(result).toMatchObject({ ok: false, code: "NO_PAGES" });
  });

  it("aborts (no finalize) when a page PUT fails", async () => {
    const finalizeSpy = vi.fn();
    const fetchImpl = (async (url: string) => {
      if (url.endsWith("/finalize")) {
        finalizeSpy();
      }
      return {
        ok: true,
        status: 200,
        json: async () =>
          url.endsWith("/initiate")
            ? {
                self_practice_answer_id: "a1",
                answer_upload_id: "u1",
                upload_urls: [{ page_index: 0, signed_upload_url: "https://s/0", answer_upload_image_id: "i0" }],
              }
            : { answer_upload_id: "u1", status: "uploaded" },
      };
    }) as unknown as typeof fetch;

    const result = await uploadSelfPracticeAnswer("sess1", answer(1), {
      fetchImpl,
      getToken: async () => token,
      baseUrl,
      putPage: async () => ({ ok: false }),
      makeKey: () => "k",
    });

    expect(result).toMatchObject({ ok: false, code: "UPLOAD_FAILED" });
    expect(finalizeSpy).not.toHaveBeenCalled();
  });

  it("propagates an initiate failure unchanged", async () => {
    const result = await uploadSelfPracticeAnswer("sess1", answer(1), {
      fetchImpl: (async () => ({
        ok: false,
        status: 404,
        json: async () => ({ error: { code: "SELF_PRACTICE_QUESTION_NOT_FOUND", message: "no" } }),
      })) as unknown as typeof fetch,
      getToken: async () => token,
      baseUrl,
      putPage: async () => ({ ok: true }),
      makeKey: () => "k",
    });
    expect(result).toMatchObject({ ok: false, code: "SELF_PRACTICE_QUESTION_NOT_FOUND" });
  });
});
