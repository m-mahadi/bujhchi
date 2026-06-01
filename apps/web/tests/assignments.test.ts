import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import type { Database } from "@bujhchi/db";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { POST as createAssignment } from "../src/app/api/v1/assignments/route";
import { POST as uploadMaterial } from "../src/app/api/v1/assignments/[id]/upload-material/route";

type Client = SupabaseClient<Database>;

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const password = "test-password-123";
const createdEmails = new Set<string>();
const idempotencyRecords: Array<{ scope: string; key: string }> = [];
const createdAssignmentIds = new Set<string>();

let service: Client;
let anonKey: string;
let supabaseUrl: string;

const tinyPdf = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n");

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
    await service.from("assignments").delete().eq("id", assignmentId);
  }
  createdAssignmentIds.clear();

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
