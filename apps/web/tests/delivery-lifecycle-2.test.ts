import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

import type { Database } from "@bujhchi/db";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { POST as duplicateAssignmentApi } from "../src/app/api/v1/teacher/assignments/[id]/duplicate/route";
import { POST as cancelDeliveryApi } from "../src/app/api/v1/teacher/deliveries/[id]/cancel/route";
import { POST as updateDeadlineApi } from "../src/app/api/v1/teacher/deliveries/[id]/deadline/route";
import { POST as restoreDeliveryApi } from "../src/app/api/v1/teacher/deliveries/[id]/restore/route";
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

function rpcClient(token: string): SupabaseClient {
  return authedClient(token) as SupabaseClient;
}

async function signIn(email: string): Promise<string> {
  const result = await anonClient().auth.signInWithPassword({ email, password });
  if (result.error || !result.data.session?.access_token) {
    throw new Error(result.error?.message ?? "failed to sign in");
  }
  return result.data.session.access_token;
}

async function createTeacher(): Promise<{ teacherId: string; accessToken: string }> {
  const email = `delivery-life-2-teacher-${randomUUID().slice(0, 8)}@example.com`;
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
  if (plan.error) throw plan.error;

  return { teacherId, accessToken: await signIn(email) };
}

async function createStudent(): Promise<{ studentId: string; accessToken: string }> {
  const email = `delivery-life-2-student-${randomUUID().slice(0, 8)}@example.com`;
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

async function seedPublishedDelivery(
  teacher: { teacherId: string; accessToken: string },
  student?: { studentId: string },
): Promise<{ assignmentId: string; batchId: string; deliveryId: string }> {
  const assignment = await service
    .from("assignments")
    .insert({
      teacher_id: teacher.teacherId,
      title: `Lifecycle paper ${randomUUID().slice(0, 6)}`,
      subject: "Physics",
      status: "ready",
      extraction_status: "confirmed",
      total_max_marks: 5,
      draft_extraction: { source: "test" },
    })
    .select("id")
    .single();
  if (assignment.error || !assignment.data) throw assignment.error ?? new Error("assignment");
  const assignmentId = assignment.data.id;
  createdAssignmentIds.add(assignmentId);

  const questions = await service.from("assignment_questions").insert([
    {
      assignment_id: assignmentId,
      question_number: "1",
      display_order: 1,
      max_marks: 2,
      question_text: "State Hooke's law.",
      rubric_notes: "Award up to two marks.",
      topic: "Forces",
      is_selected: true,
    },
    {
      assignment_id: assignmentId,
      question_number: "2",
      display_order: 2,
      max_marks: 3,
      question_text: "Calculate acceleration.",
      rubric_notes: "Award method and final answer.",
      is_selected: true,
    },
  ]);
  if (questions.error) throw questions.error;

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
  if (batch.error || !batch.data) throw batch.error ?? new Error("batch");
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
    if (enrollment.error) throw enrollment.error;
  }

  const deliver = await authedClient(teacher.accessToken).rpc("teacher_deliver_assignment", {
    p_assignment_id: assignmentId,
    p_batch_id: batchId,
    p_deadline: futureDeadline(),
  });
  if (deliver.error || !deliver.data?.[0]?.delivery_id) {
    throw deliver.error ?? new Error("deliver");
  }

  return { assignmentId, batchId, deliveryId: deliver.data[0].delivery_id };
}

function listRequest(token: string): Request {
  return new Request("http://localhost/api/v1/student/deliveries", {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
  });
}

function postRequest(token: string | null, body?: unknown): Request {
  return new Request("http://localhost/api", {
    method: "POST",
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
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

describe("delivery restore and assignment duplicate RPCs", () => {
  it("restores a cancelled delivery and makes it visible to the student API again", async () => {
    const teacher = await createTeacher();
    const student = await createStudent();
    const seeded = await seedPublishedDelivery(teacher, student);

    const cancel = await authedClient(teacher.accessToken).rpc("teacher_cancel_assignment_delivery", {
      p_delivery_id: seeded.deliveryId,
    });
    expect(cancel.error).toBeNull();

    const hidden = await listDeliveries(listRequest(student.accessToken));
    expect(((await hidden.json()) as { deliveries: Array<{ delivery_id: string }> }).deliveries)
      .not.toContainEqual(expect.objectContaining({ delivery_id: seeded.deliveryId }));

    const restore = await rpcClient(teacher.accessToken).rpc("teacher_restore_assignment_delivery", {
      p_delivery_id: seeded.deliveryId,
      p_deadline: futureDeadline(180),
    });
    expect(restore.error).toBeNull();

    const visible = await listDeliveries(listRequest(student.accessToken));
    expect(((await visible.json()) as { deliveries: Array<{ delivery_id: string }> }).deliveries)
      .toContainEqual(expect.objectContaining({ delivery_id: seeded.deliveryId }));
  });

  it("requires a replacement deadline when restoring an overdue cancelled delivery", async () => {
    const teacher = await createTeacher();
    const seeded = await seedPublishedDelivery(teacher);

    const cancel = await authedClient(teacher.accessToken).rpc("teacher_cancel_assignment_delivery", {
      p_delivery_id: seeded.deliveryId,
    });
    expect(cancel.error).toBeNull();

    await service
      .from("assignment_deliveries")
      .update({ deadline: pastDeadline() })
      .eq("id", seeded.deliveryId);

    const missing = await rpcClient(teacher.accessToken).rpc("teacher_restore_assignment_delivery", {
      p_delivery_id: seeded.deliveryId,
      p_deadline: null,
    });
    expect(missing.error?.code).toBe("P0505");

    const restored = await rpcClient(teacher.accessToken).rpc("teacher_restore_assignment_delivery", {
      p_delivery_id: seeded.deliveryId,
      p_deadline: futureDeadline(240),
    });
    expect(restored.error).toBeNull();
  });

  it("rejects restoring a published delivery", async () => {
    const teacher = await createTeacher();
    const seeded = await seedPublishedDelivery(teacher);

    const restore = await rpcClient(teacher.accessToken).rpc("teacher_restore_assignment_delivery", {
      p_delivery_id: seeded.deliveryId,
      p_deadline: futureDeadline(180),
    });
    expect(restore.error?.code).toBe("P0504");
  });

  it("duplicates assignment question rows without copying deliveries", async () => {
    const teacher = await createTeacher();
    const seeded = await seedPublishedDelivery(teacher);

    const duplicate = await rpcClient(teacher.accessToken).rpc("teacher_duplicate_assignment", {
      p_assignment_id: seeded.assignmentId,
    });
    expect(duplicate.error).toBeNull();
    const copyId = duplicate.data as string;
    createdAssignmentIds.add(copyId);
    expect(copyId).not.toBe(seeded.assignmentId);

    const [sourceQuestions, copyQuestions, copyDeliveries, copyAssignment] = await Promise.all([
      service.from("assignment_questions").select("question_number, topic").eq("assignment_id", seeded.assignmentId),
      service
        .from("assignment_questions")
        .select("question_number, topic, rubric_notes")
        .eq("assignment_id", copyId)
        .order("display_order"),
      service.from("assignment_deliveries").select("id").eq("assignment_id", copyId),
      service
        .from("assignments")
        .select("id, teacher_id, title, status, extraction_status")
        .eq("id", copyId)
        .eq("teacher_id", teacher.teacherId)
        .single(),
    ]);
    expect(sourceQuestions.data).toHaveLength(2);
    expect(copyQuestions.data).toHaveLength(2);
    expect(copyQuestions.data?.[0]?.topic).toBe("Forces");
    expect(copyQuestions.data?.[1]?.rubric_notes).toBe("Award method and final answer.");
    expect(copyDeliveries.data).toHaveLength(0);
    expect(copyAssignment.error).toBeNull();
    expect(copyAssignment.data?.title).toMatch(/ \(copy\)$/);
    expect(copyAssignment.data?.status).toBe("ready");
    expect(copyAssignment.data?.extraction_status).toBe("confirmed");
  });
});

describe("teacher Bearer delivery lifecycle endpoints", () => {
  it("handles happy path, non-owner, and unauthenticated requests for all four endpoints", async () => {
    const owner = await createTeacher();
    const other = await createTeacher();

    const cancelSeed = await seedPublishedDelivery(owner);
    const cancelOk = await cancelDeliveryApi(postRequest(owner.accessToken), {
      params: Promise.resolve({ id: cancelSeed.deliveryId }),
    });
    expect(cancelOk.status).toBe(200);
    const cancelOther = await cancelDeliveryApi(postRequest(other.accessToken), {
      params: Promise.resolve({ id: cancelSeed.deliveryId }),
    });
    expect(cancelOther.status).toBe(404);
    const cancelUnauth = await cancelDeliveryApi(postRequest(null), {
      params: Promise.resolve({ id: cancelSeed.deliveryId }),
    });
    expect(cancelUnauth.status).toBe(401);

    const deadlineSeed = await seedPublishedDelivery(owner);
    const deadlineOk = await updateDeadlineApi(
      postRequest(owner.accessToken, { deadline: futureDeadline(240) }),
      { params: Promise.resolve({ id: deadlineSeed.deliveryId }) },
    );
    expect(deadlineOk.status).toBe(200);
    const deadlineOther = await updateDeadlineApi(
      postRequest(other.accessToken, { deadline: futureDeadline(240) }),
      { params: Promise.resolve({ id: deadlineSeed.deliveryId }) },
    );
    expect(deadlineOther.status).toBe(404);
    const deadlineUnauth = await updateDeadlineApi(postRequest(null, { deadline: futureDeadline(240) }), {
      params: Promise.resolve({ id: deadlineSeed.deliveryId }),
    });
    expect(deadlineUnauth.status).toBe(401);

    const restoreSeed = await seedPublishedDelivery(owner);
    const cancelForRestore = await authedClient(owner.accessToken).rpc(
      "teacher_cancel_assignment_delivery",
      { p_delivery_id: restoreSeed.deliveryId },
    );
    expect(cancelForRestore.error).toBeNull();
    const restoreOk = await restoreDeliveryApi(
      postRequest(owner.accessToken, { deadline: futureDeadline(240) }),
      { params: Promise.resolve({ id: restoreSeed.deliveryId }) },
    );
    expect(restoreOk.status).toBe(200);
    const restoreOther = await restoreDeliveryApi(
      postRequest(other.accessToken, { deadline: futureDeadline(240) }),
      { params: Promise.resolve({ id: restoreSeed.deliveryId }) },
    );
    expect(restoreOther.status).toBe(404);
    const restoreUnauth = await restoreDeliveryApi(postRequest(null, { deadline: futureDeadline(240) }), {
      params: Promise.resolve({ id: restoreSeed.deliveryId }),
    });
    expect(restoreUnauth.status).toBe(401);

    const duplicateSeed = await seedPublishedDelivery(owner);
    const duplicateOk = await duplicateAssignmentApi(postRequest(owner.accessToken), {
      params: Promise.resolve({ id: duplicateSeed.assignmentId }),
    });
    expect(duplicateOk.status).toBe(200);
    const duplicateBody = (await duplicateOk.json()) as { assignment_id: string };
    createdAssignmentIds.add(duplicateBody.assignment_id);
    expect(duplicateBody.assignment_id).not.toBe(duplicateSeed.assignmentId);
    const duplicateOther = await duplicateAssignmentApi(postRequest(other.accessToken), {
      params: Promise.resolve({ id: duplicateSeed.assignmentId }),
    });
    expect(duplicateOther.status).toBe(404);
    const duplicateUnauth = await duplicateAssignmentApi(postRequest(null), {
      params: Promise.resolve({ id: duplicateSeed.assignmentId }),
    });
    expect(duplicateUnauth.status).toBe(401);
  });
});
