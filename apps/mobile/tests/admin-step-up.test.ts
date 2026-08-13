import { describe, expect, it, vi } from "vitest";

import { runAdminStepUpMutation } from "../src/admin/lib/step-up";

const baseUrl = "http://10.0.2.2:3000";
const token = "admin-access-token";

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

describe("admin step-up mutation helper", () => {
  it("steps up, then sends the mutation with bearer, step-up, and idempotency headers", async () => {
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/api/v1/admin/step-up")) {
        expect(JSON.parse(String(init?.body))).toEqual({ password: "secret" });
        return jsonResponse(201, { step_up_token: "step-up-token", expires_at: "2026-07-02T00:00:00.000Z" });
      }
      expect(url).toBe(`${baseUrl}/api/v1/admin/credit-grants`);
      expect(JSON.parse(String(init?.body))).toEqual({ teacher_id: "teacher-1", amount: 10, reason: "beta" });
      return jsonResponse(201, { ok: true });
    });

    const result = await runAdminStepUpMutation(
      {
        password: "secret",
        path: "/api/v1/admin/credit-grants",
        body: { teacher_id: "teacher-1", amount: 10, reason: "beta" },
      },
      {
        fetchImpl: fetchImpl as unknown as typeof fetch,
        getToken: async () => token,
        baseUrl,
        randomUUID: () => "idem-1",
      },
    );

    expect(result.ok).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect((fetchImpl.mock.calls[0]?.[1] as RequestInit).headers).toMatchObject({
      Authorization: `Bearer ${token}`,
    });
    expect((fetchImpl.mock.calls[1]?.[1] as RequestInit).headers).toMatchObject({
      Authorization: `Bearer ${token}`,
      "X-Step-Up-Token": "step-up-token",
      "Idempotency-Key": "idem-1",
    });
  });
});
