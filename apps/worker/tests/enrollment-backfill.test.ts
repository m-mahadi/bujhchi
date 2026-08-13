import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import type { EnrollmentActivatedEvent } from "@bujhchi/types";
import type { Database } from "@bujhchi/db";
import {
  seedAssignment,
  seedBatch,
  seedDelivery,
  seedStudent,
  seedTeacher,
  seedTeacherPlanPeriod,
} from "../../../packages/db/seeds/index.js";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { processMessage, shouldDeadLetter } from "../src/enrollment-backfill/handler.js";
import { runEnrollmentBackfillOnce } from "../src/enrollment-backfill/run-once.js";
import { drainQueue } from "../src/lib/queue.js";
import { createServiceClient } from "../src/lib/supabase.js";

type Client = SupabaseClient<Database>;

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));

const createdTeacherIds = new Set<string>();
const createdStudentIds = new Set<string>();
const createdBatchIds = new Set<string>();
const createdAssignmentIds = new Set<string>();
const createdDeliveryIds = new Set<string>();
const createdEnrollmentIds = new Set<string>();

let service: Client;
let supabaseUrl: string;

function ensureSupabaseEnv(): void {
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    supabaseUrl =
      process.env.SUPABASE_URL ??
      process.env.NEXT_PUBLIC_SUPABASE_URL ??
      "http://127.0.0.1:54321";
    return;
  }

  const rawStatus =
    process.platform === "win32"
      ? execFileSync("cmd.exe", ["/d", "/s", "/c", "pnpm exec supabase status -o json"], {
          cwd: repoRoot,
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
        })
      : execFileSync("pnpm", ["exec", "supabase", "status", "-o json"], {
          cwd: repoRoot,
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
        });
  const status = JSON.parse(rawStatus) as {
    API_URL: string;
    ANON_KEY: string;
    SERVICE_ROLE_KEY: string;
  };

  process.env.SUPABASE_URL = status.API_URL;
  process.env.NEXT_PUBLIC_SUPABASE_URL = status.API_URL;
  process.env.SUPABASE_ANON_KEY = status.ANON_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = status.ANON_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = status.SERVICE_ROLE_KEY;
  supabaseUrl = status.API_URL;
}

function teacherClient(accessToken: string): Client {
  return createClient<Database>(
    supabaseUrl,
    process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
    {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${accessToken}` } },
    },
  );
}

async function createRequestedEnrollment(
  batchId: string,
  studentId: string,
): Promise<string> {
  const now = new Date().toISOString();
  const { data, error } = await service
    .from("enrollments")
    .insert({
      batch_id: batchId,
      student_id: studentId,
      status: "requested",
      requested_at: now,
    })
    .select("id")
    .single();

  if (error || !data) {
    throw new Error(`createRequestedEnrollment: ${error?.message ?? "no data"}`);
  }

  createdEnrollmentIds.add(data.id);
  return data.id;
}

async function acceptEnrollmentViaRpc(
  enrollmentId: string,
  teacherToken: string,
): Promise<void> {
  const client = teacherClient(teacherToken);
  const { data, error } = await client.rpc("teacher_respond_to_enrollment", {
    p_enrollment_id: enrollmentId,
    p_action: "accept",
  });

  if (error || !data || data.length === 0) {
    throw new Error(`teacher_respond_to_enrollment: ${error?.message ?? "no data"}`);
  }
}

function eventForEnrollment(
  enrollmentId: string,
  studentId: string,
  batchId: string,
): EnrollmentActivatedEvent {
  return {
    enrollment_id: enrollmentId,
    student_id: studentId,
    batch_id: batchId,
    activated_at: new Date().toISOString(),
  };
}

async function countSubmissions(studentId: string, deliveryId: string): Promise<number> {
  const { count, error } = await service
    .from("submissions")
    .select("id", { count: "exact", head: true })
    .eq("student_id", studentId)
    .eq("assignment_delivery_id", deliveryId);

  if (error) {
    throw new Error(`countSubmissions: ${error.message}`);
  }

  return count ?? 0;
}

async function countAnswersForSubmission(submissionId: string): Promise<number> {
  const { count, error } = await service
    .from("submission_answers")
    .select("id", { count: "exact", head: true })
    .eq("submission_id", submissionId);

  if (error) {
    throw new Error(`countAnswersForSubmission: ${error.message}`);
  }

  return count ?? 0;
}

async function cleanup(): Promise<void> {
  await drainQueue(service).catch(() => undefined);

  for (const enrollmentId of createdEnrollmentIds) {
    await service.from("enrollments").delete().eq("id", enrollmentId);
  }

  for (const deliveryId of createdDeliveryIds) {
    await service.from("submissions").delete().eq("assignment_delivery_id", deliveryId);
    await service.from("delivery_grading_snapshot").delete().eq("assignment_delivery_id", deliveryId);
    await service.from("assignment_deliveries").delete().eq("id", deliveryId);
  }

  for (const assignmentId of createdAssignmentIds) {
    await service.from("assignment_questions").delete().eq("assignment_id", assignmentId);
    await service.from("assignments").delete().eq("id", assignmentId);
  }

  for (const batchId of createdBatchIds) {
    await service.from("batches").delete().eq("id", batchId);
  }

  for (const studentId of createdStudentIds) {
    const student = await service.from("students").select("auth_user_id").eq("id", studentId).maybeSingle();
    await service.from("students").delete().eq("id", studentId);
    if (student.data?.auth_user_id) {
      await service.from("auth_user_roles").delete().eq("auth_user_id", student.data.auth_user_id);
      await service.auth.admin.deleteUser(student.data.auth_user_id);
    }
  }

  for (const teacherId of createdTeacherIds) {
    const teacher = await service.from("teachers").select("auth_user_id, email").eq("id", teacherId).maybeSingle();
    await service.from("teacher_plan_periods").delete().eq("teacher_id", teacherId);
    await service.from("teachers").delete().eq("id", teacherId);
    if (teacher.data?.auth_user_id) {
      await service.from("auth_user_roles").delete().eq("auth_user_id", teacher.data.auth_user_id);
      await service.auth.admin.deleteUser(teacher.data.auth_user_id);
    }
  }

  createdEnrollmentIds.clear();
  createdDeliveryIds.clear();
  createdAssignmentIds.clear();
  createdBatchIds.clear();
  createdStudentIds.clear();
  createdTeacherIds.clear();
}

describe("enrollment backfill worker", () => {
  beforeAll(() => {
    ensureSupabaseEnv();
    service = createServiceClient();
  });

  afterEach(async () => {
    await cleanup();
  });

  it("backfills submission slots for a published delivery after accept enqueues an event", async () => {
    const { teacher, authToken } = await seedTeacher();
    createdTeacherIds.add(teacher.id);
    await seedTeacherPlanPeriod(teacher.id);
    const { student } = await seedStudent();
    createdStudentIds.add(student.id);
    const batch = await seedBatch(teacher.id);
    createdBatchIds.add(batch.id);
    const assignment = await seedAssignment(teacher.id);
    createdAssignmentIds.add(assignment.id);
    const delivery = await seedDelivery(assignment.id, batch.id);
    createdDeliveryIds.add(delivery.id);

    const enrollmentId = await createRequestedEnrollment(batch.id, student.id);
    await acceptEnrollmentViaRpc(enrollmentId, authToken);

    const summary = await runEnrollmentBackfillOnce(service);
    expect(summary.messages_read).toBe(1);
    expect(summary.messages_acked).toBe(1);
    expect(summary.messages_failed).toBe(0);

    expect(await countSubmissions(student.id, delivery.id)).toBe(1);

    const submission = await service
      .from("submissions")
      .select("id, status")
      .eq("student_id", student.id)
      .eq("assignment_delivery_id", delivery.id)
      .single();
    expect(submission.error).toBeNull();
    expect(submission.data?.status).toBe("not_started");
    expect(await countAnswersForSubmission(submission.data!.id)).toBe(1);
  });

  it("is a no-op when no published future-deadline deliveries exist", async () => {
    const { teacher, authToken } = await seedTeacher();
    createdTeacherIds.add(teacher.id);
    await seedTeacherPlanPeriod(teacher.id);
    const { student } = await seedStudent();
    createdStudentIds.add(student.id);
    const batch = await seedBatch(teacher.id);
    createdBatchIds.add(batch.id);
    const assignment = await seedAssignment(teacher.id);
    createdAssignmentIds.add(assignment.id);
    const delivery = await seedDelivery(assignment.id, batch.id);
    createdDeliveryIds.add(delivery.id);

    await service
      .from("assignment_deliveries")
      .update({ status: "closed", closed_at: new Date().toISOString() })
      .eq("id", delivery.id);

    const enrollmentId = await createRequestedEnrollment(batch.id, student.id);
    await acceptEnrollmentViaRpc(enrollmentId, authToken);

    const result = await processMessage(
      service,
      eventForEnrollment(enrollmentId, student.id, batch.id),
    );
    expect(result).toMatchObject({
      outcome: "noop_no_open_deliveries",
      submissions_created: 0,
      answers_created: 0,
    });
    expect(await countSubmissions(student.id, delivery.id)).toBe(0);
  });

  it("is idempotent on replay", async () => {
    const { teacher } = await seedTeacher();
    createdTeacherIds.add(teacher.id);
    await seedTeacherPlanPeriod(teacher.id);
    const { student } = await seedStudent();
    createdStudentIds.add(student.id);
    const batch = await seedBatch(teacher.id);
    createdBatchIds.add(batch.id);
    const assignment = await seedAssignment(teacher.id);
    createdAssignmentIds.add(assignment.id);
    const delivery = await seedDelivery(assignment.id, batch.id);
    createdDeliveryIds.add(delivery.id);

    const now = new Date().toISOString();
    const { data: enrollment, error } = await service
      .from("enrollments")
      .insert({
        batch_id: batch.id,
        student_id: student.id,
        status: "active",
        requested_at: now,
        responded_at: now,
        joined_at: now,
        last_activated_at: now,
      })
      .select("id")
      .single();
    if (error || !enrollment) {
      throw new Error(error?.message ?? "enrollment insert failed");
    }
    createdEnrollmentIds.add(enrollment.id);

    const event = eventForEnrollment(enrollment.id, student.id, batch.id);
    const first = await processMessage(service, event);
    const second = await processMessage(service, event);

    expect(first).toMatchObject({ submissions_created: 1, answers_created: 1 });
    expect(second).toMatchObject({
      submissions_created: 0,
      submissions_existing: 1,
      answers_created: 0,
    });
    expect(await countSubmissions(student.id, delivery.id)).toBe(1);
  });

  it("backfills multiple open deliveries", async () => {
    const { teacher } = await seedTeacher();
    createdTeacherIds.add(teacher.id);
    await seedTeacherPlanPeriod(teacher.id);
    const { student } = await seedStudent();
    createdStudentIds.add(student.id);
    const batch = await seedBatch(teacher.id);
    createdBatchIds.add(batch.id);
    const assignmentA = await seedAssignment(teacher.id);
    createdAssignmentIds.add(assignmentA.id);
    const assignmentB = await seedAssignment(teacher.id);
    createdAssignmentIds.add(assignmentB.id);
    const deliveryA = await seedDelivery(assignmentA.id, batch.id);
    createdDeliveryIds.add(deliveryA.id);
    const deliveryB = await seedDelivery(assignmentB.id, batch.id);
    createdDeliveryIds.add(deliveryB.id);

    const now = new Date().toISOString();
    const { data: enrollment } = await service
      .from("enrollments")
      .insert({
        batch_id: batch.id,
        student_id: student.id,
        status: "active",
        requested_at: now,
        responded_at: now,
        joined_at: now,
        last_activated_at: now,
      })
      .select("id")
      .single();
    createdEnrollmentIds.add(enrollment!.id);

    const result = await processMessage(
      service,
      eventForEnrollment(enrollment!.id, student.id, batch.id),
    );
    expect(result).toMatchObject({ deliveries_considered: 2, submissions_created: 2 });
    expect(await countSubmissions(student.id, deliveryA.id)).toBe(1);
    expect(await countSubmissions(student.id, deliveryB.id)).toBe(1);
  });

  it("handles Block 22 questions_snapshot object shape", async () => {
    const { teacher } = await seedTeacher();
    createdTeacherIds.add(teacher.id);
    await seedTeacherPlanPeriod(teacher.id);
    const { student } = await seedStudent();
    createdStudentIds.add(student.id);
    const batch = await seedBatch(teacher.id);
    createdBatchIds.add(batch.id);
    const assignment = await seedAssignment(teacher.id);
    createdAssignmentIds.add(assignment.id);
    const delivery = await seedDelivery(assignment.id, batch.id);
    createdDeliveryIds.add(delivery.id);

    await service
      .from("assignment_deliveries")
      .update({
        questions_snapshot: {
          schema_version: 1,
          total_max_marks: 10,
          questions: [
            {
              display_order: 1,
              question_number: "1",
              question_text: "Explain resultant force.",
              max_marks: 10,
            },
          ],
        },
      })
      .eq("id", delivery.id);

    const now = new Date().toISOString();
    const { data: enrollment } = await service
      .from("enrollments")
      .insert({
        batch_id: batch.id,
        student_id: student.id,
        status: "active",
        requested_at: now,
        responded_at: now,
        joined_at: now,
        last_activated_at: now,
      })
      .select("id")
      .single();
    createdEnrollmentIds.add(enrollment!.id);

    const result = await processMessage(
      service,
      eventForEnrollment(enrollment!.id, student.id, batch.id),
    );
    expect(result).toMatchObject({ submissions_created: 1, answers_created: 1 });
  });

  it("no-ops when enrollment is no longer active", async () => {
    const { teacher } = await seedTeacher();
    createdTeacherIds.add(teacher.id);
    await seedTeacherPlanPeriod(teacher.id);
    const { student } = await seedStudent();
    createdStudentIds.add(student.id);
    const batch = await seedBatch(teacher.id);
    createdBatchIds.add(batch.id);
    const assignment = await seedAssignment(teacher.id);
    createdAssignmentIds.add(assignment.id);
    const delivery = await seedDelivery(assignment.id, batch.id);
    createdDeliveryIds.add(delivery.id);

    const now = new Date().toISOString();
    const { data: enrollment } = await service
      .from("enrollments")
      .insert({
        batch_id: batch.id,
        student_id: student.id,
        status: "removed",
        requested_at: now,
        responded_at: now,
        joined_at: now,
        removed_at: now,
        removed_by_teacher_id: teacher.id,
      })
      .select("id")
      .single();
    createdEnrollmentIds.add(enrollment!.id);

    const result = await processMessage(
      service,
      eventForEnrollment(enrollment!.id, student.id, batch.id),
    );
    expect(result).toMatchObject({ outcome: "noop_not_active" });
    expect(await countSubmissions(student.id, delivery.id)).toBe(0);
  });

  it("returns BACKFILL_SNAPSHOT_MISMATCH for unreadable snapshots", async () => {
    const { teacher } = await seedTeacher();
    createdTeacherIds.add(teacher.id);
    await seedTeacherPlanPeriod(teacher.id);
    const { student } = await seedStudent();
    createdStudentIds.add(student.id);
    const batch = await seedBatch(teacher.id);
    createdBatchIds.add(batch.id);
    const assignment = await seedAssignment(teacher.id);
    createdAssignmentIds.add(assignment.id);
    const { data: delivery, error: deliveryError } = await service
      .from("assignment_deliveries")
      .insert({
        assignment_id: assignment.id,
        batch_id: batch.id,
        teacher_id: teacher.id,
        published_by_teacher_id: teacher.id,
        deadline: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        published_at: new Date().toISOString(),
        status: "published",
        estimated_credit_usage: 1,
        questions_snapshot: [{ question_number: "999", max_marks: 10, display_order: 1 }],
      })
      .select("id")
      .single();
    if (deliveryError || !delivery) {
      throw new Error(deliveryError?.message ?? "bad snapshot delivery insert failed");
    }
    createdDeliveryIds.add(delivery.id);

    const now = new Date().toISOString();
    const { data: enrollment } = await service
      .from("enrollments")
      .insert({
        batch_id: batch.id,
        student_id: student.id,
        status: "active",
        requested_at: now,
        responded_at: now,
        joined_at: now,
        last_activated_at: now,
      })
      .select("id")
      .single();
    createdEnrollmentIds.add(enrollment!.id);

    const result = await processMessage(
      service,
      eventForEnrollment(enrollment!.id, student.id, batch.id),
    );
    expect(result).toMatchObject({
      kind: "failure",
      code: "BACKFILL_SNAPSHOT_MISMATCH",
      retryable: true,
    });
  });

  it("dead-letters poison messages after read_ct threshold", () => {
    expect(
      shouldDeadLetter(
        { kind: "failure", code: "MALFORMED_EVENT", retryable: false },
        5,
        5,
      ),
    ).toBe(true);
    expect(
      shouldDeadLetter(
        { kind: "failure", code: "BACKFILL_SNAPSHOT_MISMATCH", retryable: true },
        3,
        5,
      ),
    ).toBe(false);
    expect(
      shouldDeadLetter(
        { kind: "failure", code: "MALFORMED_EVENT", retryable: false },
        1,
        5,
      ),
    ).toBe(false);
    expect(
      shouldDeadLetter(
        { kind: "failure", code: "TRANSIENT_DB_ERROR", retryable: true },
        5,
        5,
      ),
    ).toBe(false);
  });

  it("rejects malformed queue payloads", async () => {
    const result = await processMessage(service, { enrollment_id: "not-a-uuid" });
    expect(result).toMatchObject({
      kind: "failure",
      code: "MALFORMED_EVENT",
      retryable: false,
    });
  });
});
