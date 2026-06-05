import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

import type { Database } from "@bujhchi/db";
import type { CreditChecker, DeliveryClosedEvent } from "@bujhchi/types";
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

import {
  handleDeliveryClosedEvent,
  shouldDeadLetter,
} from "../src/processing-worker/handler.js";
import { runProcessingWorkerOnce } from "../src/processing-worker/run-once.js";
import {
  DELIVERY_EVENTS_QUEUE,
  GRADING_JOBS_QUEUE,
  MAX_READ_CT,
  PROCESSING_WORKER_DEAD_LETTERS_QUEUE,
} from "../src/processing-worker/types.js";
import { createServiceClient } from "../src/lib/supabase.js";

type Client = SupabaseClient<Database>;
type DeliveryRow = Database["public"]["Tables"]["assignment_deliveries"]["Row"];
type TeacherRow = Database["public"]["Tables"]["teachers"]["Row"];
type StudentRow = Database["public"]["Tables"]["students"]["Row"];

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const oldClosedAt = new Date(Date.now() - 2 * 60 * 1000).toISOString();

const createdTeacherIds = new Set<string>();
const createdStudentIds = new Set<string>();
const createdBatchIds = new Set<string>();
const createdAssignmentIds = new Set<string>();
const createdDeliveryIds = new Set<string>();

let service: Client;

function ensureSupabaseEnv(): void {
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    process.env.SUPABASE_URL =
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
      : execFileSync("pnpm", ["exec", "supabase", "status", "-o", "json"], {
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
}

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
  await service.from("worker_jobs").delete().eq("assignment_delivery_id", deliveryId);
  await service.from("batch_processing_runs").delete().eq("assignment_delivery_id", deliveryId);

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
  await drainQueue(DELIVERY_EVENTS_QUEUE).catch(() => undefined);
  await drainQueue(GRADING_JOBS_QUEUE).catch(() => undefined);
  await drainQueue(PROCESSING_WORKER_DEAD_LETTERS_QUEUE).catch(() => undefined);
  await drainQueue("notification_events").catch(() => undefined);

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

async function seedClosedDelivery(): Promise<{
  teacher: TeacherRow;
  delivery: DeliveryRow;
  student: StudentRow;
}> {
  const { teacher } = await seedTeacher();
  createdTeacherIds.add(teacher.id);
  const { student } = await seedStudent();
  createdStudentIds.add(student.id);
  const batch = await seedBatch(teacher.id);
  createdBatchIds.add(batch.id);
  const assignment = await seedAssignment(teacher.id);
  createdAssignmentIds.add(assignment.id);
  const delivery = await seedDelivery(assignment.id, batch.id);
  createdDeliveryIds.add(delivery.id);
  await seedSubmission(delivery.id, student.id);
  await closeDelivery(delivery.id, oldClosedAt);

  return { teacher, delivery, student };
}

async function closeDelivery(deliveryId: string, closedAt: string): Promise<void> {
  const { error } = await service
    .from("assignment_deliveries")
    .update({ status: "closed", closed_at: closedAt })
    .eq("id", deliveryId);

  if (error) {
    throw error;
  }
}

function eventForDelivery(
  delivery: Pick<DeliveryRow, "id" | "teacher_id">,
  closedAt: string = oldClosedAt,
): DeliveryClosedEvent {
  return {
    delivery_id: delivery.id,
    teacher_id: delivery.teacher_id,
    closed_at: closedAt,
  };
}

async function countWorkerJobs(deliveryId: string): Promise<number> {
  const { count, error } = await service
    .from("worker_jobs")
    .select("id", { count: "exact", head: true })
    .eq("assignment_delivery_id", deliveryId);

  if (error) {
    throw error;
  }

  return count ?? 0;
}

async function countRows(
  table: "grade_results" | "ai_provider_calls",
): Promise<number> {
  const { count, error } = await service
    .from(table)
    .select("id", { count: "exact", head: true });

  if (error) {
    throw error;
  }

  return count ?? 0;
}

async function uploadedAnswerIds(deliveryId: string): Promise<{
  submissionAnswerId: string;
  answerUploadId: string;
  studentId: string;
}> {
  const row = await service
    .from("submissions")
    .select("submission_answers(id, answer_uploads(id, student_id))")
    .eq("assignment_delivery_id", deliveryId)
    .single();
  const answer = row.data?.submission_answers?.[0];
  const upload = answer?.answer_uploads?.[0];
  if (row.error || !answer || !upload) {
    throw new Error(row.error?.message ?? "missing uploaded answer");
  }

  return {
    submissionAnswerId: answer.id,
    answerUploadId: upload.id,
    studentId: upload.student_id,
  };
}

async function createSubmittedWithoutUpload(
  delivery: DeliveryRow,
  student: StudentRow,
): Promise<string> {
  const question = await service
    .from("assignment_questions")
    .select("id, max_marks")
    .eq("assignment_id", delivery.assignment_id)
    .order("display_order")
    .limit(1)
    .single();
  if (question.error || !question.data) {
    throw new Error(question.error?.message ?? "missing question");
  }

  const submission = await service
    .from("submissions")
    .insert({
      assignment_delivery_id: delivery.id,
      student_id: student.id,
      teacher_id: delivery.teacher_id,
      batch_id: delivery.batch_id,
      status: "submitted",
      submitted_at: oldClosedAt,
    })
    .select("id")
    .single();
  if (submission.error || !submission.data) {
    throw new Error(submission.error?.message ?? "missing submission");
  }

  const answer = await service.from("submission_answers").insert({
    submission_id: submission.data.id,
    assignment_question_id: question.data.id,
    teacher_id: delivery.teacher_id,
    batch_id: delivery.batch_id,
    student_id: student.id,
    status: "not_started",
    max_marks: question.data.max_marks,
  });
  if (answer.error) {
    throw new Error(answer.error.message);
  }

  return submission.data.id;
}

describe("processing worker", () => {
  beforeAll(() => {
    ensureSupabaseEnv();
    service = createServiceClient();
  });

  beforeEach(async () => {
    await drainQueue(DELIVERY_EVENTS_QUEUE).catch(() => undefined);
    await drainQueue(GRADING_JOBS_QUEUE).catch(() => undefined);
    await drainQueue(PROCESSING_WORKER_DEAD_LETTERS_QUEUE).catch(() => undefined);
    await drainQueue("notification_events").catch(() => undefined);
  });

  afterEach(async () => {
    await cleanup();
  });

  it("creates a processing run and one grading job for an uploaded answer", async () => {
    const { teacher, delivery } = await seedClosedDelivery();
    const gradeResultsBefore = await countRows("grade_results");
    const aiCallsBefore = await countRows("ai_provider_calls");
    const creditChecker: CreditChecker = async (teacherId, required) => {
      expect(teacherId).toBe(teacher.id);
      expect(required).toBe(1);
      return "ok";
    };

    const result = await handleDeliveryClosedEvent(
      { supabase: service, creditChecker },
      eventForDelivery(delivery),
      "test-processing-run",
    );

    expect(result).toMatchObject({
      kind: "success",
      outcome: "processing_run_created",
      delivery_id: delivery.id,
      run_status: "processing",
      delivery_status: "processing",
      submitted_answer_count: 1,
      required_credit_count: 1,
      jobs_enqueued: 1,
      created: true,
    });

    const run = await service
      .from("batch_processing_runs")
      .select("id, status, pending_count, submitted_answer_count, required_credit_count, credits_consumed, started_at")
      .eq("assignment_delivery_id", delivery.id)
      .single();
    expect(run.error).toBeNull();
    expect(run.data).toMatchObject({
      status: "processing",
      pending_count: 1,
      submitted_answer_count: 1,
      required_credit_count: 1,
      credits_consumed: 0,
    });
    expect(run.data?.started_at).toBeTruthy();

    const updatedDelivery = await service
      .from("assignment_deliveries")
      .select("status")
      .eq("id", delivery.id)
      .single();
    expect(updatedDelivery.data?.status).toBe("processing");

    const submission = await service
      .from("submissions")
      .select("status, locked_at")
      .eq("assignment_delivery_id", delivery.id)
      .single();
    expect(submission.data?.status).toBe("locked_for_processing");
    expect(submission.data?.locked_at).toBeTruthy();

    const workerJob = await service
      .from("worker_jobs")
      .select("job_type, queue_name, status, payload")
      .eq("assignment_delivery_id", delivery.id)
      .single();
    expect(workerJob.error).toBeNull();
    expect(workerJob.data).toMatchObject({
      job_type: "grade_assignment_answer_upload",
      queue_name: GRADING_JOBS_QUEUE,
      status: "queued",
    });
    expect(workerJob.data?.payload).toMatchObject({
      run_id: run.data?.id,
      job_type: "grade_assignment_answer_upload",
      correlation_id: "test-processing-run",
    });
    expect(workerJob.data?.payload).not.toHaveProperty("mark_scheme_text");
    expect(workerJob.data?.payload).not.toHaveProperty("storage_path");
    expect(workerJob.data?.payload).not.toHaveProperty("signed_url");
    expect(workerJob.data?.payload).not.toHaveProperty("student_name");
    expect(workerJob.data?.payload).not.toHaveProperty("teacher_name");
    expect(await countRows("grade_results")).toBe(gradeResultsBefore);
    expect(await countRows("ai_provider_calls")).toBe(aiCallsBefore);

    const queued = await service.rpc("pop_queue_once", {
      p_queue_name: GRADING_JOBS_QUEUE,
    });
    expect(queued.error).toBeNull();
    expect(queued.data?.[0]?.message).toMatchObject({
      run_id: run.data?.id,
      job_type: "grade_assignment_answer_upload",
      correlation_id: "test-processing-run",
    });
  });

  it("is idempotent on duplicate delivery events", async () => {
    const { delivery } = await seedClosedDelivery();
    const creditChecker: CreditChecker = async () => "ok";

    const first = await handleDeliveryClosedEvent(
      { supabase: service, creditChecker },
      eventForDelivery(delivery),
    );
    const second = await handleDeliveryClosedEvent(
      { supabase: service, creditChecker },
      eventForDelivery(delivery),
    );

    expect(first).toMatchObject({ kind: "success", created: true, jobs_enqueued: 1 });
    expect(second).toMatchObject({ kind: "success", created: false, jobs_enqueued: 0 });
    expect(await countWorkerJobs(delivery.id)).toBe(1);
  });

  it("serializes concurrent duplicate delivery events without duplicate jobs", async () => {
    const { delivery } = await seedClosedDelivery();
    const creditChecker: CreditChecker = async () => "ok";

    const results = await Promise.all([
      handleDeliveryClosedEvent({ supabase: service, creditChecker }, eventForDelivery(delivery)),
      handleDeliveryClosedEvent({ supabase: service, creditChecker }, eventForDelivery(delivery)),
    ]);

    expect(results.filter((result) => result.kind === "success" && result.created)).toHaveLength(1);
    expect(results.filter((result) => result.kind === "success" && !result.created)).toHaveLength(1);
    expect(await countWorkerJobs(delivery.id)).toBe(1);
  });

  it("enqueues one grading job per uploaded answer across multiple submissions", async () => {
    const { teacher } = await seedTeacher();
    createdTeacherIds.add(teacher.id);
    const { student: studentA } = await seedStudent();
    createdStudentIds.add(studentA.id);
    const { student: studentB } = await seedStudent();
    createdStudentIds.add(studentB.id);
    const batch = await seedBatch(teacher.id);
    createdBatchIds.add(batch.id);
    const assignment = await seedAssignment(teacher.id);
    createdAssignmentIds.add(assignment.id);
    const delivery = await seedDelivery(assignment.id, batch.id);
    createdDeliveryIds.add(delivery.id);
    await seedSubmission(delivery.id, studentA.id);
    await seedSubmission(delivery.id, studentB.id);
    await closeDelivery(delivery.id, oldClosedAt);

    const result = await handleDeliveryClosedEvent(
      { supabase: service, creditChecker: async () => "ok" },
      eventForDelivery(delivery),
    );

    expect(result).toMatchObject({
      kind: "success",
      jobs_enqueued: 2,
      submitted_answer_count: 2,
      required_credit_count: 2,
    });
    expect(await countWorkerJobs(delivery.id)).toBe(2);

    const first = await service.rpc("pop_queue_once", { p_queue_name: GRADING_JOBS_QUEUE });
    const second = await service.rpc("pop_queue_once", { p_queue_name: GRADING_JOBS_QUEUE });
    const firstMessage = first.data?.[0]?.message as { answer_upload_id?: string } | undefined;
    const secondMessage = second.data?.[0]?.message as { answer_upload_id?: string } | undefined;
    expect(firstMessage?.answer_upload_id).toBeTruthy();
    expect(secondMessage?.answer_upload_id).toBeTruthy();
    expect(firstMessage?.answer_upload_id).not.toBe(secondMessage?.answer_upload_id);
  });

  it("filters stale non-current uploads and queues only the current answer upload", async () => {
    const { delivery } = await seedClosedDelivery();
    const {
      submissionAnswerId,
      answerUploadId: staleUploadId,
      studentId,
    } = await uploadedAnswerIds(delivery.id);
    await service
      .from("answer_uploads")
      .update({ is_current: false })
      .eq("id", staleUploadId);
    const current = await service
      .from("answer_uploads")
      .insert({
        submission_answer_id: submissionAnswerId,
        student_id: studentId,
        teacher_id: delivery.teacher_id,
        batch_id: delivery.batch_id,
        is_current: true,
        uploaded_at: oldClosedAt,
      })
      .select("id")
      .single();
    expect(current.error).toBeNull();

    const result = await handleDeliveryClosedEvent(
      { supabase: service, creditChecker: async () => "ok" },
      eventForDelivery(delivery),
    );

    expect(result).toMatchObject({ kind: "success", jobs_enqueued: 1 });
    const queued = await service.rpc("pop_queue_once", {
      p_queue_name: GRADING_JOBS_QUEUE,
    });
    expect(queued.data?.[0]?.message).toMatchObject({
      answer_upload_id: current.data?.id,
    });
    expect(queued.data?.[0]?.message).not.toMatchObject({
      answer_upload_id: staleUploadId,
    });
  });

  it("classifies missing deliveries and invalid delivery statuses as non-retryable", async () => {
    const missing = await handleDeliveryClosedEvent(
      { supabase: service, creditChecker: async () => "ok" },
      {
        delivery_id: randomUUID(),
        teacher_id: randomUUID(),
        closed_at: oldClosedAt,
      },
    );
    expect(missing).toMatchObject({
      kind: "failure",
      code: "DELIVERY_NOT_FOUND",
      retryable: false,
    });

    const { delivery } = await seedClosedDelivery();
    await service
      .from("assignment_deliveries")
      .update({ status: "published", closed_at: null })
      .eq("id", delivery.id);

    const notClosed = await handleDeliveryClosedEvent(
      { supabase: service, creditChecker: async () => "ok" },
      eventForDelivery(delivery),
    );
    expect(notClosed).toMatchObject({
      kind: "failure",
      code: "DELIVERY_NOT_CLOSED",
      retryable: false,
    });
  });

  it("completes zero-upload deliveries without enqueueing jobs", async () => {
    const { teacher } = await seedTeacher();
    createdTeacherIds.add(teacher.id);
    const { student } = await seedStudent();
    createdStudentIds.add(student.id);
    const batch = await seedBatch(teacher.id);
    createdBatchIds.add(batch.id);
    const assignment = await seedAssignment(teacher.id);
    createdAssignmentIds.add(assignment.id);
    const delivery = await seedDelivery(assignment.id, batch.id);
    createdDeliveryIds.add(delivery.id);
    const submissionId = await createSubmittedWithoutUpload(delivery, student);
    await closeDelivery(delivery.id, oldClosedAt);

    const result = await handleDeliveryClosedEvent(
      { supabase: service, creditChecker: async () => "ok" },
      eventForDelivery(delivery),
    );

    expect(result).toMatchObject({
      kind: "success",
      outcome: "processing_run_completed",
      run_status: "completed",
      delivery_status: "completed",
      jobs_enqueued: 0,
    });
    expect(await countWorkerJobs(delivery.id)).toBe(0);

    // Block 28 forward-fix: a zero-upload run releases its submissions to
    // results_ready instead of stranding them at locked_for_processing.
    const submission = await service
      .from("submissions")
      .select("status, locked_at, results_ready_at")
      .eq("id", submissionId)
      .single();
    expect(submission.data?.status).toBe("results_ready");
    expect(submission.data?.results_ready_at).toBeTruthy();

    const completedEvent = await service.rpc("pop_queue_once", {
      p_queue_name: "notification_events",
    });
    expect(completedEvent.data?.[0]?.message).toMatchObject({
      delivery_id: delivery.id,
      teacher_id: delivery.teacher_id,
    });
  });

  it.each([
    ["inactive_plan", "held_inactive_plan"],
    ["insufficient", "held_insufficient_credits"],
  ] as const)("creates a held run for %s credit results", async (creditResult, runStatus) => {
    const { delivery } = await seedClosedDelivery();

    const result = await handleDeliveryClosedEvent(
      { supabase: service, creditChecker: async () => creditResult },
      eventForDelivery(delivery),
    );

    expect(result).toMatchObject({
      kind: "success",
      outcome: "processing_run_held",
      run_status: runStatus,
      delivery_status: "held",
      jobs_enqueued: 0,
    });
    expect(await countWorkerJobs(delivery.id)).toBe(0);

    const submission = await service
      .from("submissions")
      .select("status")
      .eq("assignment_delivery_id", delivery.id)
      .single();
    expect(submission.data?.status).toBe("submitted");
  });

  it("enqueues a run_held notification event for a newly held queued delivery", async () => {
    const { delivery } = await seedClosedDelivery();
    await service
      .from("assignment_deliveries")
      .update({
        status: "published",
        closed_at: null,
        deadline: new Date(Date.now() - 60_000).toISOString(),
      })
      .eq("id", delivery.id);
    const autoClose = await service.rpc("auto_close_overdue_deliveries");
    expect(autoClose.error).toBeNull();
    expect(autoClose.data).toBe(1);

    // auto_close stamps closed_at = now() (real DB time). start_batch_processing_run
    // enforces its own 60s grace window against the DB clock, which the injected
    // `now` below cannot move — so backdate closed_at past the grace window so the
    // run can actually start. The injected `now` still clears the worker's JS-side
    // grace check (the queued event carries the fresh closed_at).
    await service
      .from("assignment_deliveries")
      .update({ closed_at: new Date(Date.now() - 2 * 60 * 1000).toISOString() })
      .eq("id", delivery.id);

    const summary = await runProcessingWorkerOnce({
      supabase: service,
      creditChecker: async () => "insufficient",
      now: () => new Date(Date.now() + 2 * 60 * 1000),
    });
    expect(summary).toMatchObject({
      messages_read: 1,
      messages_acked: 1,
      messages_failed: 0,
    });

    const heldEvent = await service.rpc("pop_queue_once", {
      p_queue_name: "notification_events",
    });
    expect(heldEvent.error).toBeNull();
    expect(heldEvent.data?.[0]?.message).toMatchObject({
      event_type: "run_held",
      delivery_id: delivery.id,
      run_status: "held_insufficient_credits",
    });
    const message = heldEvent.data?.[0]?.message as { run_id?: string } | undefined;
    expect(message?.run_id).toBeTruthy();
  });

  it("defers delivery events inside the late-finalize grace window", async () => {
    const { delivery } = await seedClosedDelivery();
    const closedAt = new Date().toISOString();
    await closeDelivery(delivery.id, closedAt);

    const result = await handleDeliveryClosedEvent(
      {
        supabase: service,
        creditChecker: async () => {
          throw new Error("credit checker should not run during grace");
        },
        now: () => new Date(closedAt),
      },
      eventForDelivery(delivery, closedAt),
    );

    expect(result).toMatchObject({
      kind: "failure",
      code: "DELIVERY_GRACE_WINDOW_ACTIVE",
      retryable: true,
    });
    expect(await countWorkerJobs(delivery.id)).toBe(0);

    const runCount = await service
      .from("batch_processing_runs")
      .select("id", { count: "exact", head: true })
      .eq("assignment_delivery_id", delivery.id);
    expect(runCount.count).toBe(0);
  });

  it("rejects malformed delivery events", async () => {
    const result = await handleDeliveryClosedEvent(
      { supabase: service, creditChecker: async () => "ok" },
      { delivery_id: "not-a-uuid", teacher_id: "also-bad", closed_at: "now" },
    );

    expect(result).toMatchObject({
      kind: "failure",
      code: "MALFORMED_EVENT",
      retryable: false,
    });
  });

  it("processes one real delivery queue message and archives it", async () => {
    const { delivery } = await seedClosedDelivery();
    await service
      .from("assignment_deliveries")
      .update({
        status: "published",
        closed_at: null,
        deadline: new Date(Date.now() - 60_000).toISOString(),
      })
      .eq("id", delivery.id);
    const autoClose = await service.rpc("auto_close_overdue_deliveries");
    expect(autoClose.error).toBeNull();
    expect(autoClose.data).toBe(1);
    await closeDelivery(delivery.id, oldClosedAt);

    const summary = await runProcessingWorkerOnce({
      supabase: service,
      creditChecker: async () => "ok",
      now: () => new Date(Date.now() + 2 * 60 * 1000),
    });

    expect(summary).toMatchObject({
      messages_read: 1,
      messages_acked: 1,
      messages_failed: 0,
      messages_deferred: 0,
      messages_dead_lettered: 0,
    });
    expect(await countWorkerJobs(delivery.id)).toBe(1);

    const remaining = await service.rpc("pop_queue_once", {
      p_queue_name: DELIVERY_EVENTS_QUEUE,
    });
    expect(remaining.data ?? []).toHaveLength(0);
  });

  it("dead-letters retryable failures at the read threshold except grace deferrals", () => {
    expect(
      shouldDeadLetter(
        { kind: "failure", code: "START_PROCESSING_RUN_FAILED", retryable: true },
        MAX_READ_CT,
        MAX_READ_CT,
      ),
    ).toBe(true);
    expect(
      shouldDeadLetter(
        { kind: "failure", code: "DELIVERY_GRACE_WINDOW_ACTIVE", retryable: true },
        MAX_READ_CT,
        MAX_READ_CT,
      ),
    ).toBe(false);
  });
});
