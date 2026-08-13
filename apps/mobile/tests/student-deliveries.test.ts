import { describe, expect, it, vi } from "vitest";

import { apiGet } from "../src/lib/api/client";
import { fetchStudentDeliveries, formatDeadline } from "../src/lib/student/deliveries";
import { fetchStudentQuestionPdf } from "../src/lib/student/question-pdf";

const baseUrl = "http://10.0.2.2:3000";
const token = "test-access-token";

/** Builds a fetch stand-in returning the given status + JSON body. */
function fakeFetch(status: number, body: unknown): typeof fetch {
  return (async () => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  })) as unknown as typeof fetch;
}

describe("mobile api client", () => {
  it("sends the bearer token to the right URL and returns the parsed body on success", async () => {
    const fetchImpl = vi.fn(fakeFetch(200, { hello: "world" }));
    const result = await apiGet<{ hello: string }>("/api/v1/student/deliveries", {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      getToken: async () => token,
      baseUrl,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data).toEqual({ hello: "world" });
    }
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe(`${baseUrl}/api/v1/student/deliveries`);
    expect((init as RequestInit).headers).toMatchObject({
      Authorization: `Bearer ${token}`,
    });
  });

  it("maps an error envelope to a discriminated failure", async () => {
    const result = await apiGet("/api/v1/student/deliveries/x", {
      fetchImpl: fakeFetch(404, { error: { code: "DELIVERY_NOT_FOUND", message: "nope" } }),
      getToken: async () => token,
      baseUrl,
    });

    expect(result).toEqual({ ok: false, code: "DELIVERY_NOT_FOUND", message: "nope" });
  });

  it("short-circuits to UNAUTHORIZED without calling fetch when there is no token", async () => {
    const fetchImpl = vi.fn(fakeFetch(200, {}));
    const result = await apiGet("/api/v1/student/deliveries", {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      getToken: async () => null,
      baseUrl,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("UNAUTHORIZED");
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("maps a thrown fetch (offline) to NETWORK_ERROR", async () => {
    const result = await apiGet("/api/v1/student/deliveries", {
      fetchImpl: (async () => {
        throw new TypeError("network down");
      }) as unknown as typeof fetch,
      getToken: async () => token,
      baseUrl,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("NETWORK_ERROR");
    }
  });
});

describe("fetchStudentDeliveries", () => {
  it("unwraps the deliveries array from the response envelope", async () => {
    const item = {
      delivery_id: "d1",
      assignment_title: "KVL practice",
      batch_name: "AS Physics",
      deadline: "2026-06-10T12:00:00.000Z",
      submission_status: "not_started",
      question_count: 2,
      total_max_marks: 8,
    };
    const result = await fetchStudentDeliveries({
      fetchImpl: fakeFetch(200, { deliveries: [item] }),
      getToken: async () => token,
      baseUrl,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data).toEqual([item]);
    }
  });

  it("propagates failures", async () => {
    const result = await fetchStudentDeliveries({
      fetchImpl: fakeFetch(401, { error: { code: "UNAUTHORIZED", message: "Please sign in again." } }),
      getToken: async () => token,
      baseUrl,
    });
    expect(result.ok).toBe(false);
  });
});

describe("formatDeadline", () => {
  it("formats a valid ISO timestamp into a non-ISO local string", () => {
    const iso = "2026-06-10T12:00:00.000Z";
    const formatted = formatDeadline(iso);
    expect(formatted.length).toBeGreaterThan(0);
    expect(formatted).not.toBe(iso);
  });

  it("returns the raw input when it cannot be parsed", () => {
    expect(formatDeadline("not-a-date")).toBe("not-a-date");
  });
});

describe("fetchStudentQuestionPdf", () => {
  it("loads the signed question PDF URL by submission answer id", async () => {
    const body = {
      signed_url: "https://example.test/question.pdf",
      expires_in_seconds: 120,
    };

    const result = await fetchStudentQuestionPdf("answer-123", {
      fetchImpl: fakeFetch(200, body),
      getToken: async () => token,
      baseUrl,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data).toEqual(body);
    }
  });

  it("propagates question-pdf failures", async () => {
    const result = await fetchStudentQuestionPdf("answer-123", {
      fetchImpl: fakeFetch(404, {
        error: { code: "QUESTION_PDF_NOT_FOUND", message: "Question PDF was not found." },
      }),
      getToken: async () => token,
      baseUrl,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("QUESTION_PDF_NOT_FOUND");
    }
  });
});
