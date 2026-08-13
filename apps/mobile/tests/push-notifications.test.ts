import { describe, expect, it } from "vitest";

import { studentPushTarget, teacherPushTarget } from "../src/lib/push/notifications";

describe("push notification routing", () => {
  it("opens student feedback for feedback and result notifications", () => {
    const calls: Array<[string, { deliveryId: string }]> = [];
    studentPushTarget(
      { targetTable: "assignment_deliveries", targetId: "delivery-1", type: "assignment_feedback_ready" },
      (name, params) => calls.push([name, params]),
    );
    studentPushTarget(
      { targetTable: "assignment_deliveries", targetId: "delivery-2", type: "batch_results_ready" },
      (name, params) => calls.push([name, params]),
    );
    expect(calls).toEqual([
      ["Feedback", { deliveryId: "delivery-1" }],
      ["Feedback", { deliveryId: "delivery-2" }],
    ]);
  });

  it("routes student delivery notices to assignment detail and teachers to results", () => {
    const studentCalls: Array<[string, { deliveryId: string }]> = [];
    const teacherCalls: Array<[string, { deliveryId: string }]> = [];
    studentPushTarget({ targetTable: "assignment_deliveries", targetId: "delivery-2", type: "batch_held" }, (name, params) => studentCalls.push([name, params]));
    teacherPushTarget({ targetTable: "assignment_deliveries", targetId: "delivery-2", type: "batch_results_ready" }, (name, params) => teacherCalls.push([name, params]));
    expect(studentCalls).toEqual([["AssignmentDetail", { deliveryId: "delivery-2" }]]);
    expect(teacherCalls).toEqual([["TeacherResults", { deliveryId: "delivery-2" }]]);
  });
});
