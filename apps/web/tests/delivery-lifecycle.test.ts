import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

import type { Database } from "@bujhchi/db";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { GET as deliveryDetail } from "../src/app/api/v1/student/deliveries/[id]/route";
import { GET as listDeliveries } from "../src/app/api/v1/student/deliveries/route";

type Client = SupabaseClient<Database>;

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const password = "test-password-123";
const joinCodeAlphabet = "BCDFGHJKMNPQRSTVWXYZ23456789";

const createdEmails = new Set<string>();
const createdAssignmentIds = new Set<string>();
const createdBatchIds = new Set<string>();

let service: Client;
let anonKey: string;
let supabaseUrl: string;

function ensureSupabaseEnv(): void {
  if (
    process.env.SUPABASE_SERVICE_ROLE_KEY &&
    (process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
  ) {
    supabaseUrl =
      process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
    anonKey = process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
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
  supabaseUrl = status.API_URL;
  anonKey = status.ANON_KEY;
}

function serviceClient(): Client {
  return createClient<Database>(supabaseUrl, process.env.SUPABASE_SERVICE_ROLE_KEY ?? "", {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function anonClient(): Client {
  return createClient<Database>(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function authedClient(token: string): Client {
  return createClient<Database>(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

async function signIn(email: string): Promise<string> {
  const result = await anonClient().auth.signInWithPassword({ email, password });
  if (result.error || !result.data.session?.access_token) {
    throw new Error(result.error?.message ?? "failed to sign in");
  }
  return result.data.session.access_token;
}

async function createTeacher(): Promise<{ teacherId: string; accessToken: string }> {
  const email = `delivery-life-teacher-${randomUUID().slice(0, 8)}@example.com`;
  createdEmails.add(email);

  const authUser = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (authUser.error || !authUser.data.user) {
    throw new Error(authUser.error?.message ?? "failed to create teacher auth user");
  }

  const rpc = await service.rpc("create_signup_identity", {
    p_auth_user_id: authUser.data.user.id,
    p_role: "teacher",
    p_full_name: "Delivery Lifecycle Teacher",
    p_email: email,
  });
  if (rpc.error || !rpc.data?.[0]) {
    throw new Error(rpc.error?.message ?? "failed to create teacher profile");
  }
  const teacherId = rpc.data[0].profile_id;

  const plan = await service.from("teacher_plan_periods").insert({
    teacher_id: teacherId,
    status: "active",
    started_at: new Date(Date.now() - 60_000).toISOString(),
    expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    included_credits_granted: 500,
  });
  if (plan.error) {
    throw plan.error;
  }

  return { teacherId, accessToken: await signIn(email) };
}

async function createStudent(): Promise<{ studentId: string; accessToken: string }> {
  const email = `delivery-life-student-${randomUUID().slice(0, 8)}@example.com`;
  createdEmails.add(email);

  const authUser = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (authUser.error || !authUser.data.user) {
    throw new Error(authUser.error?.message ?? "failed to create student auth user");
  }

  const rpc = await service.rpc("create_signup_identity", {
    p_auth_user_id: authUser.data.user.id,
    p_role: "student",
    p_full_name: "Delivery Lifecycle Student",
    p_email: email,
  });
  if (rpc.error || !rpc.data?.[0]) {
    throw new Error(rpc.error?.message ?? "failed to create student profile");
  }

  return { studentId: rpc.data[0].profile_id, accessToken: await signIn(email) };
}

function randomJoinCode(): string {
  const seed = randomUUID().replace(/-/g, "");
  let code = "";
  for (let index = 0; index < 10; index += 1) {
    const byte = Number.parseInt(seed.slice(index * 2, index * 2 + 2), 16);
    code += joinCodeAlphabet[byte % joinCodeAlphabet.length];
  }
  return code;
}

function futureDeadline(minutes = 120): string {
  return new Date(Date.now() + minutes * 60_000).toISOString();
}

function pastDeadline(): string {
  return new Date(Date.now() - 60_000).toISOString();
}

type SeededDelivery = {
  assignmentId: string;
  batchId: string;
  deliveryId: string;
};

async function seedPublishedDelivery(
  teacher: { teacherId: string; accessToken: string },
  student?: { studentId: string },
): Promise<SeededDelivery> {
  const assignment = await service
    .from("assignments")
    .insert({
      teacher_id: teacher.teacherId,
      title: `Lifecycle paper ${randomUUID().slice(0, 6)}`,
      subject: "Physics",
      status: "ready",
      extraction_status: "confirmed",
      total_max_marks: 2,
    })
    .select("id")
    .single();
  if (assignment.error || !assignment.data) {
    throw assignment.error ?? new Error("failed to insert assignment");
  }
  const assignmentId = assignment.data.id;
  createdAssignmentIds.add(assignmentId);

  const questions = await service.from("assignment_questions").insert({
    assignment_id: assignmentId,
    question_number: "1",
    display_order: 1,
    max_marks: 2,
    question_text: "State Hooke's law.",
    rubric_notes: "Award up to two marks.",
    is_selected: true,
  });
  if (questions.error) {
    throw questions.error;
  }

  const batch = await service
    .from("batches")
    .insert({
      teacher_id: teacher.teacherId,
      name: `Lifecycle batch ${randomUUID().slice(0, 6)}`,
      subject: "Physics",
      join_code: randomJoinCode(),
      status: "active",
    })
    .select("id")
    .single();
  if (batch.error || !batch.data) {
    throw batch.error ?? new Error("failed to insert batch");
  }
  const batchId = batch.data.id;
  createdBatchIds.add(batchId);

  if (student) {
    const now = new Date().toISOString();
    const enrollment = await service.from("enrollments").insert({
      student_id: student.studentId,
      batch_id: batchId,
      status: "active",
      requested_at: now,
      responded_at: now,
      joined_at: now,
      last_activated_at: now,
    });
    if (enrollment.error) {
      throw enrollment.error;
    }
  }

  const deliver = await authedClient(teacher.accessToken).rpc("teacher_deliver_assignment", {
    p_assignment_id: assignmentId,
    p_batch_id: batchId,
    p_deadline: futureDeadline(),
  });
  if (deliver.error || !deliver.data?.[0]?.delivery_id) {
    throw deliver.error ?? new Error("failed to deliver assignment");
  }

  return { assignmentId, batchId, deliveryId: deliver.data[0].delivery_id };
}

function listRequest(token: string): Request {
  return new Request("http://localhost/api/v1/student/deliveries", {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
  });
}

function detailResponse(deliveryId: string, token: string): Promise<Response> {
  const request = new Request(`http://localhost/api/v1/student/deliveries/${deliveryId}`, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
  });
  return deliveryDetail(request, { params: Promise.resolve({ id: deliveryId }) });
}

async function cleanupEmail(email: string): Promise<void> {
  const users = await service.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const match = users.data.users.find((user) => user.email?.toLowerCase() === email.toLowerCase());
  if (!match) return;

  const teacher = await service.from("teachers").select("id").eq("auth_user_id", match.id).maybeSingle();
  if (teacher.data?.id) {
    await service.from("teacher_plan_periods").delete().eq("teacher_id", teacher.data.id);
  }
  await service.from("teachers").delete().eq("auth_user_id", match.id);
  await service.from("students").delete().eq("auth_user_id", match.id);
  await service.from("auth_user_roles").delete().eq("auth_user_id", match.id);
  await service.auth.admin.deleteUser(match.id);
}

beforeAll(() => {
  ensureSupabaseEnv();
  service = serviceClient();
});

afterEach(async () => {
  for (const assignmentId of createdAssignmentIds) {
    const deliveries =
      (await service.from("assignment_deliveries").select("id").eq("assignment_id", assignmentId))
        .data ?? [];
    const deliveryIds = deliveries.map((row) => row.id);
    if (deliveryIds.length > 0) {
      const submissions =
        (await service.from("submissions").select("id").in("assignment_delivery_id", deliveryIds))
          .data ?? [];
      const submissionIds = submissions.map((row) => row.id);
      if (submissionIds.length > 0) {
        await service.from("submission_answers").delete().in("submission_id", submissionIds);
        await service.from("submissions").delete().in("id", submissionIds);
      }
      await service.from("delivery_grading_snapshot").delete().in("assignment_delivery_id", deliveryIds);
      await service.from("batch_processing_runs").delete().in("assignment_delivery_id", deliveryIds);
      await service.from("assignment_deliveries").delete().in("id", deliveryIds);
    }
    await service.from("assignment_questions").delete().eq("assignment_id", assignmentId);
    await service.from("assignments").delete().eq("id", assignmentId);
  }
  createdAssignmentIds.clear();

  for (const batchId of createdBatchIds) {
    await service.from("enrollments").delete().eq("batch_id", batchId);
    await service.from("batches").delete().eq("id", batchId);
  }
  createdBatchIds.clear();

  for (const email of createdEmails) {
    await cleanupEmail(email);
  }
  createdEmails.clear();
});

describe("delivery lifecycle RPCs", () => {
  it("cancels a published delivery and hides it from the student read API", async () => {
    const teacher = await createTeacher();
    const student = await createStudent();
    const seeded = await seedPublishedDelivery(teacher, student);

    const cancel = await authedClient(teacher.accessToken).rpc("teacher_cancel_assignment_delivery", {
      p_delivery_id: seeded.deliveryId,
    });
    expect(cancel.error).toBeNull();

    const row = await service
      .from("assignment_deliveries")
      .select("status, cancelled_at")
      .eq("id", seeded.deliveryId)
      .single();
    expect(row.error).toBeNull();
    expect(row.data?.status).toBe("cancelled");
    expect(row.data?.cancelled_at).toBeTruthy();

    const list = await listDeliveries(listRequest(student.accessToken));
    expect(list.status).toBe(200);
    const body = (await list.json()) as { deliveries: Array<{ delivery_id: string }> };
    expect(body.deliveries.some((delivery) => delivery.delivery_id === seeded.deliveryId)).toBe(
      false,
    );

    const detail = await detailResponse(seeded.deliveryId, student.accessToken);
    expect(detail.status).toBe(404);
    expect(((await detail.json()) as { error: { code: string } }).error.code).toBe(
      "DELIVERY_NOT_FOUND",
    );
  });

  it("rejects cancelling a closed delivery", async () => {
    const teacher = await createTeacher();
    const seeded = await seedPublishedDelivery(teacher);

    const close = await service
      .from("assignment_deliveries")
      .update({ status: "closed", closed_at: new Date().toISOString() })
      .eq("id", seeded.deliveryId);
    expect(close.error).toBeNull();

    const cancel = await authedClient(teacher.accessToken).rpc("teacher_cancel_assignment_delivery", {
      p_delivery_id: seeded.deliveryId,
    });
    expect(cancel.error?.code).toBe("P0502");
  });

  it("updates a published delivery deadline and rejects a past deadline", async () => {
    const teacher = await createTeacher();
    const seeded = await seedPublishedDelivery(teacher);
    const nextDeadline = futureDeadline(240);

    const update = await authedClient(teacher.accessToken).rpc("teacher_update_delivery_deadline", {
      p_delivery_id: seeded.deliveryId,
      p_deadline: nextDeadline,
    });
    expect(update.error).toBeNull();

    const row = await service
      .from("assignment_deliveries")
      .select("deadline")
      .eq("id", seeded.deliveryId)
      .single();
    expect(row.error).toBeNull();
    expect(Math.abs(Date.parse(row.data!.deadline) - Date.parse(nextDeadline))).toBeLessThan(1000);

    const past = await authedClient(teacher.accessToken).rpc("teacher_update_delivery_deadline", {
      p_delivery_id: seeded.deliveryId,
      p_deadline: pastDeadline(),
    });
    expect(past.error?.code).toBe("P0503");
  });

  it("leaves cancelled deliveries inert for auto-close and processing start", async () => {
    const teacher = await createTeacher();
    const seeded = await seedPublishedDelivery(teacher);

    const cancel = await authedClient(teacher.accessToken).rpc("teacher_cancel_assignment_delivery", {
      p_delivery_id: seeded.deliveryId,
    });
    expect(cancel.error).toBeNull();

    const makeOverdue = await service
      .from("assignment_deliveries")
      .update({ deadline: pastDeadline() })
      .eq("id", seeded.deliveryId);
    expect(makeOverdue.error).toBeNull();

    const autoClose = await service.rpc("auto_close_overdue_deliveries");
    expect(autoClose.error).toBeNull();

    const row = await service
      .from("assignment_deliveries")
      .select("status")
      .eq("id", seeded.deliveryId)
      .single();
    expect(row.error).toBeNull();
    expect(row.data?.status).toBe("cancelled");

    const processing = await service.rpc("start_batch_processing_run", {
      p_assignment_delivery_id: seeded.deliveryId,
      p_credit_outcome: "ok",
    });
    expect(processing.error?.code).toBe("P2702");
  });

  it("hides lifecycle mutations from a non-owner teacher", async () => {
    const owner = await createTeacher();
    const other = await createTeacher();
    const seeded = await seedPublishedDelivery(owner);

    const cancel = await authedClient(other.accessToken).rpc("teacher_cancel_assignment_delivery", {
      p_delivery_id: seeded.deliveryId,
    });
    expect(cancel.error?.code).toBe("P0501");

    const update = await authedClient(other.accessToken).rpc("teacher_update_delivery_deadline", {
      p_delivery_id: seeded.deliveryId,
      p_deadline: futureDeadline(180),
    });
    expect(update.error?.code).toBe("P0501");
  });
});
