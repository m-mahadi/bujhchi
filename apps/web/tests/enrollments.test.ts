import { createHash, randomInt, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import type { EnrollmentActivatedEvent } from "@bujhchi/types";
import type { Database } from "@bujhchi/db";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { POST as createBatch } from "../src/app/api/v1/batches/route";
import { POST as acceptEnrollment } from "../src/app/api/v1/enrollments/[id]/accept/route";
import { POST as joinEnrollment } from "../src/app/api/v1/enrollments/join/route";
import { POST as rejectEnrollment } from "../src/app/api/v1/enrollments/[id]/reject/route";

type Client = SupabaseClient<Database>;

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const password = "test-password-123";
const createdEmails = new Set<string>();
const idempotencyRecords: Array<{ scope: string; key: string }> = [];
const auditStudentIds: string[] = [];

let service: Client;
let anonKey: string;
let supabaseUrl: string;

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

async function createTeacher(options?: {
  withPlan?: boolean;
  fullName?: string;
}): Promise<{ email: string; teacherId: string; accessToken: string; fullName: string }> {
  const suffix = randomUUID().slice(0, 8);
  const email = `block17-teacher-${suffix}@example.com`;
  const fullName = options?.fullName ?? "Block 17 Teacher";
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
    p_full_name: fullName,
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

  const signIn = await createClient<Database>(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  }).auth.signInWithPassword({ email, password });

  if (signIn.error || !signIn.data.session?.access_token) {
    throw new Error(signIn.error?.message ?? "failed to sign in teacher");
  }

  return { email, teacherId, accessToken: signIn.data.session.access_token, fullName };
}

async function createStudent(options?: {
  fullName?: string;
}): Promise<{ studentId: string; accessToken: string; fullName: string }> {
  const suffix = randomUUID().slice(0, 8);
  const email = `block17-student-${suffix}@example.com`;
  const fullName = options?.fullName ?? "Block 17 Student";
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
    p_full_name: fullName,
    p_email: email,
  });
  if (rpc.error || !rpc.data?.[0]) {
    throw new Error(rpc.error?.message ?? "failed to create student profile");
  }

  const signIn = await createClient<Database>(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  }).auth.signInWithPassword({ email, password });

  if (signIn.error || !signIn.data.session?.access_token) {
    throw new Error(signIn.error?.message ?? "failed to sign in student");
  }

  return {
    studentId: rpc.data[0].profile_id,
    accessToken: signIn.data.session.access_token,
    fullName,
  };
}

function idempotencyKey(scope: string): string {
  const key = `block17-${randomUUID()}`;
  idempotencyRecords.push({ scope, key });
  return key;
}

async function createTeacherBatch(teacher: { accessToken: string; fullName: string }): Promise<{
  batchId: string;
  joinCode: string;
  batchName: string;
}> {
  const scope = "POST:/api/v1/batches";
  const body = { name: "Year 12 Chemistry", subject: "Chemistry" };
  const response = await createBatch(
    new Request("http://localhost/api/v1/batches", {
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
  const json = (await response.json()) as { batch_id: string; join_code: string; name: string };
  return { batchId: json.batch_id, joinCode: json.join_code, batchName: json.name };
}

async function joinRequest(
  studentToken: string,
  joinCode: string,
  ip = `203.0.113.${randomInt(1, 254)}`,
): Promise<Response> {
  return joinEnrollment(
    new Request("http://localhost/api/v1/enrollments/join", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${studentToken}`,
        "Content-Type": "application/json",
        "x-forwarded-for": ip,
      },
      body: JSON.stringify({ join_code: joinCode }),
    }),
  );
}

async function popEnrollmentEvent(): Promise<EnrollmentActivatedEvent | null> {
  const result = await service.rpc("pop_queue_once", { p_queue_name: "enrollment_events" });
  if (result.error) {
    throw result.error;
  }
  const row = result.data?.[0] as { message?: EnrollmentActivatedEvent } | undefined;
  return row?.message ?? null;
}

async function drainEnrollmentEvents(): Promise<void> {
  while (await popEnrollmentEvent()) {
    // drain
  }
}

async function cleanupEmail(email: string): Promise<void> {
  const users = await service.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const match = users.data.users.find((user) => user.email?.toLowerCase() === email.toLowerCase());
  if (!match) return;

  const teacher = await service.from("teachers").select("id").eq("auth_user_id", match.id).maybeSingle();
  if (teacher.data?.id) {
    await service.from("enrollments").delete().in(
      "batch_id",
      (
        await service.from("batches").select("id").eq("teacher_id", teacher.data.id)
      ).data?.map((row) => row.id) ?? [],
    );
    await service.from("batches").delete().eq("teacher_id", teacher.data.id);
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
  await drainEnrollmentEvents();

  if (auditStudentIds.length > 0) {
    auditStudentIds.length = 0;
  }

  for (const record of idempotencyRecords) {
    await service
      .from("idempotency_keys")
      .delete()
      .eq("scope", record.scope)
      .eq("idempotency_key", record.key);
  }
  idempotencyRecords.length = 0;

  for (const email of createdEmails) {
    await cleanupEmail(email);
  }
  createdEmails.clear();
});

describe("Block 17 enrollments join + accept/reject", () => {
  it("student joins with a valid code and teacher accepts with one queue event", async () => {
    const teacher = await createTeacher({ fullName: "Ada Teacher" });
    const student = await createStudent({ fullName: "Sam Student" });
    const batch = await createTeacherBatch(teacher);

    const join = await joinRequest(student.accessToken, batch.joinCode);
    expect(join.status).toBe(200);
    const joinJson = (await join.json()) as {
      enrollment_id: string;
      batch_name: string;
      teacher_name: string;
      status: string;
    };
    expect(joinJson.status).toBe("requested");
    expect(joinJson.batch_name).toBe(batch.batchName);
    expect(joinJson.teacher_name).toBe("Ada Teacher");

    const teacherAuth = await service
      .from("teachers")
      .select("auth_user_id")
      .eq("id", teacher.teacherId)
      .single();
    expect(teacherAuth.error).toBeNull();
    const teacherAuthUserId = teacherAuth.data?.auth_user_id;
    expect(teacherAuthUserId).toEqual(expect.any(String));
    // Deduped per enrollment so a second student's request still notifies.
    const joinNotification = await service
      .from("notifications")
      .select("type, title, body, entity_type, entity_id")
      .eq("user_id", teacherAuthUserId as string)
      .eq("type", "enrollment_join_requested")
      .eq("entity_id", joinJson.enrollment_id)
      .single();
    expect(joinNotification.error).toBeNull();
    expect(joinNotification.data).toMatchObject({
      type: "enrollment_join_requested",
      title: "New join request",
      body: `A student asked to join ${batch.batchName}.`,
      entity_type: "enrollment",
      entity_id: joinJson.enrollment_id,
    });

    const accept = await acceptEnrollment(
      new Request(`http://localhost/api/v1/enrollments/${joinJson.enrollment_id}/accept`, {
        method: "POST",
        headers: { Authorization: `Bearer ${teacher.accessToken}` },
      }),
      { params: Promise.resolve({ id: joinJson.enrollment_id }) },
    );
    expect(accept.status).toBe(200);
    const acceptJson = (await accept.json()) as {
      enrollment_id: string;
      status: string;
      student_name: string;
    };
    expect(acceptJson.status).toBe("active");
    expect(acceptJson.student_name).toBe("Sam Student");

    const studentAuth = await service
      .from("students")
      .select("auth_user_id")
      .eq("id", student.studentId)
      .single();
    expect(studentAuth.error).toBeNull();
    const studentAuthUserId = studentAuth.data?.auth_user_id;
    expect(studentAuthUserId).toEqual(expect.any(String));
    const acceptNotification = await service
      .from("notifications")
      .select("type, title, body, entity_type, entity_id")
      .eq("user_id", studentAuthUserId as string)
      .eq("type", "enrollment_accepted")
      .eq("entity_id", batch.batchId)
      .single();
    expect(acceptNotification.error).toBeNull();
    expect(acceptNotification.data).toMatchObject({
      type: "enrollment_accepted",
      title: "You're in",
      body: `Your request to join ${batch.batchName} was accepted.`,
      entity_type: "batch",
      entity_id: batch.batchId,
    });

    const event = await popEnrollmentEvent();
    expect(event).toEqual({
      enrollment_id: joinJson.enrollment_id,
      student_id: student.studentId,
      batch_id: batch.batchId,
      activated_at: expect.any(String),
    });

    const replay = await acceptEnrollment(
      new Request(`http://localhost/api/v1/enrollments/${joinJson.enrollment_id}/accept`, {
        method: "POST",
        headers: { Authorization: `Bearer ${teacher.accessToken}` },
      }),
      { params: Promise.resolve({ id: joinJson.enrollment_id }) },
    );
    expect(replay.status).toBe(200);
    expect(await popEnrollmentEvent()).toBeNull();
  });

  it("replays join idempotently for an existing requested enrollment", async () => {
    const teacher = await createTeacher();
    const student = await createStudent();
    const batch = await createTeacherBatch(teacher);

    const first = await joinRequest(student.accessToken, batch.joinCode);
    const second = await joinRequest(student.accessToken, batch.joinCode);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    const firstJson = await first.json();
    const secondJson = await second.json();
    expect(secondJson).toEqual(firstJson);

    const rows = await service
      .from("enrollments")
      .select("id")
      .eq("student_id", student.studentId)
      .eq("batch_id", batch.batchId);
    expect(rows.data).toHaveLength(1);
  });

  it("handles concurrent first-time join as an idempotent replay", async () => {
    const teacher = await createTeacher();
    const student = await createStudent();
    const batch = await createTeacherBatch(teacher);
    const ip = `203.0.113.${randomInt(1, 254)}`;

    const [first, second] = await Promise.all([
      joinRequest(student.accessToken, batch.joinCode, ip),
      joinRequest(student.accessToken, batch.joinCode, ip),
    ]);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    const firstJson = await first.json();
    const secondJson = await second.json();
    expect(secondJson).toEqual(firstJson);

    const rows = await service
      .from("enrollments")
      .select("id")
      .eq("student_id", student.studentId)
      .eq("batch_id", batch.batchId);
    expect(rows.data).toHaveLength(1);
  });

  it("reapplies a rejected enrollment back to requested", async () => {
    const teacher = await createTeacher();
    const student = await createStudent();
    const batch = await createTeacherBatch(teacher);

    const join = await joinRequest(student.accessToken, batch.joinCode);
    const joinJson = (await join.json()) as { enrollment_id: string };

    const reject = await rejectEnrollment(
      new Request(`http://localhost/api/v1/enrollments/${joinJson.enrollment_id}/reject`, {
        method: "POST",
        headers: { Authorization: `Bearer ${teacher.accessToken}` },
      }),
      { params: Promise.resolve({ id: joinJson.enrollment_id }) },
    );
    expect(reject.status).toBe(200);

    const rejoin = await joinRequest(student.accessToken, batch.joinCode);
    expect(rejoin.status).toBe(200);
    const rejoinJson = (await rejoin.json()) as { enrollment_id: string; status: string };
    expect(rejoinJson.enrollment_id).toBe(joinJson.enrollment_id);
    expect(rejoinJson.status).toBe("requested");

    const row = await service
      .from("enrollments")
      .select("status, rejected_at")
      .eq("id", joinJson.enrollment_id)
      .single();
    expect(row.data?.status).toBe("requested");
    expect(row.data?.rejected_at).toBeNull();
  });

  it("blocks join for active and removed enrollments", async () => {
    const teacher = await createTeacher();
    const student = await createStudent();
    const batch = await createTeacherBatch(teacher);

    const join = await joinRequest(student.accessToken, batch.joinCode);
    const joinJson = (await join.json()) as { enrollment_id: string };

    const accept = await acceptEnrollment(
      new Request(`http://localhost/api/v1/enrollments/${joinJson.enrollment_id}/accept`, {
        method: "POST",
        headers: { Authorization: `Bearer ${teacher.accessToken}` },
      }),
      { params: Promise.resolve({ id: joinJson.enrollment_id }) },
    );
    expect(accept.status).toBe(200);
    await popEnrollmentEvent();

    const activeReplay = await joinRequest(student.accessToken, batch.joinCode);
    expect(activeReplay.status).toBe(409);

    await service
      .from("enrollments")
      .update({
        status: "removed",
        removed_at: new Date().toISOString(),
        removed_by_teacher_id: teacher.teacherId,
      })
      .eq("id", joinJson.enrollment_id);

    const removedReplay = await joinRequest(student.accessToken, batch.joinCode);
    expect(removedReplay.status).toBe(409);
  });

  it("audits well-formed invalid codes without storing the raw code", async () => {
    const student = await createStudent();
    const invalidCode = "BCDFGHJKMN";

    const response = await joinRequest(student.accessToken, invalidCode);
    expect(response.status).toBe(404);

    const audit = await service
      .from("admin_audit_logs")
      .select("id, action_type, metadata")
      .eq("action_type", "enrollment_join_invalid_code")
      .contains("metadata", { student_id: student.studentId })
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    expect(audit.data?.action_type).toBe("enrollment_join_invalid_code");
    const metadata = audit.data?.metadata as {
      student_id?: string;
      attempted_code_sha256?: string;
      join_code?: string;
    };
    expect(metadata.student_id).toBe(student.studentId);
    expect(metadata.attempted_code_sha256).toBe(
      createHash("sha256").update(invalidCode).digest("hex"),
    );
    expect(metadata.join_code).toBeUndefined();
    auditStudentIds.push(student.studentId);
  });

  it("rejects malformed join codes without audit rows", async () => {
    const student = await createStudent();
    const before = await service
      .from("admin_audit_logs")
      .select("id", { count: "exact", head: true })
      .eq("action_type", "enrollment_join_invalid_code");

    const response = await joinRequest(student.accessToken, "bad-code");
    expect(response.status).toBe(400);

    const after = await service
      .from("admin_audit_logs")
      .select("id", { count: "exact", head: true })
      .eq("action_type", "enrollment_join_invalid_code");

    expect(after.count).toBe(before.count);
  });

  it("rejects unauthenticated and teacher callers on join", async () => {
    const teacher = await createTeacher();
    const batch = await createTeacherBatch(teacher);

    const unauth = await joinEnrollment(
      new Request("http://localhost/api/v1/enrollments/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ join_code: batch.joinCode }),
      }),
    );
    expect(unauth.status).toBe(401);

    const teacherAttempt = await joinEnrollment(
      new Request("http://localhost/api/v1/enrollments/join", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${teacher.accessToken}`,
          "Content-Type": "application/json",
          "x-forwarded-for": `203.0.113.${randomInt(1, 254)}`,
        },
        body: JSON.stringify({ join_code: batch.joinCode }),
      }),
    );
    expect(teacherAttempt.status).toBe(403);
  });

  it("rate limits join attempts per IP", async () => {
    const student = await createStudent();
    const ip = `198.51.100.${randomUUID().slice(0, 2)}`;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await joinRequest(student.accessToken, "BCDFGHJKMN", ip);
      expect(response.status).toBe(404);
    }

    const blocked = await joinRequest(student.accessToken, "BCDFGHJKMN", ip);
    expect(blocked.status).toBe(429);
  });

  it("teacher reject leaves no queue event and blocks accept on rejected row", async () => {
    const teacher = await createTeacher();
    const student = await createStudent();
    const batch = await createTeacherBatch(teacher);

    const join = await joinRequest(student.accessToken, batch.joinCode);
    const joinJson = (await join.json()) as { enrollment_id: string };

    const reject = await rejectEnrollment(
      new Request(`http://localhost/api/v1/enrollments/${joinJson.enrollment_id}/reject`, {
        method: "POST",
        headers: { Authorization: `Bearer ${teacher.accessToken}` },
      }),
      { params: Promise.resolve({ id: joinJson.enrollment_id }) },
    );
    expect(reject.status).toBe(200);
    expect(await popEnrollmentEvent()).toBeNull();

    const acceptRejected = await acceptEnrollment(
      new Request(`http://localhost/api/v1/enrollments/${joinJson.enrollment_id}/accept`, {
        method: "POST",
        headers: { Authorization: `Bearer ${teacher.accessToken}` },
      }),
      { params: Promise.resolve({ id: joinJson.enrollment_id }) },
    );
    expect(acceptRejected.status).toBe(409);
  });

  it("blocks student accept/reject and cross-teacher ownership", async () => {
    const owner = await createTeacher();
    const other = await createTeacher();
    const student = await createStudent();
    const batch = await createTeacherBatch(owner);

    const join = await joinRequest(student.accessToken, batch.joinCode);
    const joinJson = (await join.json()) as { enrollment_id: string };

    const studentAccept = await acceptEnrollment(
      new Request(`http://localhost/api/v1/enrollments/${joinJson.enrollment_id}/accept`, {
        method: "POST",
        headers: { Authorization: `Bearer ${student.accessToken}` },
      }),
      { params: Promise.resolve({ id: joinJson.enrollment_id }) },
    );
    expect(studentAccept.status).toBe(403);

    const otherTeacher = await acceptEnrollment(
      new Request(`http://localhost/api/v1/enrollments/${joinJson.enrollment_id}/accept`, {
        method: "POST",
        headers: { Authorization: `Bearer ${other.accessToken}` },
      }),
      { params: Promise.resolve({ id: joinJson.enrollment_id }) },
    );
    expect(otherTeacher.status).toBe(404);
  });
});
