import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import type { Database } from "@bujhchi/db";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { POST as createAssignment } from "../src/app/api/v1/assignments/route";
import { POST as uploadMaterial } from "../src/app/api/v1/assignments/[id]/upload-material/route";
import { POST as confirmQuestions } from "../src/app/api/v1/assignments/[id]/confirm-questions/route";
import { POST as deliverAssignment } from "../src/app/api/v1/assignments/[id]/deliver/route";
import { GET as questionReview } from "../src/app/api/v1/assignments/[id]/question-review/route";
import { GET as materialReadUrls } from "../src/app/api/v1/assignments/[id]/material-read-urls/route";

type Client = SupabaseClient<Database>;

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const password = "test-password-123";
const createdEmails = new Set<string>();
const idempotencyRecords: Array<{ scope: string; key: string }> = [];
const createdAssignmentIds = new Set<string>();
const createdBatchIds = new Set<string>();

let service: Client;
let anonKey: string;
let supabaseUrl: string;

const tinyPdf = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n");
const joinCodeAlphabet = "BCDFGHJKMNPQRSTVWXYZ23456789";

function ensureSupabaseEnv(): void {
  if (
    process.env.SUPABASE_SERVICE_ROLE_KEY &&
    (process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
  ) {
    supabaseUrl =
      process.env.SUPABASE_URL ??
      process.env.NEXT_PUBLIC_SUPABASE_URL ??
      "http://127.0.0.1:54321";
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

async function createTeacher(options?: {
  withPlan?: boolean;
}): Promise<{ email: string; teacherId: string; accessToken: string }> {
  const suffix = randomUUID().slice(0, 8);
  const email = `block19-teacher-${suffix}@example.com`;
  createdEmails.add(email);

  const authUser = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (authUser.error || !authUser.data.user) {
    throw new Error(authUser.error?.message ?? "failed to create auth user");
  }

  const rpc = await service.rpc("create_signup_identity", {
    p_auth_user_id: authUser.data.user.id,
    p_role: "teacher",
    p_full_name: "Block 19 Teacher",
    p_email: email,
  });
  if (rpc.error || !rpc.data?.[0]) {
    throw new Error(rpc.error?.message ?? "failed to create teacher profile");
  }

  const teacherId = rpc.data[0].profile_id;

  if (options?.withPlan !== false) {
    const planStart = new Date(Date.now() - 60_000).toISOString();
    const planEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    await service.from("teacher_plan_periods").insert({
      teacher_id: teacherId,
      status: "active",
      started_at: planStart,
      expires_at: planEnd,
      included_credits_granted: 500,
    });
  }

  const signIn = await anonClient().auth.signInWithPassword({ email, password });
  if (signIn.error || !signIn.data.session?.access_token) {
    throw new Error(signIn.error?.message ?? "failed to sign in teacher");
  }

  return { email, teacherId, accessToken: signIn.data.session.access_token };
}

async function createStudent(): Promise<{ studentId: string; accessToken: string }> {
  const suffix = randomUUID().slice(0, 8);
  const email = `block19-student-${suffix}@example.com`;
  createdEmails.add(email);

  const authUser = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (authUser.error || !authUser.data.user) {
    throw new Error(authUser.error?.message ?? "failed to create auth user");
  }

  const rpc = await service.rpc("create_signup_identity", {
    p_auth_user_id: authUser.data.user.id,
    p_role: "student",
    p_full_name: "Block 19 Student",
    p_email: email,
  });
  if (rpc.error || !rpc.data?.[0]) {
    throw new Error(rpc.error?.message ?? "failed to create student profile");
  }

  const signIn = await anonClient().auth.signInWithPassword({ email, password });
  if (signIn.error || !signIn.data.session?.access_token) {
    throw new Error(signIn.error?.message ?? "failed to sign in student");
  }

  return { studentId: rpc.data[0].profile_id, accessToken: signIn.data.session.access_token };
}

function idempotencyKey(scope: string): string {
  const key = `block19-${randomUUID()}`;
  idempotencyRecords.push({ scope, key });
  return key;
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

function futureDeadline(minutes = 60): string {
  return new Date(Date.now() + minutes * 60_000).toISOString();
}

function pastDeadline(): string {
  return new Date(Date.now() - 60_000).toISOString();
}

function testClientIp(): string {
  const seed = randomUUID().replace(/-/g, "");
  return `10.${Number.parseInt(seed.slice(0, 2), 16)}.${Number.parseInt(
    seed.slice(2, 4),
    16,
  )}.${Number.parseInt(seed.slice(4, 6), 16)}`;
}

async function createAssignmentForTeacher(
  teacher: { accessToken: string },
  body: { title: string; subject: string; description?: string } = {
    title: "Paper 1",
    subject: "Physics",
  },
): Promise<{ assignmentId: string; title: string }> {
  const scope = "POST:/api/v1/assignments";
  const response = await createAssignment(
    new Request("http://localhost/api/v1/assignments", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${teacher.accessToken}`,
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey(scope),
        "X-Forwarded-For": testClientIp(),
      },
      body: JSON.stringify(body),
    }),
  );

  expect(response.status).toBe(201);
  const json = (await response.json()) as { assignment_id: string; title: string; status: string };
  createdAssignmentIds.add(json.assignment_id);
  return { assignmentId: json.assignment_id, title: json.title };
}

async function provisionUpload(
  teacher: { accessToken: string },
  assignmentId: string,
  fileKind: "question_paper" | "mark_scheme",
  key?: string,
): Promise<{
  storage_path: string;
  upload: { bucket: string; path: string; token: string };
}> {
  const scope = `POST:/api/v1/assignments/${assignmentId}/upload-material`;
  const response = await uploadMaterial(
    new Request(`http://localhost/api/v1/assignments/${assignmentId}/upload-material`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${teacher.accessToken}`,
        "Content-Type": "application/json",
        "Idempotency-Key": key ?? idempotencyKey(scope),
        "X-Forwarded-For": testClientIp(),
      },
      body: JSON.stringify({ assignment_id: assignmentId, file_kind: fileKind }),
    }),
    { params: Promise.resolve({ id: assignmentId }) },
  );

  expect(response.status).toBe(200);
  return (await response.json()) as {
    storage_path: string;
    upload: { bucket: string; path: string; token: string };
  };
}

async function createBatchForTeacher(
  teacher: { teacherId: string },
  options: { status?: "active" | "archived"; name?: string } = {},
): Promise<{ batchId: string }> {
  const insert = await service
    .from("batches")
    .insert({
      teacher_id: teacher.teacherId,
      name: options.name ?? `Block 22 Batch ${randomUUID().slice(0, 6)}`,
      subject: "Physics",
      join_code: randomJoinCode(),
      status: options.status ?? "active",
    })
    .select("id")
    .single();

  expect(insert.error).toBeNull();
  const batchId = insert.data?.id;
  if (!batchId) {
    throw new Error("failed to create batch");
  }
  createdBatchIds.add(batchId);
  return { batchId };
}

async function createActiveEnrollment(batchId: string, studentId: string): Promise<void> {
  const now = new Date().toISOString();
  const insert = await service.from("enrollments").insert({
    student_id: studentId,
    batch_id: batchId,
    status: "active",
    requested_at: now,
    responded_at: now,
    joined_at: now,
    last_activated_at: now,
  });

  expect(insert.error).toBeNull();
}

async function deliverForTeacher(
  teacher: { accessToken: string },
  assignmentId: string,
  body: { assignment_id: string; batch_id: string; deadline: string },
  key?: string,
): Promise<Response> {
  const scope = `POST:/api/v1/assignments/${assignmentId}/deliver`;
  return deliverAssignment(
    new Request(`http://localhost/api/v1/assignments/${assignmentId}/deliver`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${teacher.accessToken}`,
        "Content-Type": "application/json",
        "Idempotency-Key": key ?? idempotencyKey(scope),
        "X-Forwarded-For": testClientIp(),
      },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: assignmentId }) },
  );
}

async function cleanupEmail(email: string): Promise<void> {
  const users = await service.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const match = users.data.users.find((user) => user.email?.toLowerCase() === email.toLowerCase());
  if (!match) return;

  const teacher = await service.from("teachers").select("id").eq("auth_user_id", match.id).maybeSingle();
  if (teacher.data?.id) {
    const assignmentIds =
      (await service.from("assignments").select("id").eq("teacher_id", teacher.data.id)).data?.map(
        (row) => row.id,
      ) ?? [];
    if (assignmentIds.length > 0) {
      await service.from("assignments").delete().in("id", assignmentIds);
    }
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
  for (const record of idempotencyRecords) {
    await service
      .from("idempotency_keys")
      .delete()
      .eq("scope", record.scope)
      .eq("idempotency_key", record.key);
  }
  idempotencyRecords.length = 0;

  for (const assignmentId of createdAssignmentIds) {
    const deliveries =
      (await service.from("assignment_deliveries").select("id").eq("assignment_id", assignmentId))
        .data ?? [];
    const deliveryIds = deliveries.map((row) => row.id);

    if (deliveryIds.length > 0) {
      const submissions =
        (await service
          .from("submissions")
          .select("id")
          .in("assignment_delivery_id", deliveryIds)).data ?? [];
      const submissionIds = submissions.map((row) => row.id);

      if (submissionIds.length > 0) {
        await service.from("submission_answers").delete().in("submission_id", submissionIds);
        await service.from("submissions").delete().in("id", submissionIds);
      }

      await service
        .from("delivery_grading_snapshot")
        .delete()
        .in("assignment_delivery_id", deliveryIds);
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

describe("Block 19 assignment create + PDF upload", () => {
  it("teacher creates a draft assignment with null storage paths", async () => {
    const teacher = await createTeacher();
    const { assignmentId } = await createAssignmentForTeacher(teacher, {
      title: "Unit 3 Mock",
      subject: "Chemistry",
      description: "Morning paper",
    });

    const row = await service
      .from("assignments")
      .select("id, status, qp_storage_path, ms_storage_path, teacher_id")
      .eq("id", assignmentId)
      .single();

    expect(row.error).toBeNull();
    expect(row.data?.status).toBe("draft");
    expect(row.data?.teacher_id).toBe(teacher.teacherId);
    expect(row.data?.qp_storage_path).toBeNull();
    expect(row.data?.ms_storage_path).toBeNull();
  });

  it("uploads both materials and records both storage paths", async () => {
    const teacher = await createTeacher();
    const { assignmentId } = await createAssignmentForTeacher(teacher);

    const qp = await provisionUpload(teacher, assignmentId, "question_paper");
    const ms = await provisionUpload(teacher, assignmentId, "mark_scheme");

    const qpUpload = await anonClient()
      .storage.from(qp.upload.bucket)
      .uploadToSignedUrl(qp.upload.path, qp.upload.token, tinyPdf, {
        contentType: "application/pdf",
      });
    expect(qpUpload.error).toBeNull();

    const msUpload = await anonClient()
      .storage.from(ms.upload.bucket)
      .uploadToSignedUrl(ms.upload.path, ms.upload.token, tinyPdf, {
        contentType: "application/pdf",
      });
    expect(msUpload.error).toBeNull();

    const row = await service
      .from("assignments")
      .select("qp_storage_path, ms_storage_path")
      .eq("id", assignmentId)
      .single();

    expect(row.data?.qp_storage_path).toBe(qp.storage_path);
    expect(row.data?.ms_storage_path).toBe(ms.storage_path);
    expect(row.data?.qp_storage_path).toMatch(
      new RegExp(`^teachers/${teacher.teacherId}/assignments/${assignmentId}/question-paper/`),
    );
    expect(row.data?.ms_storage_path).toMatch(
      new RegExp(`^teachers/${teacher.teacherId}/assignments/${assignmentId}/mark-scheme/`),
    );
  });

  it("anonymous callers cannot read uploaded PDF bytes", async () => {
    const teacher = await createTeacher();
    const { assignmentId } = await createAssignmentForTeacher(teacher);
    const qp = await provisionUpload(teacher, assignmentId, "question_paper");

    const upload = await anonClient()
      .storage.from(qp.upload.bucket)
      .uploadToSignedUrl(qp.upload.path, qp.upload.token, tinyPdf, {
        contentType: "application/pdf",
      });
    expect(upload.error).toBeNull();

    const publicUrl = `${supabaseUrl}/storage/v1/object/public/${qp.upload.bucket}/${encodeURIComponent(qp.upload.path)}`;
    const publicResponse = await fetch(publicUrl);
    expect(publicResponse.status).not.toBe(200);

    const objectUrl = `${supabaseUrl}/storage/v1/object/${qp.upload.bucket}/${encodeURIComponent(qp.upload.path)}`;
    const objectResponse = await fetch(objectUrl);
    expect(objectResponse.status).not.toBe(200);

    const download = await anonClient().storage.from(qp.upload.bucket).download(qp.upload.path);
    expect(download.error).toBeTruthy();
  });

  it("rejects unauthenticated and student callers", async () => {
    const student = await createStudent();
    const teacher = await createTeacher();
    const { assignmentId } = await createAssignmentForTeacher(teacher);

    const unauthCreate = await createAssignment(
      new Request("http://localhost/api/v1/assignments", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey("POST:/api/v1/assignments"),
        },
        body: JSON.stringify({ title: "Blocked", subject: "Physics" }),
      }),
    );
    expect(unauthCreate.status).toBe(401);

    const studentCreate = await createAssignment(
      new Request("http://localhost/api/v1/assignments", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${student.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey("POST:/api/v1/assignments"),
        },
        body: JSON.stringify({ title: "Blocked", subject: "Physics" }),
      }),
    );
    expect(studentCreate.status).toBe(403);

    const unauthUpload = await uploadMaterial(
      new Request(`http://localhost/api/v1/assignments/${assignmentId}/upload-material`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey(`POST:/api/v1/assignments/${assignmentId}/upload-material`),
        },
        body: JSON.stringify({ assignment_id: assignmentId, file_kind: "question_paper" }),
      }),
      { params: Promise.resolve({ id: assignmentId }) },
    );
    expect(unauthUpload.status).toBe(401);

    const studentUpload = await uploadMaterial(
      new Request(`http://localhost/api/v1/assignments/${assignmentId}/upload-material`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${student.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey(`POST:/api/v1/assignments/${assignmentId}/upload-material`),
        },
        body: JSON.stringify({ assignment_id: assignmentId, file_kind: "question_paper" }),
      }),
      { params: Promise.resolve({ id: assignmentId }) },
    );
    expect(studentUpload.status).toBe(403);
  });

  it("blocks teacher without active plan", async () => {
    const noPlan = await createTeacher({ withPlan: false });
    const active = await createTeacher();
    const { assignmentId } = await createAssignmentForTeacher(active);

    const createResponse = await createAssignment(
      new Request("http://localhost/api/v1/assignments", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${noPlan.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey("POST:/api/v1/assignments"),
        },
        body: JSON.stringify({ title: "No plan", subject: "Physics" }),
      }),
    );
    expect(createResponse.status).toBe(403);

    const uploadResponse = await uploadMaterial(
      new Request(`http://localhost/api/v1/assignments/${assignmentId}/upload-material`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${noPlan.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey(`POST:/api/v1/assignments/${assignmentId}/upload-material`),
        },
        body: JSON.stringify({ assignment_id: assignmentId, file_kind: "question_paper" }),
      }),
      { params: Promise.resolve({ id: assignmentId }) },
    );
    expect(uploadResponse.status).toBe(403);
  });

  it("hides another teacher assignment from upload-material", async () => {
    const owner = await createTeacher();
    const other = await createTeacher();
    const { assignmentId } = await createAssignmentForTeacher(owner);

    const response = await uploadMaterial(
      new Request(`http://localhost/api/v1/assignments/${assignmentId}/upload-material`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${other.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey(`POST:/api/v1/assignments/${assignmentId}/upload-material`),
        },
        body: JSON.stringify({ assignment_id: assignmentId, file_kind: "question_paper" }),
      }),
      { params: Promise.resolve({ id: assignmentId }) },
    );

    expect(response.status).toBe(404);
    const json = (await response.json()) as { error: { code: string } };
    expect(json.error.code).toBe("ASSIGNMENT_NOT_FOUND");

    const row = await service
      .from("assignments")
      .select("qp_storage_path, ms_storage_path")
      .eq("id", assignmentId)
      .single();
    expect(row.data?.qp_storage_path).toBeNull();
    expect(row.data?.ms_storage_path).toBeNull();
  });

  it("validates request bodies and idempotency keys", async () => {
    const teacher = await createTeacher();
    const { assignmentId } = await createAssignmentForTeacher(teacher);

    const missingTitle = await createAssignment(
      new Request("http://localhost/api/v1/assignments", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${teacher.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey("POST:/api/v1/assignments"),
        },
        body: JSON.stringify({ subject: "Physics" }),
      }),
    );
    expect(missingTitle.status).toBe(400);

    const createScope = "POST:/api/v1/assignments";
    const createKey = idempotencyKey(createScope);
    const createBody = { title: "Replayable", subject: "Physics" };

    const firstCreate = await createAssignment(
      new Request("http://localhost/api/v1/assignments", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${teacher.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": createKey,
        },
        body: JSON.stringify(createBody),
      }),
    );
    expect(firstCreate.status).toBe(201);
    const firstCreateJson = (await firstCreate.json()) as { assignment_id: string };
    createdAssignmentIds.add(firstCreateJson.assignment_id);

    const replayCreate = await createAssignment(
      new Request("http://localhost/api/v1/assignments", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${teacher.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": createKey,
        },
        body: JSON.stringify(createBody),
      }),
    );
    expect(replayCreate.status).toBe(201);
    const replayCreateJson = (await replayCreate.json()) as { assignment_id: string };
    expect(replayCreateJson.assignment_id).toBe(firstCreateJson.assignment_id);

    const reusedCreateKey = idempotencyKey(createScope);
    const originalCreate = await createAssignment(
      new Request("http://localhost/api/v1/assignments", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${teacher.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": reusedCreateKey,
        },
        body: JSON.stringify({ title: "Original", subject: "Physics" }),
      }),
    );
    expect(originalCreate.status).toBe(201);
    const originalCreateJson = (await originalCreate.json()) as { assignment_id: string };
    createdAssignmentIds.add(originalCreateJson.assignment_id);

    const differentCreateBody = await createAssignment(
      new Request("http://localhost/api/v1/assignments", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${teacher.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": reusedCreateKey,
        },
        body: JSON.stringify({ title: "Changed", subject: "Physics" }),
      }),
    );
    expect(differentCreateBody.status).toBe(422);

    const badKind = await uploadMaterial(
      new Request(`http://localhost/api/v1/assignments/${assignmentId}/upload-material`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${teacher.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey(`POST:/api/v1/assignments/${assignmentId}/upload-material`),
        },
        body: JSON.stringify({ assignment_id: assignmentId, file_kind: "answer" }),
      }),
      { params: Promise.resolve({ id: assignmentId }) },
    );
    expect(badKind.status).toBe(400);

    const mismatchedId = await uploadMaterial(
      new Request(`http://localhost/api/v1/assignments/${assignmentId}/upload-material`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${teacher.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey(`POST:/api/v1/assignments/${assignmentId}/upload-material`),
        },
        body: JSON.stringify({ assignment_id: randomUUID(), file_kind: "question_paper" }),
      }),
      { params: Promise.resolve({ id: assignmentId }) },
    );
    expect(mismatchedId.status).toBe(400);

    const scope = `POST:/api/v1/assignments/${assignmentId}/upload-material`;
    const key = idempotencyKey(scope);
    const body = { assignment_id: assignmentId, file_kind: "question_paper" as const };

    const first = await uploadMaterial(
      new Request(`http://localhost/api/v1/assignments/${assignmentId}/upload-material`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${teacher.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": key,
        },
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ id: assignmentId }) },
    );
    expect(first.status).toBe(200);
    const firstJson = (await first.json()) as { storage_path: string };

    const replay = await uploadMaterial(
      new Request(`http://localhost/api/v1/assignments/${assignmentId}/upload-material`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${teacher.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": key,
        },
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ id: assignmentId }) },
    );
    expect(replay.status).toBe(200);
    const replayJson = (await replay.json()) as { storage_path: string };
    expect(replayJson.storage_path).toBe(firstJson.storage_path);

    const reusedKey = idempotencyKey(scope);
    await uploadMaterial(
      new Request(`http://localhost/api/v1/assignments/${assignmentId}/upload-material`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${teacher.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": reusedKey,
        },
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ id: assignmentId }) },
    );

    const differentBody = await uploadMaterial(
      new Request(`http://localhost/api/v1/assignments/${assignmentId}/upload-material`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${teacher.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": reusedKey,
        },
        body: JSON.stringify({ assignment_id: assignmentId, file_kind: "mark_scheme" }),
      }),
      { params: Promise.resolve({ id: assignmentId }) },
    );
    expect(differentBody.status).toBe(422);

    const missingKey = await createAssignment(
      new Request("http://localhost/api/v1/assignments", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${teacher.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ title: "Needs key", subject: "Physics" }),
      }),
    );
    expect(missingKey.status).toBe(400);
    const missingKeyJson = (await missingKey.json()) as { error: { code: string } };
    expect(missingKeyJson.error.code).toBe("IDEMPOTENCY_KEY_REQUIRED");
  });

  it("rejects oversized and non-pdf uploads at storage", async () => {
    const teacher = await createTeacher();
    const { assignmentId } = await createAssignmentForTeacher(teacher);
    const qp = await provisionUpload(teacher, assignmentId, "question_paper");

    const oversized = Buffer.alloc(21 * 1024 * 1024, 0x25);
    const tooLarge = await anonClient()
      .storage.from(qp.upload.bucket)
      .uploadToSignedUrl(qp.upload.path, qp.upload.token, oversized, {
        contentType: "application/pdf",
      });
    expect(tooLarge.error).toBeTruthy();

    const ms = await provisionUpload(teacher, assignmentId, "mark_scheme");
    const wrongMime = await anonClient()
      .storage.from(ms.upload.bucket)
      .uploadToSignedUrl(ms.upload.path, ms.upload.token, tinyPdf, {
        contentType: "text/plain",
      });
    expect(wrongMime.error).toBeTruthy();
  });
});

function block20StyleDraft(input: {
  teacherId: string;
  assignmentId: string;
  contextPath: string;
}) {
  return {
    questions: [
      {
        display_order: 1,
        question_number: "1",
        question_text: "Describe the force diagram.",
        max_marks: 5,
        mark_scheme_text: "Award up to 5 marks for a labelled diagram.",
        context_page_numbers: [1, 2],
        context_regions: [
          { page_number: 1, kind: "context_prelude" },
          { page_number: 2, kind: "question" },
        ],
        context_document: {
          storage_path: input.contextPath,
          source_file_kind: "question_paper",
          page_numbers: [1, 2],
          regions: [
            { page_number: 1, kind: "context_prelude" },
            { page_number: 2, kind: "question" },
          ],
          page_count: 2,
          mime_type: "application/pdf",
        },
      },
      {
        display_order: 2,
        question_number: "2",
        question_text: "Calculate acceleration.",
        max_marks: 3,
        mark_scheme_text: "1 mark each step.",
        context_page_numbers: [3],
        context_regions: [{ page_number: 3, kind: "question" }],
        context_document: {
          storage_path: `${input.contextPath.replace(/q1/, "q2")}`,
          source_file_kind: "question_paper",
          page_numbers: [3],
          regions: [{ page_number: 3, kind: "question" }],
          page_count: 1,
          mime_type: "application/pdf",
        },
      },
    ],
  };
}

async function seedExtractedAssignment(teacher: {
  teacherId: string;
  accessToken: string;
}): Promise<{ assignmentId: string; contextPath: string }> {
  const { assignmentId } = await createAssignmentForTeacher(teacher);
  const qp = await provisionUpload(teacher, assignmentId, "question_paper");
  const ms = await provisionUpload(teacher, assignmentId, "mark_scheme");

  await anonClient()
    .storage.from(qp.upload.bucket)
    .uploadToSignedUrl(qp.upload.path, qp.upload.token, tinyPdf, {
      contentType: "application/pdf",
    });
  await anonClient()
    .storage.from(ms.upload.bucket)
    .uploadToSignedUrl(ms.upload.path, ms.upload.token, tinyPdf, {
      contentType: "application/pdf",
    });

  const contextPath = `teachers/${teacher.teacherId}/assignments/${assignmentId}/question-paper/derived/q1.pdf`;
  const draft = block20StyleDraft({
    teacherId: teacher.teacherId,
    assignmentId,
    contextPath,
  });

  const update = await service
    .from("assignments")
    .update({
      qp_storage_path: qp.storage_path,
      ms_storage_path: ms.storage_path,
      draft_extraction: draft,
      extraction_status: "extracted",
    })
    .eq("id", assignmentId);

  expect(update.error).toBeNull();
  return { assignmentId, contextPath };
}

async function confirmForTeacher(
  teacher: { accessToken: string },
  assignmentId: string,
  body: {
    assignment_id: string;
    questions: Array<{
      question_number: string;
      question_text: string;
      max_marks: number;
      mark_scheme_text: string;
      is_selected: boolean;
    }>;
  },
  key?: string,
): Promise<Response> {
  const scope = `POST:/api/v1/assignments/${assignmentId}/confirm-questions`;
  return confirmQuestions(
    new Request(`http://localhost/api/v1/assignments/${assignmentId}/confirm-questions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${teacher.accessToken}`,
        "Content-Type": "application/json",
        "Idempotency-Key": key ?? idempotencyKey(scope),
        "X-Forwarded-For": testClientIp(),
      },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: assignmentId }) },
  );
}

async function confirmTwoSelectedOneUnselected(
  teacher: { accessToken: string },
  assignmentId: string,
): Promise<void> {
  const response = await confirmForTeacher(teacher, assignmentId, {
    assignment_id: assignmentId,
    questions: [
      {
        question_number: "1",
        question_text: "Describe the force diagram.",
        max_marks: 5,
        mark_scheme_text: "Award up to 5 marks for the diagram.",
        is_selected: true,
      },
      {
        question_number: "2",
        question_text: "Calculate acceleration.",
        max_marks: 3,
        mark_scheme_text: "Award method and final answer.",
        is_selected: true,
      },
      {
        question_number: "3",
        question_text: "Unselected extension.",
        max_marks: 7,
        mark_scheme_text: "Extension rubric.",
        is_selected: false,
      },
    ],
  });

  expect(response.status).toBe(200);
}

describe("Block 21 teacher confirms questions", () => {
  it("teacher confirms extracted questions and DB reflects exact edited values", async () => {
    const teacher = await createTeacher();
    const { assignmentId, contextPath } = await seedExtractedAssignment(teacher);

    const response = await confirmForTeacher(teacher, assignmentId, {
      assignment_id: assignmentId,
      questions: [
        {
          question_number: "1A",
          question_text: "Edited diagram prompt.",
          max_marks: 6,
          mark_scheme_text: "Edited rubric for Q1.",
          is_selected: true,
        },
        {
          question_number: "2",
          question_text: "Edited calculation.",
          max_marks: 4,
          mark_scheme_text: "Edited rubric for Q2.",
          is_selected: false,
        },
      ],
    });

    expect(response.status).toBe(200);
    const json = (await response.json()) as {
      status: string;
      extraction_status: string;
      total_max_marks: number;
      confirmed_question_count: number;
    };
    expect(json.status).toBe("ready");
    expect(json.extraction_status).toBe("confirmed");
    expect(json.total_max_marks).toBe(6);
    expect(json.confirmed_question_count).toBe(1);

    const assignment = await service
      .from("assignments")
      .select("status, extraction_status, total_max_marks")
      .eq("id", assignmentId)
      .single();
    expect(assignment.data?.status).toBe("ready");
    expect(assignment.data?.extraction_status).toBe("confirmed");
    expect(assignment.data?.total_max_marks).toBe(6);

    const questions = await service
      .from("assignment_questions")
      .select(
        "question_number, display_order, question_text, max_marks, rubric_notes, is_selected, question_context",
      )
      .eq("assignment_id", assignmentId)
      .order("display_order");

    expect(questions.data).toHaveLength(2);
    const q1 = questions.data?.find((row) => row.question_number === "1A");
    expect(q1?.question_text).toBe("Edited diagram prompt.");
    expect(q1?.rubric_notes).toBe("Edited rubric for Q1.");
    expect(q1?.max_marks).toBe(6);
    expect(q1?.is_selected).toBe(true);
    const ctx = q1?.question_context as {
      context_document?: { storage_path?: string };
      context_regions?: unknown[];
    };
    expect(ctx?.context_document?.storage_path).toBe(contextPath);
    expect(Array.isArray(ctx?.context_regions)).toBe(true);

    const q2 = questions.data?.find((row) => row.question_number === "2");
    expect(q2?.is_selected).toBe(false);
    const q2Ctx = q2?.question_context as { context_document?: { storage_path?: string } };
    expect(q2Ctx?.context_document?.storage_path).toContain("/derived/q2.pdf");
  });

  it("blank question_text or mark_scheme_text blocks confirmation and writes nothing", async () => {
    const teacher = await createTeacher();
    const { assignmentId } = await seedExtractedAssignment(teacher);

    const response = await confirmForTeacher(teacher, assignmentId, {
      assignment_id: assignmentId,
      questions: [
        {
          question_number: "1",
          question_text: "",
          max_marks: 5,
          mark_scheme_text: "Rubric present.",
          is_selected: true,
        },
      ],
    });

    expect(response.status).toBe(400);
    const rows = await service
      .from("assignment_questions")
      .select("id")
      .eq("assignment_id", assignmentId);
    expect(rows.data).toHaveLength(0);

    const assignment = await service
      .from("assignments")
      .select("extraction_status, status")
      .eq("id", assignmentId)
      .single();
    expect(assignment.data?.extraction_status).toBe("extracted");
    expect(assignment.data?.status).toBe("draft");
  });

  it("max_marks must be positive", async () => {
    const teacher = await createTeacher();
    const { assignmentId } = await seedExtractedAssignment(teacher);

    const response = await confirmForTeacher(teacher, assignmentId, {
      assignment_id: assignmentId,
      questions: [
        {
          question_number: "1",
          question_text: "Prompt",
          max_marks: 0,
          mark_scheme_text: "Rubric",
          is_selected: true,
        },
      ],
    });

    expect(response.status).toBe(400);
  });

  it("unselected questions persist but are excluded from total_max_marks", async () => {
    const teacher = await createTeacher();
    const { assignmentId } = await seedExtractedAssignment(teacher);

    const response = await confirmForTeacher(teacher, assignmentId, {
      assignment_id: assignmentId,
      questions: [
        {
          question_number: "1",
          question_text: "Keep",
          max_marks: 5,
          mark_scheme_text: "R1",
          is_selected: true,
        },
        {
          question_number: "2",
          question_text: "Skip marks total",
          max_marks: 9,
          mark_scheme_text: "R2",
          is_selected: false,
        },
      ],
    });

    expect(response.status).toBe(200);
    const json = (await response.json()) as { total_max_marks: number };
    expect(json.total_max_marks).toBe(5);

    const rows = await service
      .from("assignment_questions")
      .select("question_number, is_selected, max_marks")
      .eq("assignment_id", assignmentId);
    expect(rows.data).toHaveLength(2);
    expect(rows.data?.find((row) => row.question_number === "2")?.is_selected).toBe(false);
  });

  it("rejects unauthenticated, student, no-plan teacher, and cross-teacher access", async () => {
    const student = await createStudent();
    const noPlan = await createTeacher({ withPlan: false });
    const owner = await createTeacher();
    const other = await createTeacher();
    const { assignmentId } = await seedExtractedAssignment(owner);

    const body = {
      assignment_id: assignmentId,
      questions: [
        {
          question_number: "1",
          question_text: "Prompt",
          max_marks: 5,
          mark_scheme_text: "Rubric",
          is_selected: true,
        },
      ],
    };

    const unauth = await confirmQuestions(
      new Request(`http://localhost/api/v1/assignments/${assignmentId}/confirm-questions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey(`POST:/api/v1/assignments/${assignmentId}/confirm-questions`),
        },
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ id: assignmentId }) },
    );
    expect(unauth.status).toBe(401);

    const studentRes = await confirmQuestions(
      new Request(`http://localhost/api/v1/assignments/${assignmentId}/confirm-questions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${student.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey(`POST:/api/v1/assignments/${assignmentId}/confirm-questions`),
        },
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ id: assignmentId }) },
    );
    expect(studentRes.status).toBe(403);

    const noPlanRes = await confirmForTeacher(noPlan, assignmentId, body);
    expect(noPlanRes.status).toBe(403);

    const noPlanReview = await questionReview(
      new Request(`http://localhost/api/v1/assignments/${assignmentId}/question-review`, {
        headers: { Authorization: `Bearer ${noPlan.accessToken}` },
      }),
      { params: Promise.resolve({ id: assignmentId }) },
    );
    expect(noPlanReview.status).toBe(403);

    const cross = await confirmForTeacher(other, assignmentId, body);
    expect(cross.status).toBe(404);

    const reviewCross = await questionReview(
      new Request(`http://localhost/api/v1/assignments/${assignmentId}/question-review`, {
        headers: { Authorization: `Bearer ${other.accessToken}` },
      }),
      { params: Promise.resolve({ id: assignmentId }) },
    );
    expect(reviewCross.status).toBe(404);
  });

  it("GET question-review returns draft with context metadata for owner only", async () => {
    const teacher = await createTeacher();
    const { assignmentId, contextPath } = await seedExtractedAssignment(teacher);

    const response = await questionReview(
      new Request(`http://localhost/api/v1/assignments/${assignmentId}/question-review`, {
        headers: { Authorization: `Bearer ${teacher.accessToken}` },
      }),
      { params: Promise.resolve({ id: assignmentId }) },
    );

    expect(response.status).toBe(200);
    const json = (await response.json()) as {
      questions: Array<{
        question_number: string;
        context_document_storage_path: string | null;
        context_regions: unknown[];
      }>;
    };
    expect(json.questions[0]?.question_number).toBe("1");
    expect(json.questions[0]?.context_document_storage_path).toBe(contextPath);
    expect(json.questions[0]?.context_regions).toHaveLength(2);
  });

  it("material-read-urls verifies ownership before minting signed URLs", async () => {
    const owner = await createTeacher();
    const other = await createTeacher();
    const { assignmentId } = await seedExtractedAssignment(owner);

    const ownerRes = await materialReadUrls(
      new Request(`http://localhost/api/v1/assignments/${assignmentId}/material-read-urls`, {
        headers: { Authorization: `Bearer ${owner.accessToken}` },
      }),
      { params: Promise.resolve({ id: assignmentId }) },
    );
    expect(ownerRes.status).toBe(200);
    const ownerJson = (await ownerRes.json()) as {
      question_paper: { signed_url: string; expires_in_seconds: number };
      mark_scheme: { signed_url: string };
    };
    expect(ownerJson.question_paper.expires_in_seconds).toBe(120);
    expect(ownerJson.question_paper.signed_url).toContain("token=");
    expect(ownerJson.mark_scheme.signed_url).toContain("token=");

    const noPlan = await createTeacher({ withPlan: false });
    const noPlanRes = await materialReadUrls(
      new Request(`http://localhost/api/v1/assignments/${assignmentId}/material-read-urls`, {
        headers: { Authorization: `Bearer ${noPlan.accessToken}` },
      }),
      { params: Promise.resolve({ id: assignmentId }) },
    );
    expect(noPlanRes.status).toBe(403);

    const otherRes = await materialReadUrls(
      new Request(`http://localhost/api/v1/assignments/${assignmentId}/material-read-urls`, {
        headers: { Authorization: `Bearer ${other.accessToken}` },
      }),
      { params: Promise.resolve({ id: assignmentId }) },
    );
    expect(otherRes.status).toBe(404);
  });

  it("teacher cannot directly insert assignment_questions via authenticated client", async () => {
    const teacher = await createTeacher();
    const { assignmentId } = await seedExtractedAssignment(teacher);

    const client = createClient<Database>(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${teacher.accessToken}` } },
    });

    const insert = await client.from("assignment_questions").insert({
      assignment_id: assignmentId,
      question_number: "99",
      display_order: 99,
      max_marks: 1,
      question_text: "Bypass",
      rubric_notes: "Secret rubric",
      is_selected: true,
    });

    expect(insert.error).toBeTruthy();
  });
});

describe("Block 22 publish delivery + create submission slots", () => {
  it("publishes a confirmed assignment with student-safe and grading snapshots", async () => {
    const teacher = await createTeacher();
    const { assignmentId } = await seedExtractedAssignment(teacher);
    await confirmTwoSelectedOneUnselected(teacher, assignmentId);
    const { batchId } = await createBatchForTeacher(teacher);
    const studentA = await createStudent();
    const studentB = await createStudent();
    await createActiveEnrollment(batchId, studentA.studentId);
    await createActiveEnrollment(batchId, studentB.studentId);

    const response = await deliverForTeacher(teacher, assignmentId, {
      assignment_id: assignmentId,
      batch_id: batchId,
      deadline: futureDeadline(),
    });

    expect(response.status).toBe(200);
    const json = (await response.json()) as {
      delivery_id: string;
      questions_snapshot: {
        schema_version: number;
        questions: Array<{ question_number: string; question_text: string; max_marks: number }>;
        total_max_marks: number;
      };
      submissions_created: number;
    };
    expect(json.submissions_created).toBe(2);
    expect(json.questions_snapshot.schema_version).toBe(1);
    expect(json.questions_snapshot.questions.map((question) => question.question_number)).toEqual([
      "1",
      "2",
    ]);
    expect(json.questions_snapshot.total_max_marks).toBe(8);

    const studentSafeJson = JSON.stringify(json);
    expect(studentSafeJson).not.toMatch(/rubric_notes/i);
    expect(studentSafeJson).not.toMatch(/mark_scheme/i);
    expect(studentSafeJson).not.toMatch(/context_document|question_context|storage_path/i);

    const delivery = await service
      .from("assignment_deliveries")
      .select(
        "id, status, published_at, published_by_teacher_id, estimated_credit_usage, actual_credits_consumed, questions_snapshot",
      )
      .eq("id", json.delivery_id)
      .single();
    expect(delivery.error).toBeNull();
    expect(delivery.data?.status).toBe("published");
    expect(delivery.data?.published_at).toBeTruthy();
    expect(delivery.data?.published_by_teacher_id).toBe(teacher.teacherId);
    expect(delivery.data?.estimated_credit_usage).toBeNull();
    expect(delivery.data?.actual_credits_consumed).toBe(0);
    expect(JSON.stringify(delivery.data?.questions_snapshot)).not.toMatch(/mark_scheme|rubric_notes/i);

    const gradingSnapshot = await service
      .from("delivery_grading_snapshot")
      .select("schema_version, per_question")
      .eq("assignment_delivery_id", json.delivery_id)
      .single();
    expect(gradingSnapshot.error).toBeNull();
    expect(gradingSnapshot.data?.schema_version).toBe(1);
    expect(JSON.stringify(gradingSnapshot.data?.per_question)).toContain(
      "Award up to 5 marks for the diagram.",
    );

    const submissions = await service
      .from("submissions")
      .select("id, student_id, status")
      .eq("assignment_delivery_id", json.delivery_id);
    expect(submissions.error).toBeNull();
    expect(submissions.data).toHaveLength(2);
    expect(new Set(submissions.data?.map((row) => row.status))).toEqual(new Set(["not_started"]));

    const questions = await service
      .from("assignment_questions")
      .select("id, question_number, max_marks, is_selected")
      .eq("assignment_id", assignmentId);
    expect(questions.error).toBeNull();
    const selectedQuestions = questions.data?.filter((row) => row.is_selected) ?? [];
    const selectedMaxMarks = new Map(selectedQuestions.map((row) => [row.id, row.max_marks]));

    const answers = await service
      .from("submission_answers")
      .select("submission_id, assignment_question_id, status, max_marks")
      .in("submission_id", submissions.data?.map((row) => row.id) ?? []);
    expect(answers.error).toBeNull();
    expect(answers.data).toHaveLength(4);
    expect(new Set(answers.data?.map((row) => row.status))).toEqual(new Set(["not_started"]));
    expect(
      answers.data?.every((row) => selectedMaxMarks.get(row.assignment_question_id) === row.max_marks),
    ).toBe(true);
    expect(
      answers.data?.some(
        (row) =>
          questions.data?.find((question) => question.id === row.assignment_question_id)
            ?.question_number === "3",
      ),
    ).toBe(false);

    const runs = await service
      .from("batch_processing_runs")
      .select("id")
      .eq("assignment_delivery_id", json.delivery_id);
    expect(runs.data).toHaveLength(0);
  });

  it("handles idempotent replay, key reuse, duplicate publish, zero students, and different batches", async () => {
    const teacher = await createTeacher();
    const { assignmentId } = await seedExtractedAssignment(teacher);
    await confirmTwoSelectedOneUnselected(teacher, assignmentId);
    const firstBatch = await createBatchForTeacher(teacher, { name: "First delivery batch" });
    const secondBatch = await createBatchForTeacher(teacher, { name: "Second delivery batch" });
    const scope = `POST:/api/v1/assignments/${assignmentId}/deliver`;
    const key = idempotencyKey(scope);
    const firstBody = {
      assignment_id: assignmentId,
      batch_id: firstBatch.batchId,
      deadline: futureDeadline(),
    };

    const first = await deliverForTeacher(teacher, assignmentId, firstBody, key);
    expect(first.status).toBe(200);
    const firstJson = (await first.json()) as { delivery_id: string; submissions_created: number };
    expect(firstJson.submissions_created).toBe(0);

    const replay = await deliverForTeacher(teacher, assignmentId, firstBody, key);
    expect(replay.status).toBe(200);
    const replayJson = (await replay.json()) as { delivery_id: string };
    expect(replayJson.delivery_id).toBe(firstJson.delivery_id);

    const reusedDifferentBody = await deliverForTeacher(
      teacher,
      assignmentId,
      { ...firstBody, batch_id: secondBatch.batchId },
      key,
    );
    expect(reusedDifferentBody.status).toBe(422);
    const reusedJson = (await reusedDifferentBody.json()) as { error: { code: string } };
    expect(reusedJson.error.code).toBe("IDEMPOTENCY_KEY_REUSED");

    const duplicate = await deliverForTeacher(teacher, assignmentId, firstBody);
    expect(duplicate.status).toBe(409);
    const duplicateJson = (await duplicate.json()) as { error: { code: string } };
    expect(duplicateJson.error.code).toBe("DELIVERY_ALREADY_EXISTS");

    const second = await deliverForTeacher(teacher, assignmentId, {
      assignment_id: assignmentId,
      batch_id: secondBatch.batchId,
      deadline: futureDeadline(),
    });
    expect(second.status).toBe(200);
    const secondJson = (await second.json()) as { delivery_id: string };
    expect(secondJson.delivery_id).not.toBe(firstJson.delivery_id);

    const deliveries = await service
      .from("assignment_deliveries")
      .select("id")
      .eq("assignment_id", assignmentId);
    expect(deliveries.data).toHaveLength(2);
  });

  it("rejects invalid callers, invalid state, inactive batches, bad deadlines, and mismatched bodies", async () => {
    const owner = await createTeacher();
    const other = await createTeacher();
    const noPlan = await createTeacher({ withPlan: false });
    const student = await createStudent();
    const { assignmentId } = await seedExtractedAssignment(owner);
    await confirmTwoSelectedOneUnselected(owner, assignmentId);
    const { assignmentId: draftAssignmentId } = await createAssignmentForTeacher(owner, {
      title: "Draft only",
      subject: "Physics",
    });
    const ownerBatch = await createBatchForTeacher(owner);
    const otherBatch = await createBatchForTeacher(other);
    const inactiveBatch = await createBatchForTeacher(owner, { status: "archived" });
    const validBody = {
      assignment_id: assignmentId,
      batch_id: ownerBatch.batchId,
      deadline: futureDeadline(),
    };

    const unauth = await deliverAssignment(
      new Request(`http://localhost/api/v1/assignments/${assignmentId}/deliver`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey(`POST:/api/v1/assignments/${assignmentId}/deliver`),
        },
        body: JSON.stringify(validBody),
      }),
      { params: Promise.resolve({ id: assignmentId }) },
    );
    expect(unauth.status).toBe(401);

    const studentRes = await deliverForTeacher(
      { accessToken: student.accessToken },
      assignmentId,
      validBody,
    );
    expect(studentRes.status).toBe(403);

    const noPlanRes = await deliverForTeacher(noPlan, assignmentId, validBody);
    expect(noPlanRes.status).toBe(403);

    const crossAssignment = await deliverForTeacher(other, assignmentId, {
      ...validBody,
      batch_id: otherBatch.batchId,
    });
    expect(crossAssignment.status).toBe(404);
    const crossAssignmentJson = (await crossAssignment.json()) as { error: { code: string } };
    expect(crossAssignmentJson.error.code).toBe("ASSIGNMENT_NOT_FOUND");

    const crossBatch = await deliverForTeacher(owner, assignmentId, {
      ...validBody,
      batch_id: otherBatch.batchId,
    });
    expect(crossBatch.status).toBe(404);
    const crossBatchJson = (await crossBatch.json()) as { error: { code: string } };
    expect(crossBatchJson.error.code).toBe("BATCH_NOT_FOUND");

    const inactiveBatchRes = await deliverForTeacher(owner, assignmentId, {
      ...validBody,
      batch_id: inactiveBatch.batchId,
    });
    expect(inactiveBatchRes.status).toBe(404);

    const notConfirmed = await deliverForTeacher(owner, draftAssignmentId, {
      assignment_id: draftAssignmentId,
      batch_id: ownerBatch.batchId,
      deadline: futureDeadline(),
    });
    expect(notConfirmed.status).toBe(422);
    const notConfirmedJson = (await notConfirmed.json()) as { error: { code: string } };
    expect(notConfirmedJson.error.code).toBe("ASSIGNMENT_NOT_CONFIRMED");

    const past = await deliverForTeacher(owner, assignmentId, {
      ...validBody,
      deadline: pastDeadline(),
    });
    expect(past.status).toBe(422);
    const pastJson = (await past.json()) as { error: { code: string; message: string } };
    expect(pastJson.error.code).toBe("DEADLINE_IN_PAST");
    expect(JSON.stringify(pastJson)).not.toMatch(/constraint|rubric|mark scheme|storage/i);

    const mismatch = await deliverForTeacher(owner, assignmentId, {
      assignment_id: draftAssignmentId,
      batch_id: ownerBatch.batchId,
      deadline: futureDeadline(),
    });
    expect(mismatch.status).toBe(400);

    const deliveries = await service
      .from("assignment_deliveries")
      .select("id")
      .eq("assignment_id", assignmentId);
    expect(deliveries.data).toHaveLength(0);
  });

  it("serializes concurrent duplicate publishes with different idempotency keys", async () => {
    const teacher = await createTeacher();
    const { assignmentId } = await seedExtractedAssignment(teacher);
    await confirmTwoSelectedOneUnselected(teacher, assignmentId);
    const { batchId } = await createBatchForTeacher(teacher);
    const body = {
      assignment_id: assignmentId,
      batch_id: batchId,
      deadline: futureDeadline(),
    };

    const [left, right] = await Promise.all([
      deliverForTeacher(teacher, assignmentId, body),
      deliverForTeacher(teacher, assignmentId, body),
    ]);

    expect([left.status, right.status].sort()).toEqual([200, 409]);
    const deliveries = await service
      .from("assignment_deliveries")
      .select("id")
      .eq("assignment_id", assignmentId)
      .eq("batch_id", batchId);
    expect(deliveries.data).toHaveLength(1);
  });

  it("handles same-key concurrent publish without duplicate fan-out", async () => {
    const teacher = await createTeacher();
    const { assignmentId } = await seedExtractedAssignment(teacher);
    await confirmTwoSelectedOneUnselected(teacher, assignmentId);
    const { batchId } = await createBatchForTeacher(teacher);
    const scope = `POST:/api/v1/assignments/${assignmentId}/deliver`;
    const key = idempotencyKey(scope);
    const body = {
      assignment_id: assignmentId,
      batch_id: batchId,
      deadline: futureDeadline(),
    };

    const [left, right] = await Promise.all([
      deliverForTeacher(teacher, assignmentId, body, key),
      deliverForTeacher(teacher, assignmentId, body, key),
    ]);

    const responses = [left, right];
    expect(responses.some((response) => response.status === 200)).toBe(true);
    expect(responses.every((response) => response.status === 200 || response.status === 409)).toBe(
      true,
    );

    for (const response of responses) {
      const json = (await response.json()) as {
        delivery_id?: string;
        error?: { code: string };
      };
      if (response.status === 409) {
        expect(json.error?.code).toBe("IDEMPOTENCY_IN_PROGRESS");
      }
    }

    const deliveries = await service
      .from("assignment_deliveries")
      .select("id")
      .eq("assignment_id", assignmentId)
      .eq("batch_id", batchId);
    expect(deliveries.data).toHaveLength(1);
  });

  it("rejects confirmed assignments whose selected question lost required publish fields", async () => {
    const teacher = await createTeacher();
    const { assignmentId } = await seedExtractedAssignment(teacher);
    await confirmTwoSelectedOneUnselected(teacher, assignmentId);
    const { batchId } = await createBatchForTeacher(teacher);

    const corrupt = await service
      .from("assignment_questions")
      .update({ rubric_notes: null })
      .eq("assignment_id", assignmentId)
      .eq("question_number", "1");
    expect(corrupt.error).toBeNull();

    const response = await deliverForTeacher(teacher, assignmentId, {
      assignment_id: assignmentId,
      batch_id: batchId,
      deadline: futureDeadline(),
    });
    expect(response.status).toBe(422);
    const json = (await response.json()) as { error: { code: string } };
    expect(json.error.code).toBe("ASSIGNMENT_NOT_CONFIRMED");

    const deliveries = await service
      .from("assignment_deliveries")
      .select("id")
      .eq("assignment_id", assignmentId);
    expect(deliveries.data).toHaveLength(0);
  });

  it("preserves raw table hard-deny and blocks post-delivery question replacement", async () => {
    const teacher = await createTeacher();
    const student = await createStudent();
    const { assignmentId } = await seedExtractedAssignment(teacher);
    await confirmTwoSelectedOneUnselected(teacher, assignmentId);
    const { batchId } = await createBatchForTeacher(teacher);
    await createActiveEnrollment(batchId, student.studentId);

    const response = await deliverForTeacher(teacher, assignmentId, {
      assignment_id: assignmentId,
      batch_id: batchId,
      deadline: futureDeadline(),
    });
    expect(response.status).toBe(200);
    const json = (await response.json()) as { delivery_id: string };

    const teacherClient = createClient<Database>(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${teacher.accessToken}` } },
    });
    const studentClient = createClient<Database>(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${student.accessToken}` } },
    });

    const teacherSnapshotRead = await teacherClient
      .from("delivery_grading_snapshot")
      .select("assignment_delivery_id")
      .eq("assignment_delivery_id", json.delivery_id);
    expect(teacherSnapshotRead.error || teacherSnapshotRead.data?.length === 0).toBeTruthy();

    const studentSnapshotRead = await studentClient
      .from("delivery_grading_snapshot")
      .select("assignment_delivery_id")
      .eq("assignment_delivery_id", json.delivery_id);
    expect(studentSnapshotRead.error || studentSnapshotRead.data?.length === 0).toBeTruthy();

    const directDeliveryInsert = await teacherClient.from("assignment_deliveries").insert({
      assignment_id: assignmentId,
      batch_id: batchId,
      teacher_id: teacher.teacherId,
      published_by_teacher_id: teacher.teacherId,
      deadline: futureDeadline(),
      published_at: new Date().toISOString(),
      status: "published",
      questions_snapshot: { schema_version: 1, questions: [], total_max_marks: 0 },
    });
    expect(directDeliveryInsert.error).toBeTruthy();

    const anonRpc = await (anonClient() as SupabaseClient).rpc("teacher_deliver_assignment", {
      p_assignment_id: assignmentId,
      p_batch_id: batchId,
      p_deadline: futureDeadline(),
    });
    expect(anonRpc.error).toBeTruthy();
    expect(anonRpc.error?.message).not.toMatch(/rubric|mark scheme|storage/i);

    const studentRpc = await (studentClient as SupabaseClient).rpc("teacher_deliver_assignment", {
      p_assignment_id: assignmentId,
      p_batch_id: batchId,
      p_deadline: futureDeadline(),
    });
    expect(studentRpc.error).toBeTruthy();
    expect(studentRpc.error?.message).not.toMatch(/rubric|mark scheme|storage/i);

    const question = await service
      .from("assignment_questions")
      .select("id")
      .eq("assignment_id", assignmentId)
      .eq("is_selected", true)
      .limit(1)
      .single();
    expect(question.error).toBeNull();

    const deleteQuestion = await service
      .from("assignment_questions")
      .delete()
      .eq("id", question.data?.id ?? "");
    expect(deleteQuestion.error).toBeTruthy();

    const insertQuestion = await service.from("assignment_questions").insert({
      assignment_id: assignmentId,
      question_number: "99",
      display_order: 99,
      max_marks: 1,
      question_text: "Should fail",
      rubric_notes: "Should fail",
      is_selected: true,
    });
    expect(insertQuestion.error).toBeTruthy();
  });
});
