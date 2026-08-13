import { describe, expect, it, vi } from "vitest";

import {
  acceptEnrollment,
  fetchTeacherBatch,
  fetchTeacherBilling,
  fetchTeacherDeliveries,
  fetchTeacherHome,
  fetchTeacherResults,
  teacherWorkRows,
} from "../src/lib/teacher/dashboard";

const baseUrl = "http://10.0.2.2:3000";
const token = "teacher-access-token";

function fakeFetch(status: number, body: unknown): typeof fetch {
  return (async () => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  })) as unknown as typeof fetch;
}

describe("teacher mobile API helpers", () => {
  it("loads the teacher home dashboard with the bearer token", async () => {
    const body = {
      teacher: { id: "t1", full_name: "Ada Teacher", email: "ada@example.test" },
      plan: { days_left: 12, included_credits: 500, spendable_balance: 420 },
      batches: [],
      assignments: [],
      deliveries: [],
    };
    const fetchImpl = vi.fn(fakeFetch(200, body));

    const result = await fetchTeacherHome({
      fetchImpl: fetchImpl as unknown as typeof fetch,
      getToken: async () => token,
      baseUrl,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.teacher.full_name).toBe("Ada Teacher");
    }
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe(`${baseUrl}/api/v1/teacher/home`);
    expect((init as RequestInit).headers).toMatchObject({
      Authorization: `Bearer ${token}`,
    });
  });

  it("targets the teacher batch and results endpoints", async () => {
    const batch = await fetchTeacherBatch("batch-1", {
      fetchImpl: fakeFetch(200, {
        id: "batch-1",
        name: "Physics",
        subject: "Physics",
        description: null,
        status: "active",
        join_code: "BCDFGHJKMN",
        pending: [],
        roster: [],
        deliveries: [],
      }),
      getToken: async () => token,
      baseUrl,
    });
    expect(batch.ok).toBe(true);

    const results = await fetchTeacherResults("delivery-1", {
      fetchImpl: fakeFetch(200, {
        delivery_id: "delivery-1",
        assignment_title: "Moments",
        batch_name: "Physics",
        deadline: "2026-06-10T12:00:00.000Z",
        total_max_marks: 10,
        columns: [],
        rows: [],
        student_count: 0,
        submitted_count: 0,
        graded_average: null,
      }),
      getToken: async () => token,
      baseUrl,
    });
    expect(results.ok).toBe(true);

    const deliveriesFetch = vi.fn(fakeFetch(200, { deliveries: [], limit: 100 }));
    const deliveries = await fetchTeacherDeliveries({ limit: 100 }, {
      fetchImpl: deliveriesFetch as unknown as typeof fetch,
      getToken: async () => token,
      baseUrl,
    });
    expect(deliveries.ok).toBe(true);
    expect(deliveriesFetch.mock.calls[0]?.[0]).toBe(`${baseUrl}/api/v1/teacher/deliveries?limit=100`);
  });

  it("loads billing and can call the existing enrollment action endpoint", async () => {
    const billing = await fetchTeacherBilling({
      fetchImpl: fakeFetch(200, {
        billing: {
          teacher_id: "t1",
          spendable_balance: 10,
          active_plan_expires_at: null,
        },
        receipts: [],
      }),
      getToken: async () => token,
      baseUrl,
    });
    expect(billing.ok).toBe(true);

    const accepted = await acceptEnrollment("enrollment-1", {
      fetchImpl: fakeFetch(200, {
        enrollment_id: "enrollment-1",
        status: "active",
        batch_id: "batch-1",
      }),
      getToken: async () => token,
      baseUrl,
    });
    expect(accepted.ok).toBe(true);
  });
});

describe("teacherWorkRows", () => {
  it("combines delivered work and draft assignments for the app work tab", () => {
    const rows = teacherWorkRows({
      teacher: { id: "t1", full_name: "Ada Teacher", email: "ada@example.test" },
      plan: null,
      batches: [],
      assignments: [{ id: "a1", title: "Draft", subject: "Math", status: "draft" }],
      deliveries: [
        {
          id: "d1",
          assignment_title: "Released set",
          batch_name: "A2 Physics",
          status: "completed",
          deadline: "2026-06-10T12:00:00.000Z",
          created_at: "2026-06-09T12:00:00.000Z",
          diagnosis_summary: null,
        },
      ],
    });

    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ kind: "delivery", id: "d1" });
    expect(rows[1]).toMatchObject({ kind: "assignment", id: "a1", detail: "Needs review on web" });
  });
});
