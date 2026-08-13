import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import type { Database } from "@bujhchi/db";
import { fakeGrade } from "@bujhchi/grading";
import {
  seedAssignment,
  seedBatch,
  seedDelivery,
  seedStudent,
  seedSubmission,
  seedTeacher,
} from "../../../packages/db/seeds/index.js";
import { type SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { handleLiveGradingJob } from "../src/live-grading-worker/handler.js";
import { createServiceClient } from "../src/lib/supabase.js";
import { runLiveGradingWorkerOnce } from "../src/live-grading-worker/run-once.js";
import { LIVE_GRADING_JOBS_QUEUE } from "../src/live-grading-worker/types.js";

type Client = SupabaseClient<Database>;
type EnqueueLiveGradingClient = {
  rpc: (
    fn: "enqueue_live_grading_job",
    args: { p_answer_upload_id: string },
  ) => Promise<{
    data: Array<{ enqueued: boolean; reason: string | null }> | null;
    error: { message: string; code?: string } | null;
  }>;
};

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));

const createdTeacherIds = new Set<string>();
const createdStudentIds = new Set<string>();
const createdBatchIds = new Set<string>();
const createdAssignmentIds = new Set<string>();
const createdDeliveryIds = new Set<string>();

let service: Client;

const oneImage = async (): Promise<Buffer[]> => [Buffer.from("page-1")];

function ensureSupabaseEnv(): boolean {
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    process.env.SUPABASE_URL =
      process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
    return true;
  }

  let rawStatus: string;
  try {
    rawStatus =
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
  } catch {
    return false;
  }

  const status = JSON.parse(rawStatus) as {
    API_URL: string;
    ANON_KEY: string;
    SERVICE_ROLE_KEY: string;
  };

  process.env.SUPABASE_URL ??= status.API_URL;
  process.env.NEXT_PUBLIC_SUPABASE_URL ??= status.API_URL;
  process.env.SUPABASE_ANON_KEY ??= status.ANON_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= status.ANON_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY ??= status.SERVICE_ROLE_KEY;
  return true;
}

const hasSupabase = ensureSupabaseEnv();

async function drainQueue(queueName: string): Promise<void> {
  for (;;) {
    const { data, error } = await service.rpc("pop_queue_once", {
      p_queue_name: queueName,
    });
    if (error) {
      throw error;
    }
    if (!data || data.length === 0) {
      return;
    }
  }
}

async function cleanupDelivery(deliveryId: string): Promise<void> {
  const submissions = await service
    .from("submissions")
    .select("id")
    .eq("assignment_delivery_id", deliveryId);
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
    const gradeIds = (
      (await service.from("grade_results").select("id").in("answer_upload_id", uploadIds)).data ?? []
    ).map((row) => row.id);
    if (gradeIds.length > 0) {
      await service.from("grade_results_internal").delete().in("grade_result_id", gradeIds);
    }
    await service.from("grade_results").delete().in("answer_upload_id", uploadIds);
    await service.from("answer_upload_images").delete().in("answer_upload_id", uploadIds);
    await service.from("answer_uploads").delete().in("id", uploadIds);
  }

  if (answerIds.length > 0) {
    await service.from("submission_answers").delete().in("id", answerIds);
  }
  if (submissionIds.length > 0) {
    await service.from("submissions").delete().in("id", submissionIds);
  }
  await service.from("delivery_grading_snapshot").delete().eq("assignment_delivery_id", deliveryId);
  await service.from("assignment_deliveries").delete().eq("id", deliveryId);
}

async function cleanup(): Promise<void> {
  await drainQueue(LIVE_GRADING_JOBS_QUEUE).catch(() => undefined);

  for (const deliveryId of createdDeliveryIds) {
    await cleanupDelivery(deliveryId);
  }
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

beforeAll(() => {
  if (!hasSupabase) {
    return;
  }
  service = createServiceClient();
});

beforeEach(async () => {
  if (!hasSupabase) {
    return;
  }
  await drainQueue(LIVE_GRADING_JOBS_QUEUE).catch(() => undefined);
});

afterEach(async () => {
  if (!hasSupabase) {
    return;
  }
  await cleanup();
});

describe.skipIf(!hasSupabase)("live grading worker", () => {
  it.each(["manual", "ai_assist"] as const)(
    "skips a %s assignment instead of enqueuing an automatic grade",
    async (gradingMode) => {
      const { teacher } = await seedTeacher();
      createdTeacherIds.add(teacher.id);
      const batch = await seedBatch(teacher.id);
      createdBatchIds.add(batch.id);
      const assignment = await seedAssignment(teacher.id);
      createdAssignmentIds.add(assignment.id);
      const mode = await service
        .from("assignments")
        .update({ grading_mode: gradingMode } as never)
        .eq("id", assignment.id);
      expect(mode.error).toBeNull();
      const delivery = await seedDelivery(assignment.id, batch.id);
      createdDeliveryIds.add(delivery.id);
      const { student } = await seedStudent();
      createdStudentIds.add(student.id);
      await seedSubmission(delivery.id, student.id);

      const upload = await service.from("answer_uploads").select("id").eq("student_id", student.id).single();
      expect(upload.error).toBeNull();
      const enqueue = await (service as unknown as EnqueueLiveGradingClient).rpc("enqueue_live_grading_job", {
        p_answer_upload_id: upload.data!.id,
      });
      expect(enqueue.error).toBeNull();
      expect(enqueue.data?.[0]).toMatchObject({ enqueued: false, reason: `${gradingMode}_mode` });
    },
  );

  it("grades an uploaded assignment answer immediately without waiting for deadline processing", async () => {
    const { teacher } = await seedTeacher();
    createdTeacherIds.add(teacher.id);
    const batch = await seedBatch(teacher.id);
    createdBatchIds.add(batch.id);
    const assignment = await seedAssignment(teacher.id);
    createdAssignmentIds.add(assignment.id);
    const delivery = await seedDelivery(assignment.id, batch.id);
    createdDeliveryIds.add(delivery.id);
    const { student } = await seedStudent();
    createdStudentIds.add(student.id);
    const submission = await seedSubmission(delivery.id, student.id);

    const upload = await service
      .from("answer_uploads")
      .select("id")
      .eq("student_id", student.id)
      .single();
    expect(upload.error).toBeNull();
    expect(upload.data?.id).toEqual(expect.any(String));

    const enqueue = await (service as unknown as EnqueueLiveGradingClient).rpc("enqueue_live_grading_job", {
      p_answer_upload_id: upload.data!.id,
    });
    expect(enqueue.error).toBeNull();
    expect(enqueue.data?.[0]).toMatchObject({ enqueued: true, reason: "ok" });

    const summary = await runLiveGradingWorkerOnce({
      supabase: service,
      grader: fakeGrade,
      imageFetcher: oneImage,
      chargeCredit: false,
    });
    expect(summary.messages_acked).toBeGreaterThanOrEqual(1);

    const answer = await service
      .from("submission_answers")
      .select("id, status, awarded_marks, resolved_at")
      .eq("submission_id", submission.id)
      .single();
    expect(answer.error).toBeNull();
    expect(answer.data).toMatchObject({
      status: "graded",
      awarded_marks: 7,
    });
    expect(answer.data?.resolved_at).toEqual(expect.any(String));

    const grade = await service
      .from("grade_results")
      .select("awarded_marks, max_marks, student_feedback")
      .eq("answer_upload_id", upload.data!.id)
      .single();
    expect(grade.error).toBeNull();
    expect(grade.data).toMatchObject({
      awarded_marks: 7,
      max_marks: 10,
      student_feedback: expect.stringContaining("Fake grade"),
    });

    const studentAuth = await service
      .from("students")
      .select("auth_user_id")
      .eq("id", student.id)
      .single();
    expect(studentAuth.error).toBeNull();
    const studentAuthUserId = studentAuth.data?.auth_user_id;
    expect(studentAuthUserId).toEqual(expect.any(String));
    const notification = await service
      .from("notifications")
      .select("id, type, title, entity_type, entity_id")
      .eq("user_id", studentAuthUserId as string)
      .eq("type", "assignment_feedback_ready")
      .eq("entity_id", delivery.id);
    expect(notification.error).toBeNull();
    expect(notification.data).toHaveLength(1);
    expect(notification.data?.[0]).toMatchObject({
      type: "assignment_feedback_ready",
      title: "Assignment feedback ready",
      entity_type: "assignment_delivery",
      entity_id: delivery.id,
    });

    await handleLiveGradingJob(
      {
        supabase: service,
        grader: fakeGrade,
        imageFetcher: oneImage,
        chargeCredit: false,
      },
      {
        job_type: "live_grade_assignment_answer",
        answer_upload_id: upload.data!.id,
        submission_answer_id: answer.data!.id,
      },
    );

    const replayedNotification = await service
      .from("notifications")
      .select("id")
      .eq("user_id", studentAuthUserId as string)
      .eq("type", "assignment_feedback_ready")
      .eq("entity_id", delivery.id);
    expect(replayedNotification.error).toBeNull();
    expect(replayedNotification.data).toHaveLength(1);
  });
});
