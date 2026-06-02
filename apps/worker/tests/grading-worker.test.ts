import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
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
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { handleDeliveryClosedEvent } from "../src/processing-worker/handler.js";
import {
  handleGradingJob,
  requiresForcedDeadLetter,
  shouldDeadLetter,
} from "../src/grading-worker/handler.js";
import type { Grader } from "@bujhchi/types";
import { runGradingWorkerOnce } from "../src/grading-worker/run-once.js";
import {
  GRADING_JOBS_DEAD_LETTERS_QUEUE,
  GRADING_JOBS_QUEUE,
  MAX_READ_CT,
  NOTIFICATION_EVENTS_QUEUE,
  type AnswerImageFetcher,
} from "../src/grading-worker/types.js";
import { DELIVERY_EVENTS_QUEUE } from "../src/processing-worker/types.js";
import { createServiceClient } from "../src/lib/supabase.js";

type Client = SupabaseClient<Database>;
type DeliveryRow = Database["public"]["Tables"]["assignment_deliveries"]["Row"];
type TeacherRow = Database["public"]["Tables"]["teachers"]["Row"];

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const oldClosedAt = new Date(Date.now() - 2 * 60 * 1000).toISOString();

const createdTeacherIds = new Set<string>();
const createdStudentIds = new Set<string>();
const createdBatchIds = new Set<string>();
const createdAssignmentIds = new Set<string>();
const createdDeliveryIds = new Set<string>();

let service: Client;

const oneImage: AnswerImageFetcher = async () => [Buffer.from("page-1")];
const throwingImageFetcher: AnswerImageFetcher = async () => {
  throw new Error("simulated storage outage");
};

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

function studentClient(token: string): Client {
  return createClient<Database>(
    process.env.SUPABASE_URL as string,
    process.env.SUPABASE_ANON_KEY as string,
    {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { autoRefreshToken: false, persistSession: false },
    },
  );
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

async function drainAllQueues(): Promise<void> {
  await drainQueue(DELIVERY_EVENTS_QUEUE).catch(() => undefined);
  await drainQueue(GRADING_JOBS_QUEUE).catch(() => undefined);
  await drainQueue(GRADING_JOBS_DEAD_LETTERS_QUEUE).catch(() => undefined);
  await drainQueue(NOTIFICATION_EVENTS_QUEUE).catch(() => undefined);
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
    await service.from("grade_results_internal").delete().in(
      "grade_result_id",
      ((await service.from("grade_results").select("id").in("answer_upload_id", uploadIds)).data ?? []).map((r) => r.id),
    );
    await service.from("grade_results").delete().in("answer_upload_id", uploadIds);
    await service.from("answer_upload_images").delete().in("answer_upload_id", uploadIds);
  }
  await service.from("worker_jobs").delete().eq("assignment_delivery_id", deliveryId);
  await service.from("batch_processing_runs").delete().eq("assignment_delivery_id", deliveryId);
  if (uploadIds.length > 0) {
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
  await drainAllQueues();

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

async function closeDelivery(deliveryId: string, closedAt: string): Promise<void> {
  const { error } = await service
    .from("assignment_deliveries")
    .update({ status: "closed", closed_at: closedAt })
    .eq("id", deliveryId);
  if (error) {
    throw error;
  }
}

interface ProcessingRunFixture {
  teacher: TeacherRow;
  delivery: DeliveryRow;
  studentTokens: string[];
  runId: string;
  answerCount: number;
}

async function seedProcessingRun(studentCount: number): Promise<ProcessingRunFixture> {
  const { teacher } = await seedTeacher();
  createdTeacherIds.add(teacher.id);
  const batch = await seedBatch(teacher.id);
  createdBatchIds.add(batch.id);
  const assignment = await seedAssignment(teacher.id);
  createdAssignmentIds.add(assignment.id);
  const delivery = await seedDelivery(assignment.id, batch.id);
  createdDeliveryIds.add(delivery.id);

  const studentTokens: string[] = [];
  for (let i = 0; i < studentCount; i += 1) {
    const { student, authToken } = await seedStudent();
    createdStudentIds.add(student.id);
    studentTokens.push(authToken);
    await seedSubmission(delivery.id, student.id);
  }

  await closeDelivery(delivery.id, oldClosedAt);

  const processing = await handleDeliveryClosedEvent(
    { supabase: service, creditChecker: async () => "ok" },
    { delivery_id: delivery.id, teacher_id: delivery.teacher_id, closed_at: oldClosedAt },
    randomUUID(),
  );
  if (processing.kind !== "success") {
    throw new Error(`processing setup failed: ${JSON.stringify(processing)}`);
  }

  return {
    teacher,
    delivery,
    studentTokens,
    runId: processing.run_id,
    answerCount: processing.submitted_answer_count,
  };
}

async function countGradeResults(teacherId: string): Promise<number> {
  const { count, error } = await service
    .from("grade_results")
    .select("id", { count: "exact", head: true })
    .eq("teacher_id", teacherId);
  if (error) {
    throw error;
  }
  return count ?? 0;
}

async function jobPayloads(deliveryId: string): Promise<
  { run_id: string; submission_answer_id: string; answer_upload_id: string }[]
> {
  const { data, error } = await service
    .from("worker_jobs")
    .select("answer_upload_id, payload")
    .eq("assignment_delivery_id", deliveryId)
    .eq("job_type", "grade_assignment_answer_upload");
  if (error) {
    throw error;
  }
  return (data ?? []).map((row) => {
    const payload = row.payload as { run_id: string; submission_answer_id: string };
    return {
      run_id: payload.run_id,
      submission_answer_id: payload.submission_answer_id,
      answer_upload_id: row.answer_upload_id as string,
    };
  });
}

describe("grading worker", () => {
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

  it("grades every answer, releases the run, and emits one RunCompletedEvent", async () => {
    const fixture = await seedProcessingRun(3);
    expect(fixture.answerCount).toBeGreaterThan(0);

    const summary = await runGradingWorkerOnce({
      supabase: service,
      grader: fakeGrade,
      imageFetcher: oneImage,
    });

    expect(summary).toMatchObject({
      messages_read: fixture.answerCount,
      messages_acked: fixture.answerCount,
      messages_failed: 0,
      messages_dead_lettered: 0,
      runs_completed: 1,
    });

    // (a) one grade_results row per uploaded answer, all released.
    expect(await countGradeResults(fixture.teacher.id)).toBe(fixture.answerCount);
    const released = await service
      .from("grade_results")
      .select("id, results_released_at")
      .eq("teacher_id", fixture.teacher.id);
    expect((released.data ?? []).every((r) => r.results_released_at !== null)).toBe(true);

    // (b) run completed, submissions results_ready.
    const run = await service
      .from("batch_processing_runs")
      .select("status, pending_count, completed_at")
      .eq("id", fixture.runId)
      .single();
    expect(run.data).toMatchObject({ status: "completed", pending_count: 0 });
    expect(run.data?.completed_at).toBeTruthy();

    const submissions = await service
      .from("submissions")
      .select("status, results_ready_at")
      .eq("assignment_delivery_id", fixture.delivery.id);
    expect((submissions.data ?? []).every((s) => s.status === "results_ready")).toBe(true);
    expect((submissions.data ?? []).every((s) => s.results_ready_at !== null)).toBe(true);

    // (c) internal rows exist (service role) but never leak to a student.
    const gradeIds = (released.data ?? []).map((r) => r.id);
    const internal = await service
      .from("grade_results_internal")
      .select("grade_result_id", { count: "exact", head: true })
      .in("grade_result_id", gradeIds);
    expect(internal.count).toBe(fixture.answerCount);

    const asStudent = studentClient(fixture.studentTokens[0] as string);
    const studentGrades = await asStudent.from("grade_results").select("id");
    expect((studentGrades.data ?? []).length).toBe(0);
    const studentInternal = await asStudent.from("grade_results_internal").select("grade_result_id");
    expect((studentInternal.data ?? []).length).toBe(0);

    // (d) exactly one RunCompletedEvent.
    const event = await service.rpc("pop_queue_once", { p_queue_name: NOTIFICATION_EVENTS_QUEUE });
    expect(event.data?.[0]?.message).toMatchObject({
      run_id: fixture.runId,
      delivery_id: fixture.delivery.id,
      teacher_id: fixture.teacher.id,
    });
    expect(event.data?.[0]?.message).not.toHaveProperty("mark_scheme_text");
    expect(event.data?.[0]?.message).not.toHaveProperty("student_feedback");
    const noMore = await service.rpc("pop_queue_once", { p_queue_name: NOTIFICATION_EVENTS_QUEUE });
    expect(noMore.data ?? []).toHaveLength(0);
  });

  it("keeps results unreleased until the final job, then releases all at once", async () => {
    const fixture = await seedProcessingRun(2);
    const jobs = await jobPayloads(fixture.delivery.id);
    expect(jobs.length).toBe(fixture.answerCount);

    for (let i = 0; i < jobs.length; i += 1) {
      const result = await handleGradingJob(
        { supabase: service, grader: fakeGrade, imageFetcher: oneImage },
        jobs[i],
      );
      expect(result.kind).toBe("success");

      const isLast = i === jobs.length - 1;
      const releasedCount = await service
        .from("grade_results")
        .select("id", { count: "exact", head: true })
        .eq("teacher_id", fixture.teacher.id)
        .not("results_released_at", "is", null);

      if (!isLast) {
        expect(result.kind === "success" && result.run_completed).toBe(false);
        expect(releasedCount.count).toBe(0);
      } else {
        expect(result.kind === "success" && result.run_completed).toBe(true);
        expect(releasedCount.count).toBe(fixture.answerCount);
      }
    }
  });

  it("is idempotent when the same grading job is redelivered", async () => {
    const fixture = await seedProcessingRun(1);
    const jobs = await jobPayloads(fixture.delivery.id);
    const job = jobs[0]!;

    const first = await handleGradingJob(
      { supabase: service, grader: fakeGrade, imageFetcher: oneImage },
      job,
    );
    const second = await handleGradingJob(
      { supabase: service, grader: fakeGrade, imageFetcher: oneImage },
      job,
    );

    expect(first.kind === "success" && first.outcome).toBe("graded_written");
    // The redelivery is idempotent: once the (single-answer) run has released
    // it is no longer 'processing', so the job is dropped as not_actionable;
    // for a still-processing run the completion RPC reports already_completed.
    // Either way no duplicate grade is written and pending_count is not touched.
    expect(second.kind).toBe("success");
    expect(
      second.kind === "success" &&
        ["already_completed", "not_actionable"].includes(second.outcome),
    ).toBe(true);
    expect(second.kind === "success" && second.run_completed).toBe(false);
    expect(await countGradeResults(fixture.teacher.id)).toBe(fixture.answerCount);

    const run = await service
      .from("batch_processing_runs")
      .select("pending_count, status")
      .eq("id", fixture.runId)
      .single();
    expect(run.data).toMatchObject({ pending_count: 0, status: "completed" });
  });

  it("dead-letters a poisoned answer and still completes the run", async () => {
    const fixture = await seedProcessingRun(1);
    const jobs = await jobPayloads(fixture.delivery.id);
    const job = jobs[0]!;

    // The handler surfaces a retryable image-fetch failure.
    const failed = await handleGradingJob(
      { supabase: service, grader: fakeGrade, imageFetcher: throwingImageFetcher },
      job,
    );
    expect(failed).toMatchObject({ kind: "failure", code: "IMAGE_FETCH_FAILED", retryable: true });

    // Terminal dead-letter advances and completes the run.
    const dl = await service.rpc("dead_letter_grading_job", {
      p_run_id: job.run_id,
      p_answer_upload_id: job.answer_upload_id,
      p_submission_answer_id: job.submission_answer_id,
      p_reason: "IMAGE_FETCH_FAILED",
    });
    expect(dl.error).toBeNull();
    expect(dl.data?.[0]).toMatchObject({ outcome: "dead_lettered", run_completed: true });

    expect(await countGradeResults(fixture.teacher.id)).toBe(0);
    const answer = await service
      .from("submission_answers")
      .select("status")
      .eq("id", job.submission_answer_id)
      .single();
    expect(answer.data?.status).toBe("system_failure");

    const run = await service
      .from("batch_processing_runs")
      .select("status, pending_count")
      .eq("id", fixture.runId)
      .single();
    expect(run.data).toMatchObject({ status: "completed", pending_count: 0 });

    const submission = await service
      .from("submissions")
      .select("status")
      .eq("assignment_delivery_id", fixture.delivery.id)
      .single();
    expect(submission.data?.status).toBe("results_ready");
  });

  it("rejects malformed grading jobs as non-retryable", async () => {
    const result = await handleGradingJob(
      { supabase: service, grader: fakeGrade, imageFetcher: oneImage },
      { run_id: "not-a-uuid", submission_answer_id: "bad", answer_upload_id: "bad" },
    );
    expect(result).toMatchObject({ kind: "failure", code: "MALFORMED_JOB", retryable: false });
  });

  it("force-dead-letters a non-retryable job-level failure so the run still completes", async () => {
    const fixture = await seedProcessingRun(1);

    // A grader returning an outcome_type outside the four allowed values makes
    // complete_grading_job raise INVALID_GRADE_OUTCOME (non-retryable). Acking
    // without advancing the run would strand it; the worker must dead-letter it.
    const badGrader = (async () => ({
      outcome_type: "totally_bogus",
      marks_awarded: 1,
      max_marks: 1,
      feedback_student: "x",
      feedback_teacher: "y",
      tags: [],
      subpart_breakdown: [],
      raw_model_output: {},
      confidence_score: 0.5,
    })) as unknown as Grader;

    const summary = await runGradingWorkerOnce({
      supabase: service,
      grader: badGrader,
      imageFetcher: oneImage,
    });

    expect(summary.messages_dead_lettered).toBeGreaterThanOrEqual(1);
    expect(summary.messages_failed).toBe(0);

    expect(await countGradeResults(fixture.teacher.id)).toBe(0);

    const run = await service
      .from("batch_processing_runs")
      .select("status, pending_count")
      .eq("id", fixture.runId)
      .single();
    expect(run.data).toMatchObject({ status: "completed", pending_count: 0 });

    const submission = await service
      .from("submissions")
      .select("status")
      .eq("assignment_delivery_id", fixture.delivery.id)
      .single();
    expect(submission.data?.status).toBe("results_ready");

    const diagnostic = await service.rpc("pop_queue_once", {
      p_queue_name: GRADING_JOBS_DEAD_LETTERS_QUEUE,
    });
    expect(diagnostic.data?.[0]?.message).toMatchObject({
      code: "INVALID_GRADE_OUTCOME",
    });
    expect(diagnostic.data?.[0]?.message).not.toHaveProperty("mark_scheme_text");
  });

  it("flags forced dead-letter only for non-retryable job-level failures", () => {
    expect(
      requiresForcedDeadLetter({
        kind: "failure",
        code: "INVALID_GRADE_OUTCOME",
        retryable: false,
        correlation_id: null,
        run_id: "r",
        answer_upload_id: "a",
        submission_answer_id: "s",
      }),
    ).toBe(true);
    expect(
      requiresForcedDeadLetter({
        kind: "failure",
        code: "MALFORMED_JOB",
        retryable: false,
        correlation_id: null,
      }),
    ).toBe(false);
    expect(
      requiresForcedDeadLetter({
        kind: "failure",
        code: "IMAGE_FETCH_FAILED",
        retryable: true,
        correlation_id: null,
        run_id: "r",
        answer_upload_id: "a",
        submission_answer_id: "s",
      }),
    ).toBe(false);
  });

  it("computes dead-letter eligibility only at the read threshold", () => {
    expect(
      shouldDeadLetter(
        { kind: "failure", code: "IMAGE_FETCH_FAILED", retryable: true, correlation_id: null },
        MAX_READ_CT,
        MAX_READ_CT,
      ),
    ).toBe(true);
    expect(
      shouldDeadLetter(
        { kind: "failure", code: "IMAGE_FETCH_FAILED", retryable: true, correlation_id: null },
        1,
        MAX_READ_CT,
      ),
    ).toBe(false);
    expect(
      shouldDeadLetter(
        { kind: "failure", code: "MALFORMED_JOB", retryable: false, correlation_id: null },
        MAX_READ_CT,
        MAX_READ_CT,
      ),
    ).toBe(false);
  });
});
