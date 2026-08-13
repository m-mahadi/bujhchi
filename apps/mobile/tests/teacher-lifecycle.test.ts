import { describe, expect, it, vi } from "vitest";

import {
  cancelTeacherDelivery,
  duplicateTeacherAssignment,
  restoreTeacherDelivery,
  updateTeacherDeliveryDeadline,
} from "../src/lib/teacher/lifecycle";

const baseUrl = "http://10.0.2.2:3000";
const token = "teacher-access-token";

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

describe("teacher lifecycle helpers", () => {
  it("posts cancel, deadline, restore, and duplicate mutations with bearer auth", async () => {
    const deadline = "2026-07-04T12:00:00.000Z";
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      expect((init?.headers as Record<string, string>).Authorization).toBe(`Bearer ${token}`);

      if (url.endsWith("/cancel")) {
        expect(JSON.parse(String(init?.body))).toEqual({});
        return jsonResponse(200, { delivery_id: "delivery-1", status: "cancelled" });
      }
      if (url.endsWith("/deadline")) {
        expect(JSON.parse(String(init?.body))).toEqual({ deadline });
        return jsonResponse(200, { delivery_id: "delivery-1", status: "published", deadline });
      }
      if (url.endsWith("/restore")) {
        expect(JSON.parse(String(init?.body))).toEqual({});
        return jsonResponse(200, { delivery_id: "delivery-1", status: "published" });
      }

      expect(url).toBe(`${baseUrl}/api/v1/teacher/assignments/assignment-1/duplicate`);
      expect(JSON.parse(String(init?.body))).toEqual({});
      expect((init?.headers as Record<string, string>)["Idempotency-Key"]).toBeTruthy();
      return jsonResponse(201, { assignment_id: "copy-1", title: "Copy" });
    });
    const deps = { fetchImpl: fetchImpl as unknown as typeof fetch, getToken: async () => token, baseUrl };

    await expect(cancelTeacherDelivery("delivery-1", deps)).resolves.toEqual({
      ok: true,
      data: { delivery_id: "delivery-1", status: "cancelled" },
    });
    await expect(updateTeacherDeliveryDeadline("delivery-1", deadline, deps)).resolves.toEqual({
      ok: true,
      data: { delivery_id: "delivery-1", status: "published", deadline },
    });
    await expect(restoreTeacherDelivery("delivery-1", {}, deps)).resolves.toEqual({
      ok: true,
      data: { delivery_id: "delivery-1", status: "published" },
    });
    await expect(duplicateTeacherAssignment("assignment-1", deps)).resolves.toEqual({
      ok: true,
      data: { assignment_id: "copy-1", title: "Copy" },
    });
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });

  it("maps error envelopes without throwing", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(409, {
        error: { code: "DELIVERY_NOT_ACTIVE", message: "Only active deliveries can change deadline." },
      }),
    );

    await expect(
      updateTeacherDeliveryDeadline("delivery-1", "2026-07-04T12:00:00.000Z", {
        fetchImpl: fetchImpl as unknown as typeof fetch,
        getToken: async () => token,
        baseUrl,
      }),
    ).resolves.toEqual({
      ok: false,
      code: "DELIVERY_NOT_ACTIVE",
      message: "Only active deliveries can change deadline.",
    });
  });

  it("preserves the restore needs-deadline flow", async () => {
    const deadline = "2026-07-05T12:00:00.000Z";
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      if (!body.deadline) {
        return jsonResponse(422, {
          error: { code: "RESTORE_DEADLINE_REQUIRED", message: "Choose a new deadline to restore this delivery." },
        });
      }
      expect(body).toEqual({ deadline });
      return jsonResponse(200, { delivery_id: "delivery-1", status: "published", deadline });
    });
    const deps = { fetchImpl: fetchImpl as unknown as typeof fetch, getToken: async () => token, baseUrl };

    await expect(restoreTeacherDelivery("delivery-1", {}, deps)).resolves.toEqual({
      ok: false,
      code: "RESTORE_DEADLINE_REQUIRED",
      message: "Choose a new deadline to restore this delivery.",
    });
    await expect(restoreTeacherDelivery("delivery-1", { deadline }, deps)).resolves.toEqual({
      ok: true,
      data: { delivery_id: "delivery-1", status: "published", deadline },
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});
