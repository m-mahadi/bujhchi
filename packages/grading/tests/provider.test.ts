import type { GradingContext } from "@bujhchi/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ACTIVE_PROMPT_VERSION, buildGradingPrompt } from "../src";
import { createVertexGeminiProvider } from "../src/provider";

const pngBuffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00]);

function createContext(modelId: string): GradingContext {
  return {
    question_text: "State Newton's second law.",
    question_max_marks: 2,
    mark_scheme_text: "F = ma",
    answer_images: [pngBuffer],
    prompt_version: ACTIVE_PROMPT_VERSION,
    model_id: modelId,
  };
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("createVertexGeminiProvider prompt caching", () => {
  const originalAccessToken = process.env.VERTEX_ACCESS_TOKEN;

  beforeEach(() => {
    process.env.VERTEX_ACCESS_TOKEN = "test-access-token";
  });

  afterEach(() => {
    if (originalAccessToken === undefined) {
      delete process.env.VERTEX_ACCESS_TOKEN;
    } else {
      process.env.VERTEX_ACCESS_TOKEN = originalAccessToken;
    }
    vi.unstubAllGlobals();
  });

  it("creates explicit cached content and sends only per-question text plus images fresh", async () => {
    const modelId = "gemini-3.1-flash-lite-provider-test-one";
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, {
          name: "projects/123/locations/global/cachedContents/cache-one",
          expireTime: "2099-01-01T00:00:00Z",
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          candidates: [{ content: { parts: [{ text: "{\"ok\":true}" }] } }],
          usageMetadata: {
            promptTokenCount: 1200,
            cachedContentTokenCount: 900,
          },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const ctx = createContext(modelId);
    const provider = createVertexGeminiProvider({
      projectId: "bujhchi-test",
      location: "global",
      defaultModel: modelId,
      fallbackModel: modelId,
    });
    const messages = buildGradingPrompt(ctx);
    const result = await provider.generate(ctx, messages);

    expect(fetchMock).toHaveBeenCalledTimes(2);

    const createRequest = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as Record<
      string,
      unknown
    >;
    expect(createRequest.ttl).toBe("3600s");
    expect(createRequest.model).toBe(
      "projects/bujhchi-test/locations/global/publishers/google/models/gemini-3.1-flash-lite-provider-test-one",
    );
    expect(
      (createRequest.systemInstruction as { parts: Array<{ text?: string }> }).parts[0]?.text,
    ).toContain("You are an exam marker.");
    const cachedPromptText = (
      ((createRequest.contents as Array<{ parts: Array<{ text?: string }> }>)[0]?.parts ?? [])[0]
        ?.text ?? ""
    );
    expect(cachedPromptText).toContain('"output_schema"');
    expect(cachedPromptText).toContain('"instruction"');
    expect(cachedPromptText).not.toContain('"question_text"');

    const generateRequest = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body)) as Record<
      string,
      unknown
    >;
    expect(generateRequest.cachedContent).toBe(
      "projects/123/locations/global/cachedContents/cache-one",
    );
    expect(generateRequest.systemInstruction).toBeUndefined();
    const freshPromptText = (
      ((generateRequest.contents as Array<{ parts: Array<{ text?: string }> }>)[0]?.parts ?? [])[0]
        ?.text ?? ""
    );
    expect(freshPromptText).toContain('"question_text"');
    expect(freshPromptText).toContain('"mark_scheme_text"');
    expect(freshPromptText).toContain('"max_marks"');
    expect(freshPromptText).not.toContain('"output_schema"');
    expect(
      ((generateRequest.contents as Array<{ parts: Array<unknown> }>)[0]?.parts ?? []).length,
    ).toBe(2);

    expect(result.prompt_cache).toMatchObject({
      mode: "explicit",
      cache_name: "projects/123/locations/global/cachedContents/cache-one",
      refreshed: true,
    });
    expect(result.usage_metadata?.cachedContentTokenCount).toBe(900);
  });

  it("recreates the cache and retries once when the cached handle 404s", async () => {
    const modelId = "gemini-3.1-flash-lite-provider-test-two";
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, {
          name: "projects/123/locations/global/cachedContents/cache-stale",
          expireTime: "2099-01-01T00:00:00Z",
        }),
      )
      .mockResolvedValueOnce(
        new Response('{"error":{"message":"cachedContents/cache-stale not found"}}', {
          status: 404,
          headers: { "content-type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          name: "projects/123/locations/global/cachedContents/cache-fresh",
          expireTime: "2099-01-01T00:00:00Z",
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          candidates: [{ content: { parts: [{ text: "{\"ok\":true}" }] } }],
          usageMetadata: {
            promptTokenCount: 1180,
            cachedContentTokenCount: 910,
          },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const ctx = createContext(modelId);
    const provider = createVertexGeminiProvider({
      projectId: "bujhchi-test",
      location: "global",
      defaultModel: modelId,
      fallbackModel: modelId,
    });
    const result = await provider.generate(ctx, buildGradingPrompt(ctx));

    expect(fetchMock).toHaveBeenCalledTimes(4);
    const retriedGenerateRequest = JSON.parse(
      String(fetchMock.mock.calls[3]?.[1]?.body),
    ) as Record<string, unknown>;
    expect(retriedGenerateRequest.cachedContent).toBe(
      "projects/123/locations/global/cachedContents/cache-fresh",
    );
    expect(result.prompt_cache).toMatchObject({
      mode: "explicit",
      cache_name: "projects/123/locations/global/cachedContents/cache-fresh",
      refreshed: true,
    });
  });
});
