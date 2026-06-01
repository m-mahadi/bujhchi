import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

import type { Database } from "@bujhchi/db";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { GET as listDeliveries } from "../src/app/api/v1/student/deliveries/route";
import { GET as deliveryDetail } from "../src/app/api/v1/student/deliveries/[id]/route";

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

async function signIn(email: string): Promise<string> {
  const result = await anonClient().auth.signInWithPassword({ email, password });
  if (result.error || !result.data.session?.access_token) {
    throw new Error(result.error?.message ?? "failed to sign in");
  }
  return result.data.session.access_token;
}

async function createTeacher(): Promise<{ teacherId: string; accessToken: string }> {
  const email = `block23-teacher-${randomUUID().slice(0, 8)}@example.com`;
  createdEmails.add(email);

  const authUser = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (authUser.error || !authUser.data.user) {
    throw new Error(authUser.error?.message ?? "failed to create teacher auth user");
  }

  const rpc = await service.rpc("create_signup_identity", {
    p_auth_user_id: authUser.data.user.id,
    p_role: "teacher",
    p_full_name: "Block 23 Teacher",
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
  const email = `block23-student-${randomUUID().slice(0, 8)}@example.com`;
  createdEmails.add(email);

  const authUser = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (authUser.error || !authUser.data.user) {
    throw new Error(authUser.error?.message ?? "failed to create student auth user");
  }

  const rpc = await service.rpc("create_signup_identity", {
    p_auth_user_id: authUser.data.user.id,
    p_role: "student",
    p_full_name: "Block 23 Student",
    p_email: email,
  });
  if (rpc.error || !rpc.data?.[0]) {
    throw new Error(rpc.error?.message ?? "failed to create student profile");
  }

  return { studentId: rpc.data[0].profile_id, accessToken: await signIn(email) };
}

const MARK_SCHEME_SECRET = `TOP-SECRET-MARKSCHEME-${randomUUID()}`;

type SeededDelivery = {
  assignmentId: string;
  batchId: string;
  deliveryId: string;
  deadline: string;
  title: string;
  batchName: string;
};

/**
 * Builds a confirmed assignment, an active batch with the given student
 * enrolled, then publishes through the real `teacher_deliver_assignment` RPC —
 * which writes the student-safe snapshot AND the student's submission slot.
 */
async function seedDeliveredAssignment(
  teacher: { teacherId: string; accessToken: string },
  student: { studentId: string },
): Promise<SeededDelivery> {
  const title = `KVL practice ${randomUUID().slice(0, 6)}`;
  const assignmentInsert = await service
    .from("assignments")
    .insert({
      teacher_id: teacher.teacherId,
      title,
      subject: "Physics",
      status: "ready",
      extraction_status: "confirmed",
      total_max_marks: 8,
    })
    .select("id")
    .single();
  if (assignmentInsert.error || !assignmentInsert.data) {
    throw assignmentInsert.error ?? new Error("failed to insert assignment");
  }
  const assignmentId = assignmentInsert.data.id;
  createdAssignmentIds.add(assignmentId);

  const questions = await service.from("assignment_questions").insert([
    {
      assignment_id: assignmentId,
      question_number: "1",
      display_order: 1,
      max_marks: 5,
      question_text: "Describe the force diagram for the beam.",
      rubric_notes: MARK_SCHEME_SECRET,
      is_selected: true,
    },
    {
      assignment_id: assignmentId,
      question_number: "2",
      display_order: 2,
      max_marks: 3,
      question_text: "Calculate the moment about pivot A.",
      rubric_notes: `${MARK_SCHEME_SECRET}-two`,
      is_selected: true,
    },
  ]);
  if (questions.error) {
    throw questions.error;
  }

  const batchName = `AS Physics ${randomUUID().slice(0, 6)}`;
  const batchInsert = await service
    .from("batches")
    .insert({
      teacher_id: teacher.teacherId,
      name: batchName,
      subject: "Physics",
      join_code: randomJoinCode(),
      status: "active",
    })
    .select("id")
    .single();
  if (batchInsert.error || !batchInsert.data) {
    throw batchInsert.error ?? new Error("failed to insert batch");
  }
  const batchId = batchInsert.data.id;
  createdBatchIds.add(batchId);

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

  const deadline = futureDeadline();
  const teacherClient = createClient<Database>(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${teacher.accessToken}` } },
  });
  const deliver = await teacherClient.rpc("teacher_deliver_assignment", {
    p_assignment_id: assignmentId,
    p_batch_id: batchId,
    p_deadline: deadline,
  });
  if (deliver.error || !deliver.data?.[0]?.delivery_id) {
    throw deliver.error ?? new Error("failed to deliver assignment");
  }

  return {
    assignmentId,
    batchId,
    deliveryId: deliver.data[0].delivery_id,
    deadline,
    title,
    batchName,
  };
}

function listRequest(token?: string): Request {
  return new Request("http://localhost/api/v1/student/deliveries", {
    method: "GET",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

function detailResponse(deliveryId: string, token?: string): Promise<Response> {
  const request = new Request(`http://localhost/api/v1/student/deliveries/${deliveryId}`, {
    method: "GET",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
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

describe("Block 23 student dashboard + question view read API", () => {
  it("lists the delivered assignment for the enrolled student with student-safe fields", async () => {
    const teacher = await createTeacher();
    const student = await createStudent();
    const seeded = await seedDeliveredAssignment(teacher, student);

    const response = await listDeliveries(listRequest(student.accessToken));
    expect(response.status).toBe(200);
    const raw = await response.text();
    expect(raw).not.toContain(MARK_SCHEME_SECRET);

    const body = JSON.parse(raw) as {
      deliveries: Array<Record<string, unknown>>;
    };
    expect(body.deliveries).toHaveLength(1);
    const item = body.deliveries[0]!;
    expect(item.delivery_id).toBe(seeded.deliveryId);
    expect(item.assignment_title).toBe(seeded.title);
    expect(item.batch_name).toBe(seeded.batchName);
    // Postgres serializes timestamptz as `+00:00`, JS toISOString as `.000Z`;
    // compare the instant, not the string spelling.
    expect(Date.parse(item.deadline as string)).toBe(Date.parse(seeded.deadline));
    expect(item.submission_status).toBe("not_started");
    expect(item.question_count).toBe(2);
    expect(item.total_max_marks).toBe(8);
    expect(item).not.toHaveProperty("mark_scheme_text");
  });

  it("returns the question view ordered by display_order and without mark scheme", async () => {
    const teacher = await createTeacher();
    const student = await createStudent();
    const seeded = await seedDeliveredAssignment(teacher, student);

    const response = await detailResponse(seeded.deliveryId, student.accessToken);
    expect(response.status).toBe(200);
    const raw = await response.text();
    expect(raw).not.toContain(MARK_SCHEME_SECRET);

    const body = JSON.parse(raw) as {
      assignment_title: string;
      total_max_marks: number;
      question_count: number;
      questions: Array<{ display_order: number; question_number: string; question_text: string; max_marks: number }>;
    };
    expect(body.assignment_title).toBe(seeded.title);
    expect(body.total_max_marks).toBe(8);
    expect(body.question_count).toBe(2);
    expect(body.questions.map((q) => q.display_order)).toEqual([1, 2]);
    expect(body.questions[0]!.question_text).toBe("Describe the force diagram for the beam.");
    expect(body.questions[1]!.max_marks).toBe(3);
    for (const question of body.questions) {
      expect(question).not.toHaveProperty("mark_scheme_text");
      expect(question).not.toHaveProperty("rubric_notes");
    }
  });

  it("isolates students: a non-enrolled student sees an empty list and 404 on detail", async () => {
    const teacher = await createTeacher();
    const enrolled = await createStudent();
    const stranger = await createStudent();
    const seeded = await seedDeliveredAssignment(teacher, enrolled);

    const list = await listDeliveries(listRequest(stranger.accessToken));
    expect(list.status).toBe(200);
    expect(((await list.json()) as { deliveries: unknown[] }).deliveries).toHaveLength(0);

    const detail = await detailResponse(seeded.deliveryId, stranger.accessToken);
    expect(detail.status).toBe(404);
    expect(((await detail.json()) as { error: { code: string } }).error.code).toBe(
      "DELIVERY_NOT_FOUND",
    );
  });

  it("rejects unauthenticated and teacher callers", async () => {
    const teacher = await createTeacher();
    const student = await createStudent();
    const seeded = await seedDeliveredAssignment(teacher, student);

    const anon = await listDeliveries(listRequest());
    expect(anon.status).toBe(401);
    expect(((await anon.json()) as { error: { code: string } }).error.code).toBe("UNAUTHORIZED");

    const teacherCall = await listDeliveries(listRequest(teacher.accessToken));
    expect(teacherCall.status).toBe(403);
    expect(((await teacherCall.json()) as { error: { code: string } }).error.code).toBe("FORBIDDEN");

    const teacherDetail = await detailResponse(seeded.deliveryId, teacher.accessToken);
    expect(teacherDetail.status).toBe(403);
  });

  it("returns 404 for unknown and malformed delivery ids", async () => {
    const student = await createStudent();

    const unknown = await detailResponse(randomUUID(), student.accessToken);
    expect(unknown.status).toBe(404);
    expect(((await unknown.json()) as { error: { code: string } }).error.code).toBe(
      "DELIVERY_NOT_FOUND",
    );

    const malformed = await detailResponse("not-a-uuid", student.accessToken);
    expect(malformed.status).toBe(404);
    expect(((await malformed.json()) as { error: { code: string } }).error.code).toBe(
      "DELIVERY_NOT_FOUND",
    );
  });
});
