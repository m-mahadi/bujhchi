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
import type { SupabaseClient } from "@supabase/supabase-js";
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
import { createFakePushSender, type PushSender } from "../src/notification-worker/push-sender.js";
import { handleNotificationEvent } from "../src/notification-worker/handler.js";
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

interface CompletedRun {
  deliveryId: string;
  teacherId: string;
  teacherAuthId: string;
  students: { studentId: string; authUserId: string; submissionId: string }[];
}

/** Seeds, closes, processes, and grades a delivery so a RunCompletedEvent is queued. */
async function seedCompletedRun(studentCount: number): Promise<CompletedRun> {
  const { teacher } = await seedTeacher();
  createdTeacherIds.add(teacher.id);
  const batch = await seedBatch(teacher.id);
  createdBatchIds.add(batch.id);
  const assignment = await seedAssignment(teacher.id);
  createdAssignmentIds.add(assignment.id);
  const delivery = await seedDelivery(assignment.id, batch.id);
  createdDeliveryIds.add(delivery.id);

  const students: CompletedRun["students"] = [];
  for (let i = 0; i < studentCount; i += 1) {
    const { student } = await seedStudent();
    createdStudentIds.add(student.id);
    const submission = await seedSubmission(delivery.id, student.id);
    students.push({
      studentId: student.id,
      authUserId: student.auth_user_id,
      submissionId: submission.id,
    });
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

  return {
    deliveryId: delivery.id,
    teacherId: teacher.id,
    teacherAuthId: teacher.auth_user_id,
    students,
  };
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

async function seedPushToken(authUserId: string): Promise<void> {
  const { error } = await service.from("push_tokens").insert({
    user_id: authUserId,
    expo_push_token: `ExponentPushToken[${randomUUID()}]`,
    platform: "android",
    app_version: "1.0.0",
    last_seen_at: new Date().toISOString(),
  });
  if (error) {
    throw error;
  }
}

async function notificationsFor(authUserId: string) {
  const { data, error } = await service
    .from("notifications")
    .select("id, type, entity_type, entity_id, title, body, metadata, user_type")
    .eq("user_id", authUserId)
    .order("created_at", { ascending: true });
  if (error) {
    throw error;
  }
  return data ?? [];
}

describe("notification worker — push fanout (Block 38)", () => {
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

  it("pushes the teacher and every submitting student once on a completed run", async () => {
    const run = await seedCompletedRun(2);
    await seedPushToken(run.teacherAuthId);
    for (const student of run.students) {
      await seedPushToken(student.authUserId);
    }

    const fake = createFakePushSender();
    const summary = await runNotificationWorkerOnce({ supabase: service, pushSender: fake });
    expect(summary).toMatchObject({ messages_read: 1, messages_acked: 1, diagnoses_generated: 1 });
    expect(summary.notifications_created).toBe(3);

    // Durable notification rows.
    const teacherNotes = await notificationsFor(run.teacherAuthId);
    expect(teacherNotes).toHaveLength(1);
    expect(teacherNotes[0]!.type).toBe("batch_results_ready");
    expect(teacherNotes[0]!.entity_type).toBe("assignment_delivery");
    expect(teacherNotes[0]!.entity_id).toBe(run.deliveryId);
    expect(teacherNotes[0]!.user_type).toBe("teacher");
    expect(teacherNotes[0]!.metadata).toEqual({
      type: "batch_results_ready",
      target_table: "assignment_deliveries",
      target_id: run.deliveryId,
    });

    for (const student of run.students) {
      const notes = await notificationsFor(student.authUserId);
      expect(notes).toHaveLength(1);
      expect(notes[0]!.type).toBe("assignment_feedback_ready");
      expect(notes[0]!.entity_type).toBe("submission");
      expect(notes[0]!.entity_id).toBe(student.submissionId);
    }

    // Push fanout recorded one message per token (teacher + 2 students).
    expect(fake.sent).toHaveLength(3);
    const serialized = JSON.stringify(fake.sent);
    // Sanitized payloads only: no names, marks, or paths.
    expect(serialized).not.toContain("Seed Student");
    expect(serialized).not.toContain("Seed Teacher");
    const types = fake.sent.map((m) => m.data.type);
    expect(types.filter((t) => t === "batch_results_ready")).toHaveLength(1);
    expect(types.filter((t) => t === "assignment_feedback_ready")).toHaveLength(2);
  });

  it("does not double-push on redelivery (per-recipient idempotency)", async () => {
    const run = await seedCompletedRun(1);
    await seedPushToken(run.teacherAuthId);
    await seedPushToken(run.students[0]!.authUserId);

    const fake = createFakePushSender();
    const first = await runNotificationWorkerOnce({ supabase: service, pushSender: fake });
    expect(first.notifications_created).toBe(2);
    expect(fake.sent).toHaveLength(2);

    // Re-enqueue the same completed event.
    const reenqueue = await service.rpc("enqueue_run_completed_event", {
      p_message: { run_id: randomUUID(), delivery_id: run.deliveryId },
    });
    expect(reenqueue.error).toBeNull();

    const second = await runNotificationWorkerOnce({ supabase: service, pushSender: fake });
    expect(second).toMatchObject({ messages_read: 1, messages_acked: 1 });
    expect(second.notifications_created).toBe(0);
    // No additional push messages beyond the first run.
    expect(fake.sent).toHaveLength(2);

    expect(await notificationsFor(run.teacherAuthId)).toHaveLength(1);
    expect(await notificationsFor(run.students[0]!.authUserId)).toHaveLength(1);
  });

  it("pushes only the teacher on a run_held event", async () => {
    const run = await seedCompletedRun(1);
    await seedPushToken(run.teacherAuthId);
    await seedPushToken(run.students[0]!.authUserId);

    // Drop the completed event auto-emitted by grading so only the held event
    // is processed in this run.
    await drainQueue(NOTIFICATION_EVENTS_QUEUE);

    const fake = createFakePushSender();
    const enqueue = await service.rpc("enqueue_run_completed_event", {
      p_message: {
        event_type: "run_held",
        run_id: randomUUID(),
        delivery_id: run.deliveryId,
        run_status: "held_insufficient_credits",
      },
    });
    expect(enqueue.error).toBeNull();

    const summary = await runNotificationWorkerOnce({ supabase: service, pushSender: fake });
    expect(summary).toMatchObject({ messages_read: 1, messages_acked: 1, diagnoses_generated: 0 });
    expect(summary.notifications_created).toBe(1);

    const teacherNotes = await notificationsFor(run.teacherAuthId);
    expect(teacherNotes).toHaveLength(1);
    expect(teacherNotes[0]!.type).toBe("batch_held");
    expect(teacherNotes[0]).toMatchObject({
      entity_type: "assignment_delivery",
      entity_id: run.deliveryId,
      metadata: expect.objectContaining({ secondary_target_id: run.deliveryId }),
    });

    // The student got nothing on a hold.
    expect(await notificationsFor(run.students[0]!.authUserId)).toHaveLength(0);
    expect(fake.sent).toHaveLength(1);
    expect(fake.sent[0]!.data.type).toBe("batch_held");
  });

  it("persists the notification even when the PushSender throws (best-effort push)", async () => {
    const run = await seedCompletedRun(1);
    await seedPushToken(run.teacherAuthId);
    await seedPushToken(run.students[0]!.authUserId);

    const throwingSender: PushSender = {
      async send() {
        throw new Error("expo unreachable");
      },
    };

    // Use the handler directly so a sender throw is fully attributable.
    const result = await handleNotificationEvent(
      { supabase: service, pushSender: throwingSender },
      { run_id: randomUUID(), delivery_id: run.deliveryId },
    );
    expect(result.kind).toBe("success");

    // Durable rows still written despite the push failure.
    expect(await notificationsFor(run.teacherAuthId)).toHaveLength(1);
    expect(await notificationsFor(run.students[0]!.authUserId)).toHaveLength(1);
  });

  it("ignores a non-run event without pushing", async () => {
    const fake = createFakePushSender();
    const enqueue = await service.rpc("enqueue_run_completed_event", {
      p_message: { event_type: "something_else", note: "ignored" },
    });
    expect(enqueue.error).toBeNull();

    const summary = await runNotificationWorkerOnce({ supabase: service, pushSender: fake });
    expect(summary).toMatchObject({ messages_read: 1, messages_acked: 1, diagnoses_generated: 0 });
    expect(summary.notifications_created).toBe(0);
    expect(fake.sent).toHaveLength(0);
  });
});
