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
import { runGradingWorkerOnce } from "../src/grading-worker/run-once.js";
import {
  GRADING_JOBS_DEAD_LETTERS_QUEUE,
  GRADING_JOBS_QUEUE,
  NOTIFICATION_EVENTS_QUEUE,
  type AnswerImageFetcher,
} from "../src/grading-worker/types.js";
import { DELIVERY_EVENTS_QUEUE } from "../src/processing-worker/types.js";
import { createServiceClient } from "../src/lib/supabase.js";

// Block 39 — admin retry of a dead-lettered grading job. Drives a real
// dead-letter (kill switch → PROVIDER_KILLED) through the committed grading
// worker, then exercises admin_retry_dead_letter_grading_job and confirms the
// run reopens, the answer re-grades, and the dead-letter is consumed.

type Client = SupabaseClient<Database>;

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const oldClosedAt = new Date(Date.now() - 2 * 60 * 1000).toISOString();
const oneImage: AnswerImageFetcher = async () => [Buffer.from("page-1")];

const createdDeliveryIds = new Set<string>();
let service: Client;

function ensureSupabaseEnv(): void {
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    process.env.SUPABASE_URL =
      process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
    return;
  }
  const raw = execFileSync("cmd.exe", ["/d", "/s", "/c", "pnpm exec supabase status -o json"], {
    cwd: repoRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  const status = JSON.parse(raw.slice(raw.indexOf("{"))) as {
    API_URL: string;
    ANON_KEY: string;
    SERVICE_ROLE_KEY: string;
  };
  process.env.SUPABASE_URL = status.API_URL;
  process.env.NEXT_PUBLIC_SUPABASE_URL = status.API_URL;
  process.env.SUPABASE_ANON_KEY = status.ANON_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = status.SERVICE_ROLE_KEY;
}

async function drainQueue(queueName: string): Promise<void> {
  for (;;) {
    const { data, error } = await service.rpc("pop_queue_once", { p_queue_name: queueName });
    if (error) return;
    if (!data || data.length === 0) return;
  }
}

async function drainAllQueues(): Promise<void> {
  await drainQueue(DELIVERY_EVENTS_QUEUE).catch(() => undefined);
  await drainQueue(GRADING_JOBS_QUEUE).catch(() => undefined);
  await drainQueue(GRADING_JOBS_DEAD_LETTERS_QUEUE).catch(() => undefined);
  await drainQueue(NOTIFICATION_EVENTS_QUEUE).catch(() => undefined);
}

async function seedDeadLetteredRun(): Promise<{
  teacherId: string;
  deliveryId: string;
  runId: string;
}> {
  const { teacher } = await seedTeacher();
  const batch = await seedBatch(teacher.id);
  const assignment = await seedAssignment(teacher.id);
  const delivery = await seedDelivery(assignment.id, batch.id);
  createdDeliveryIds.add(delivery.id);
  const { student } = await seedStudent();
  await seedSubmission(delivery.id, student.id);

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

  // Force a dead-letter: the kill switch maps every job to PROVIDER_KILLED,
  // which dead_letter_grading_job records as a system_failure + advances/releases.
  const killed = await runGradingWorkerOnce({
    supabase: service,
    grader: fakeGrade,
    imageFetcher: oneImage,
    killSwitch: () => true,
  });
  expect(killed.messages_dead_lettered).toBe(1);

  return { teacherId: teacher.id, deliveryId: delivery.id, runId: processing.run_id };
}

beforeAll(() => {
  ensureSupabaseEnv();
  service = createServiceClient();
});

beforeEach(async () => {
  await drainAllQueues();
});

afterEach(async () => {
  await drainAllQueues();
});

describe("admin_retry_dead_letter_grading_job", () => {
  it("reopens the run for one answer and re-grades it on the next worker pass", async () => {
    const { teacherId, deliveryId, runId } = await seedDeadLetteredRun();

    // After the kill-switch pass: run completed, answer system_failure.
    const before = await service
      .from("batch_processing_runs")
      .select("status, pending_count")
      .eq("id", runId)
      .single();
    expect(before.data?.status).toBe("completed");

    const list = await service.rpc("admin_list_dead_letter_grading_jobs", { p_limit: 50 });
    expect(list.error).toBeNull();
    const job = (list.data ?? []).find((j) => j.run_id === runId);
    expect(job).toBeTruthy();

    const admin = await seedAdmin();
    const retry = await service.rpc("admin_retry_dead_letter_grading_job", {
      p_admin_user_id: admin,
      p_msg_id: job!.msg_id,
      p_reason: "manual retry after transient outage",
    });
    expect(retry.error).toBeNull();
    expect(retry.data?.[0]?.retried).toBe(true);
    expect(retry.data?.[0]?.run_status).toBe("processing");
    expect(retry.data?.[0]?.pending_count).toBe(1);

    // The run reopened; the answer is back to uploaded; the ledger is pending.
    const reopened = await service
      .from("batch_processing_runs")
      .select("status, pending_count")
      .eq("id", runId)
      .single();
    expect(reopened.data).toMatchObject({ status: "processing", pending_count: 1 });

    // The dead-letter was consumed; an audit row was written.
    const after = await service.rpc("admin_list_dead_letter_grading_jobs", { p_limit: 50 });
    expect((after.data ?? []).some((j) => j.msg_id === job!.msg_id)).toBe(false);
    const audit = await service
      .from("admin_audit_logs")
      .select("id", { count: "exact", head: true })
      .eq("action_type", "grading_dead_letter_retry");
    expect((audit.count ?? 0) >= 1).toBe(true);

    // The next worker pass grades the re-enqueued job and completes the run.
    const second = await runGradingWorkerOnce({
      supabase: service,
      grader: fakeGrade,
      imageFetcher: oneImage,
    });
    expect(second.runs_completed).toBe(1);

    const done = await service
      .from("batch_processing_runs")
      .select("status, pending_count")
      .eq("id", runId)
      .single();
    expect(done.data).toMatchObject({ status: "completed", pending_count: 0 });

    const grades = await service
      .from("grade_results")
      .select("id, results_released_at")
      .eq("teacher_id", teacherId);
    expect((grades.data ?? []).length).toBe(1);
    expect(grades.data?.[0]?.results_released_at).toBeTruthy();

    const submissions = await service
      .from("submissions")
      .select("status")
      .eq("assignment_delivery_id", deliveryId);
    expect((submissions.data ?? []).every((s) => s.status === "results_ready")).toBe(true);
  });

  it("rejects a dead-letter whose run no longer exists (P3902)", async () => {
    const admin = await seedAdmin();
    await service.rpc("enqueue_grading_job_dead_letter", {
      p_message: {
        code: "SNAPSHOT_QUESTION_NOT_FOUND",
        run_id: randomUUID(),
        answer_upload_id: randomUUID(),
      },
    });
    const list = await service.rpc("admin_list_dead_letter_grading_jobs", { p_limit: 50 });
    const job = (list.data ?? [])[0];
    expect(job).toBeTruthy();

    const retry = await service.rpc("admin_retry_dead_letter_grading_job", {
      p_admin_user_id: admin,
      p_msg_id: job!.msg_id,
      p_reason: "x",
    });
    expect(retry.error?.code).toBe("P3902");
  });
});

async function seedAdmin(): Promise<string> {
  const email = `block39-retry-admin-${randomUUID().slice(0, 8)}@example.com`;
  const authUser = await service.auth.admin.createUser({
    email,
    password: "test-password-123",
    email_confirm: true,
  });
  if (authUser.error || !authUser.data.user) throw authUser.error ?? new Error("admin auth");
  await service.from("auth_user_roles").insert({ auth_user_id: authUser.data.user.id, role: "admin" });
  const admin = await service
    .from("admin_users")
    .insert({ auth_user_id: authUser.data.user.id, full_name: "Retry Admin", email, status: "active" })
    .select("id")
    .single();
  if (admin.error || !admin.data) throw admin.error ?? new Error("admin insert");
  return admin.data.id;
}
