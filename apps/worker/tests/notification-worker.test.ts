import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

import type { ClassDiagnosis, Grader } from "@bujhchi/types";
import type { Database } from "@bujhchi/db";
import {
  seedAssignment,
  seedBatch,
  seedDelivery,
  seedStudent,
  seedSubmission,
  seedTeacher,
} from "../../../packages/db/seeds/index.js";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { handleDeliveryClosedEvent } from "../src/processing-worker/handler.js";
import { DELIVERY_EVENTS_QUEUE } from "../src/processing-worker/types.js";
import { runGradingWorkerOnce } from "../src/grading-worker/run-once.js";
import {
  GRADING_JOBS_DEAD_LETTERS_QUEUE,
  GRADING_JOBS_QUEUE,
} from "../src/grading-worker/types.js";
import { runNotificationWorkerOnce } from "../src/notification-worker/run-once.js";
import { NOTIFICATION_EVENTS_QUEUE } from "../src/notification-worker/types.js";
import { createServiceClient } from "../src/lib/supabase.js";

type Client = SupabaseClient<Database>;

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const oldClosedAt = new Date(Date.now() - 2 * 60 * 1000).toISOString();

const createdTeacherIds = new Set<string>();
const createdStudentIds = new Set<string>();
const createdBatchIds = new Set<string>();
const createdAssignmentIds = new Set<string>();
const createdDeliveryIds = new Set<string>();

let service: Client;

const oneImage = async () => [Buffer.from("page-1")];

// A grader that always reports the same weak-point tag with partial marks, so a
// completed run yields a repeated tag across students (the Block 30 done-when).
const taggedGrader: Grader = async (ctx) => ({
  outcome_type: "graded",
  marks_awarded: 1,
  max_marks: ctx.question_max_marks,
  feedback_student: "",
  feedback_teacher: "",
  tags: ["missing_units"],
  subpart_breakdown: [],
  raw_model_output: {},
  confidence_score: 0.9,
});

function ensureSupabaseEnv(): void {
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    process.env.SUPABASE_URL =
      process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
    return;
  }

  const rawStatus =
    process.platform === "win32"
      ? execFileSync("cmd.exe", ["/d", "/s", "/c", "pnpm exec supabase status -o json"], {
          cwd: repoRoot,
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
        })
      : execFileSync("pnpm", ["exec", "supabase", "status", "-o", "json"], {
          cwd: repoRoot,
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
        });
  const status = JSON.parse(rawStatus) as { API_URL: string; ANON_KEY: string; SERVICE_ROLE_KEY: string };
  process.env.SUPABASE_URL = status.API_URL;
  process.env.NEXT_PUBLIC_SUPABASE_URL = status.API_URL;
  process.env.SUPABASE_ANON_KEY = status.ANON_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = status.ANON_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = status.SERVICE_ROLE_KEY;
}

async function drainQueue(queueName: string): Promise<void> {
  for (;;) {
    const { data, error } = await service.rpc("pop_queue_once", { p_queue_name: queueName });
    if (error) {
      throw error;
    }
    if (!data || data.length === 0) {
      return;
    }
  }
}

async function drainAllQueues(): Promise<void> {
  await drainQueue(DELIVERY_EVENTS_QUEUE).catch(() => undefined);
  await drainQueue(GRADING_JOBS_QUEUE).catch(() => undefined);
  await drainQueue(GRADING_JOBS_DEAD_LETTERS_QUEUE).catch(() => undefined);
  await drainQueue(NOTIFICATION_EVENTS_QUEUE).catch(() => undefined);
}

async function cleanupDelivery(deliveryId: string): Promise<void> {
  const submissions = await service.from("submissions").select("id").eq("assignment_delivery_id", deliveryId);
  const submissionIds = (submissions.data ?? []).map((row) => row.id);
  const answers =
    submissionIds.length > 0
      ? await service.from("submission_answers").select("id").in("submission_id", submissionIds)
      : { data: [] as { id: string }[] };
  const answerIds = (answers.data ?? []).map((row) => row.id);
  const uploads =
    answerIds.length > 0
      ? await service.from("answer_uploads").select("id").in("submission_answer_id", answerIds)
      : { data: [] as { id: string }[] };
  const uploadIds = (uploads.data ?? []).map((row) => row.id);

  if (uploadIds.length > 0) {
    const gradeIds =
      ((await service.from("grade_results").select("id").in("answer_upload_id", uploadIds)).data ?? []).map(
        (r) => r.id,
      );
    if (gradeIds.length > 0) {
      await service.from("grade_results_internal").delete().in("grade_result_id", gradeIds);
    }
    await service.from("grade_results").delete().in("answer_upload_id", uploadIds);
    await service.from("answer_upload_images").delete().in("answer_upload_id", uploadIds);
  }
  await service.from("worker_jobs").delete().eq("assignment_delivery_id", deliveryId);
  await service.from("batch_processing_runs").delete().eq("assignment_delivery_id", deliveryId);
  if (uploadIds.length > 0) await service.from("answer_uploads").delete().in("id", uploadIds);
  if (answerIds.length > 0) await service.from("submission_answers").delete().in("id", answerIds);
  if (submissionIds.length > 0) await service.from("submissions").delete().in("id", submissionIds);
  await service.from("delivery_grading_snapshot").delete().eq("assignment_delivery_id", deliveryId);
  await service.from("assignment_deliveries").delete().eq("id", deliveryId);
}

async function cleanup(): Promise<void> {
  await drainAllQueues();
  for (const deliveryId of createdDeliveryIds) await cleanupDelivery(deliveryId);
  for (const assignmentId of createdAssignmentIds) {
    await service.from("assignment_questions").delete().eq("assignment_id", assignmentId);
    await service.from("assignments").delete().eq("id", assignmentId);
  }
  for (const batchId of createdBatchIds) {
    await service.from("enrollments").delete().eq("batch_id", batchId);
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
    const teacher = await service.from("teachers").select("auth_user_id").eq("id", teacherId).maybeSingle();
    await service.from("credit_lots").delete().eq("teacher_id", teacherId);
    await service.from("teacher_plan_periods").delete().eq("teacher_id", teacherId);
    await service.from("teachers").delete().eq("id", teacherId);
    if (teacher.data?.auth_user_id) {
      await service.from("auth_user_roles").delete().eq("auth_user_id", teacher.data.auth_user_id);
      await service.auth.admin.deleteUser(teacher.data.auth_user_id);
    }
  }
  createdDeliveryIds.clear();
  createdAssignmentIds.clear();
  createdBatchIds.clear();
  createdStudentIds.clear();
  createdTeacherIds.clear();
}

/** Seeds, closes, processes, and grades a delivery so a RunCompletedEvent is queued. */
async function seedCompletedRun(studentCount: number): Promise<{ deliveryId: string; teacherId: string }> {
  const { teacher } = await seedTeacher();
  createdTeacherIds.add(teacher.id);
  const batch = await seedBatch(teacher.id);
  createdBatchIds.add(batch.id);
  const assignment = await seedAssignment(teacher.id);
  createdAssignmentIds.add(assignment.id);
  const delivery = await seedDelivery(assignment.id, batch.id);
  createdDeliveryIds.add(delivery.id);

  for (let i = 0; i < studentCount; i += 1) {
    const { student } = await seedStudent();
    createdStudentIds.add(student.id);
    await seedSubmission(delivery.id, student.id);
  }

  await service
    .from("assignment_deliveries")
    .update({ status: "closed", closed_at: oldClosedAt })
    .eq("id", delivery.id);

  const processing = await handleDeliveryClosedEvent(
    { supabase: service, creditChecker: async () => "ok" },
    { delivery_id: delivery.id, teacher_id: delivery.teacher_id, closed_at: oldClosedAt },
    randomUUID(),
  );
  if (processing.kind !== "success") {
    throw new Error(`processing setup failed: ${JSON.stringify(processing)}`);
  }

  const grading = await runGradingWorkerOnce({ supabase: service, grader: taggedGrader, imageFetcher: oneImage });
  expect(grading.runs_completed).toBe(1);

  return { deliveryId: delivery.id, teacherId: teacher.id };
}

async function readSnapshot(deliveryId: string) {
  const row = await service
    .from("assignment_deliveries")
    .select(
      "class_diagnosis_snapshot, class_diagnosis_generated_at, class_diagnosis_model_id, class_diagnosis_prompt_version",
    )
    .eq("id", deliveryId)
    .single();
  if (row.error) {
    throw row.error;
  }
  return row.data;
}

describe("notification worker — class diagnosis generation", () => {
  beforeAll(() => {
    ensureSupabaseEnv();
    service = createServiceClient();
  });

  beforeEach(async () => {
    await drainAllQueues();
  });

  afterEach(async () => {
    await cleanup();
  });

  it("generates and persists the diagnosis on a RunCompletedEvent", async () => {
    const { deliveryId } = await seedCompletedRun(3);

    const summary = await runNotificationWorkerOnce({ supabase: service });
    expect(summary).toMatchObject({ messages_read: 1, messages_acked: 1, diagnoses_generated: 1 });

    const row = await readSnapshot(deliveryId);
    expect(row.class_diagnosis_generated_at).toBeTruthy();
    expect(row.class_diagnosis_model_id).toBe("rules-v1");
    expect(row.class_diagnosis_prompt_version).toBe("block-30-rules-v1");

    const snapshot = row.class_diagnosis_snapshot as unknown as ClassDiagnosis;
    expect(snapshot.delivery_id).toBe(deliveryId);
    expect(snapshot.eligible_student_count).toBe(3);
    expect(snapshot.top_weak_points.length).toBeGreaterThan(0);
    expect(snapshot.top_weak_points[0]!.tag).toBe("missing_units");
    expect(snapshot.top_weak_points[0]!.affected_students).toBe(3);
    expect(snapshot.summary_sentence).toContain("missing_units");

    // The stored snapshot must not carry any worker-only secret.
    expect(JSON.stringify(snapshot)).not.toContain("mark_scheme");
  });

  it("is idempotent: a redelivered event does not overwrite the snapshot", async () => {
    const { deliveryId, teacherId } = await seedCompletedRun(1);

    const first = await runNotificationWorkerOnce({ supabase: service });
    expect(first.diagnoses_generated).toBe(1);
    const firstRow = await readSnapshot(deliveryId);
    const firstGeneratedAt = firstRow.class_diagnosis_generated_at;

    // Re-enqueue the same RunCompletedEvent and process it again.
    const reenqueue = await service.rpc("enqueue_run_completed_event", {
      p_message: {
        run_id: randomUUID(),
        delivery_id: deliveryId,
        teacher_id: teacherId,
        completed_at: new Date().toISOString(),
      },
    });
    expect(reenqueue.error).toBeNull();

    const second = await runNotificationWorkerOnce({ supabase: service });
    expect(second).toMatchObject({ messages_read: 1, messages_acked: 1, diagnoses_generated: 0 });

    const secondRow = await readSnapshot(deliveryId);
    expect(secondRow.class_diagnosis_generated_at).toBe(firstGeneratedAt);
  });

  it("ignores a message that is not a RunCompletedEvent", async () => {
    const enqueue = await service.rpc("enqueue_run_completed_event", {
      p_message: { not_an_event: true },
    });
    expect(enqueue.error).toBeNull();

    const summary = await runNotificationWorkerOnce({ supabase: service });
    expect(summary).toMatchObject({ messages_read: 1, messages_acked: 1, diagnoses_generated: 0 });
  });
});
