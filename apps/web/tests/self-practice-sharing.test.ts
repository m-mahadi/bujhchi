import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { POST as shareSession } from "../src/app/api/v1/self-practice/sessions/[id]/share/route";
import { DELETE as revokeShare } from "../src/app/api/v1/self-practice/sessions/[id]/shares/[teacherId]/route";
import { GET as sharedResults } from "../src/app/api/v1/self-practice/sessions/[id]/shared-results/route";

type Actor = { userId: string; authUserId: string; email: string; token: string };

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

let service: SupabaseClient;
let anon: SupabaseClient;
let ipCounter = 160;

const createdAuthUserIds = new Set<string>();
const createdStudentIds = new Set<string>();
const createdTeacherIds = new Set<string>();

beforeAll(() => {
  ensureSupabaseEnv();
  service = serviceClient();
  anon = anonClient();
});

afterEach(async () => {
  for (const studentId of createdStudentIds) {
    await service.from("self_practice_sessions").delete().eq("student_id", studentId);
    await service.from("enrollments").delete().eq("student_id", studentId);
    await service.from("students").delete().eq("id", studentId);
  }
  for (const teacherId of createdTeacherIds) {
    await service.from("batches").delete().eq("teacher_id", teacherId);
    await service.from("teachers").delete().eq("id", teacherId);
  }
  for (const authUserId of createdAuthUserIds) {
    await service.auth.admin.deleteUser(authUserId);
  }
  createdStudentIds.clear();
  createdTeacherIds.clear();
  createdAuthUserIds.clear();
});

describe("self-practice result sharing", () => {
  it("shares to a connected teacher, who then reads results; revoke hides them", async () => {
    const student = await createActor("student");
    const teacher = await createActor("teacher");
    const batchId = await seedBatch(teacher.userId);
    await enroll(student.userId, batchId, "active");
    const sessionId = await seedGradedSession(student.userId);

    // Teacher cannot see anything before a share.
    const before = await sharedResults(getRequest(`/api/v1/self-practice/sessions/${sessionId}/shared-results`, teacher.token), {
      params: Promise.resolve({ id: sessionId }),
    });
    expect(before.status).toBe(200);
    expect((await before.json()).results).toHaveLength(0);

    // Student shares.
    const share = await shareSession(
      jsonRequest(`/api/v1/self-practice/sessions/${sessionId}/share`, {
        token: student.token,
        body: { teacher_id: teacher.userId },
      }),
      { params: Promise.resolve({ id: sessionId }) },
    );
    expect(share.status).toBe(201);
    expect(await share.json()).toMatchObject({ is_active: true });

    const notification = await service
      .from("notifications")
      .select("type, title, body, entity_type, entity_id")
      .eq("user_id", teacher.authUserId)
      .eq("type", "practice_shared")
      .eq("entity_id", sessionId)
      .single();
    expect(notification.error).toBeNull();
    expect(notification.data).toMatchObject({
      type: "practice_shared",
      title: "Practice results shared",
      body: "A student shared a practice session with you.",
      entity_type: "self_practice_session",
      entity_id: sessionId,
    });

    // Teacher now sees the released grade.
    const seen = await sharedResults(getRequest(`/api/v1/self-practice/sessions/${sessionId}/shared-results`, teacher.token), {
      params: Promise.resolve({ id: sessionId }),
    });
    const seenBody = await seen.json();
    expect(seenBody.results).toHaveLength(1);
    expect(seenBody.results[0]).toMatchObject({ question_number: "1", status: "graded", awarded_marks: 3 });
    expect(seenBody.results[0].student_feedback).toEqual(expect.any(String));

    // Student revokes.
    const revoke = await revokeShare(deleteRequest(`/api/v1/self-practice/sessions/${sessionId}/shares/${teacher.userId}`, student.token), {
      params: Promise.resolve({ id: sessionId, teacherId: teacher.userId }),
    });
    expect(revoke.status).toBe(200);
    expect(await revoke.json()).toMatchObject({ is_active: false });

    // Teacher sees nothing again.
    const after = await sharedResults(getRequest(`/api/v1/self-practice/sessions/${sessionId}/shared-results`, teacher.token), {
      params: Promise.resolve({ id: sessionId }),
    });
    expect((await after.json()).results).toHaveLength(0);
  });

  it("forbids sharing with a teacher the student is not enrolled with", async () => {
    const student = await createActor("student");
    const teacher = await createActor("teacher");
    await seedBatch(teacher.userId); // exists, but no enrollment
    const sessionId = await seedGradedSession(student.userId);

    const share = await shareSession(
      jsonRequest(`/api/v1/self-practice/sessions/${sessionId}/share`, {
        token: student.token,
        body: { teacher_id: teacher.userId },
      }),
      { params: Promise.resolve({ id: sessionId }) },
    );
    expect(share.status).toBe(403);
    expect((await share.json()).error.code).toBe("SELF_PRACTICE_TEACHER_NOT_CONNECTED");
  });

  it("returns 404 revoking a share that does not exist", async () => {
    const student = await createActor("student");
    const teacher = await createActor("teacher");
    const sessionId = await seedGradedSession(student.userId);

    const revoke = await revokeShare(deleteRequest(`/api/v1/self-practice/sessions/${sessionId}/shares/${teacher.userId}`, student.token), {
      params: Promise.resolve({ id: sessionId, teacherId: teacher.userId }),
    });
    expect(revoke.status).toBe(404);
    expect((await revoke.json()).error.code).toBe("SELF_PRACTICE_SHARE_NOT_FOUND");
  });

  it("re-sharing after revoke reactivates the same share row", async () => {
    const student = await createActor("student");
    const teacher = await createActor("teacher");
    const batchId = await seedBatch(teacher.userId);
    await enroll(student.userId, batchId, "active");
    const sessionId = await seedGradedSession(student.userId);

    const first = await shareSession(
      jsonRequest(`/api/v1/self-practice/sessions/${sessionId}/share`, { token: student.token, body: { teacher_id: teacher.userId } }),
      { params: Promise.resolve({ id: sessionId }) },
    );
    const firstId = (await first.json()).result_share_id;

    await revokeShare(deleteRequest(`/api/v1/self-practice/sessions/${sessionId}/shares/${teacher.userId}`, student.token), {
      params: Promise.resolve({ id: sessionId, teacherId: teacher.userId }),
    });

    const second = await shareSession(
      jsonRequest(`/api/v1/self-practice/sessions/${sessionId}/share`, { token: student.token, body: { teacher_id: teacher.userId } }),
      { params: Promise.resolve({ id: sessionId }) },
    );
    expect(second.status).toBe(201);
    expect((await second.json()).result_share_id).toBe(firstId);
  });
});

// --------------------------------------------------------------------------
// Helpers
// --------------------------------------------------------------------------

async function seedBatch(teacherId: string): Promise<string> {
  const alphabet = "BCDFGHJKMNPQRSTVWXYZ23456789";
  const joinCode = Array.from({ length: 10 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
  const insert = await service
    .from("batches")
    .insert({ teacher_id: teacherId, name: "AS Physics", subject: "Physics", join_code: joinCode, status: "active" })
    .select("id")
    .single();
  if (insert.error || !insert.data) throw new Error(insert.error?.message ?? "failed to seed batch");
  return insert.data.id;
}

async function enroll(studentId: string, batchId: string, status: "active" | "left"): Promise<void> {
  const now = new Date().toISOString();
  const insert = await service.from("enrollments").insert({
    student_id: studentId,
    batch_id: batchId,
    status,
    requested_at: now,
    responded_at: now,
    joined_at: now,
    last_activated_at: now,
    ...(status === "left" ? { left_at: now } : {}),
  });
  if (insert.error) throw new Error(insert.error.message);
}

async function seedGradedSession(studentId: string): Promise<string> {
  const session = await service
    .from("self_practice_sessions")
    .insert({
      student_id: studentId,
      funding_type: "trial",
      setup_status: "setup_complete",
      status: "active",
      qp_storage_path: `students/${studentId}/self-practice/x/question-paper/qp.pdf`,
      ms_storage_path: `students/${studentId}/self-practice/x/mark-scheme/ms.pdf`,
      subject: "Physics",
      board: "Cambridge",
      paper_code: "Paper 4",
      extracted_questions: [
        {
          display_order: 1,
          question_number: "1",
          question_text: "State Newton's first law.",
          max_marks: 4,
          context_document_storage_path: null,
          context_page_numbers: [1],
        },
      ],
    })
    .select("id")
    .single();
  if (session.error || !session.data) throw new Error(session.error?.message ?? "failed to seed session");
  const sessionId = session.data.id;

  const answer = await service
    .from("self_practice_answers")
    .insert({ self_practice_session_id: sessionId, student_id: studentId, question_number: "1", max_marks: 4, status: "graded", awarded_marks: 3, resolved_at: new Date().toISOString() })
    .select("id")
    .single();
  if (answer.error || !answer.data) throw new Error(answer.error?.message ?? "failed to seed answer");

  const upload = await service
    .from("self_practice_answer_uploads")
    .insert({ self_practice_answer_id: answer.data.id, self_practice_session_id: sessionId, student_id: studentId, is_current: true, uploaded_at: new Date().toISOString(), outcome_type: "graded" })
    .select("id")
    .single();
  if (upload.error || !upload.data) throw new Error(upload.error?.message ?? "failed to seed upload");

  const grade = await service.from("self_practice_grade_results").insert({
    self_practice_answer_upload_id: upload.data.id,
    self_practice_session_id: sessionId,
    student_id: studentId,
    question_number: "1",
    awarded_marks: 3,
    max_marks: 4,
    student_feedback: "Good — mention inertia explicitly.",
    teacher_feedback: "3/4: missing the inertia term.",
    tags: ["partial_credit"],
    subpart_breakdown: [],
    results_released_at: new Date().toISOString(),
    graded_at: new Date().toISOString(),
  });
  if (grade.error) throw new Error(grade.error.message);
  return sessionId;
}

async function createActor(role: "teacher" | "student"): Promise<Actor> {
  const email = `${role}-${randomUUID()}@selfpractice.test`;
  const password = `Self-practice-${randomUUID()}!`;

  const authUser = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (authUser.error || !authUser.data.user) throw new Error(authUser.error?.message ?? "failed to create auth user");
  const authUserId = authUser.data.user.id;
  createdAuthUserIds.add(authUserId);

  const rpc = await service.rpc("create_signup_identity", {
    p_auth_user_id: authUserId,
    p_role: role,
    p_full_name: `${role} Self Practice`,
    p_email: email,
  });
  if (rpc.error || !rpc.data?.[0]) throw new Error(rpc.error?.message ?? `failed to create ${role} profile`);
  const profileId = rpc.data[0].profile_id as string;
  if (role === "student") createdStudentIds.add(profileId);
  else createdTeacherIds.add(profileId);

  const signIn = await anon.auth.signInWithPassword({ email, password });
  if (signIn.error || !signIn.data.session?.access_token) throw new Error(signIn.error?.message ?? `failed to sign in ${role}`);
  return { userId: profileId, authUserId, email, token: signIn.data.session.access_token };
}

function jsonRequest(path: string, options: { token: string | null; body: unknown }): Request {
  const headers = new Headers({ "content-type": "application/json", "x-forwarded-for": nextForwardedFor() });
  if (options.token) headers.set("authorization", `Bearer ${options.token}`);
  return new Request(`http://localhost:3000${path}`, { method: "POST", headers, body: JSON.stringify(options.body) });
}

function deleteRequest(path: string, token: string | null): Request {
  const headers = new Headers({ "x-forwarded-for": nextForwardedFor() });
  if (token) headers.set("authorization", `Bearer ${token}`);
  return new Request(`http://localhost:3000${path}`, { method: "DELETE", headers });
}

function getRequest(path: string, token: string | null): Request {
  const headers = new Headers({ "x-forwarded-for": nextForwardedFor() });
  if (token) headers.set("authorization", `Bearer ${token}`);
  return new Request(`http://localhost:3000${path}`, { method: "GET", headers });
}

function nextForwardedFor(): string {
  ipCounter += 1;
  return `203.0.118.${ipCounter}`;
}

function ensureSupabaseEnv(): void {
  if (
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
    process.env.SUPABASE_SERVICE_ROLE_KEY
  ) {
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
  const json = rawStatus.slice(rawStatus.indexOf("{"));
  const status = JSON.parse(json) as { API_URL: string; ANON_KEY: string; SERVICE_ROLE_KEY: string };
  process.env.NEXT_PUBLIC_SUPABASE_URL ??= status.API_URL;
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= status.ANON_KEY;
  process.env.SUPABASE_URL ??= status.API_URL;
  process.env.SUPABASE_ANON_KEY ??= status.ANON_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY ??= status.SERVICE_ROLE_KEY;
}

function supabaseUrl(): string {
  const value = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
  if (!value) throw new Error("Supabase URL is not configured");
  return value;
}

function supabaseAnonKey(): string {
  const value = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;
  if (!value) throw new Error("Supabase anon key is not configured");
  return value;
}

function serviceClient(): SupabaseClient {
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceRoleKey) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured");
  return createClient(supabaseUrl(), serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
}

function anonClient(): SupabaseClient {
  return createClient(supabaseUrl(), supabaseAnonKey(), { auth: { autoRefreshToken: false, persistSession: false } });
}
