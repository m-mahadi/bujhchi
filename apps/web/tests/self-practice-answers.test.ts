import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { POST as initiateAnswer } from "../src/app/api/v1/self-practice/sessions/[id]/answers/initiate/route";
import { POST as finalizeAnswer } from "../src/app/api/v1/self-practice/sessions/[id]/answers/[answerUploadId]/finalize/route";
import { GET as getResults } from "../src/app/api/v1/self-practice/sessions/[id]/results/route";

type Actor = { userId: string; authUserId: string; email: string; token: string };

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

let service: SupabaseClient;
let anon: SupabaseClient;
let ipCounter = 120;

const createdAuthUserIds = new Set<string>();
const createdStudentIds = new Set<string>();

beforeAll(() => {
  ensureSupabaseEnv();
  service = serviceClient();
  anon = anonClient();
});

afterEach(async () => {
  for (const studentId of createdStudentIds) {
    await service.from("self_practice_sessions").delete().eq("student_id", studentId);
    await service.from("students").delete().eq("id", studentId);
  }
  for (const authUserId of createdAuthUserIds) {
    await service.auth.admin.deleteUser(authUserId);
  }
  createdStudentIds.clear();
  createdAuthUserIds.clear();
});

describe("self-practice answer API", () => {
  it("initiates an answer upload, finalizes it, and shows it in results", async () => {
    const student = await createStudent();
    const sessionId = await seedReadySession(student.userId);

    const initiate = await initiateAnswer(
      jsonRequest(`/api/v1/self-practice/sessions/${sessionId}/answers/initiate`, {
        token: student.token,
        idempotencyKey: nextKey(),
        body: { question_number: "1", page_count: 2 },
      }),
      { params: Promise.resolve({ id: sessionId }) },
    );
    expect(initiate.status).toBe(200);
    const initiateBody = await initiate.json();
    expect(initiateBody.answer_upload_id).toEqual(expect.any(String));
    expect(initiateBody.self_practice_answer_id).toEqual(expect.any(String));
    expect(initiateBody.upload_urls).toHaveLength(2);
    expect(initiateBody.upload_urls[0].signed_upload_url).toMatch(/^https?:\/\//);

    const answerUploadId = initiateBody.answer_upload_id as string;
    const finalize = await finalizeAnswer(
      jsonRequest(
        `/api/v1/self-practice/sessions/${sessionId}/answers/${answerUploadId}/finalize`,
        {
          token: student.token,
          idempotencyKey: nextKey(),
          body: { answer_upload_id: answerUploadId, pages_uploaded: 2 },
        },
      ),
      { params: Promise.resolve({ id: sessionId, answerUploadId }) },
    );
    expect(finalize.status).toBe(200);
    expect(await finalize.json()).toMatchObject({ answer_upload_id: answerUploadId, status: "uploaded" });

    const results = await getResults(getRequest(`/api/v1/self-practice/sessions/${sessionId}/results`, student.token), {
      params: Promise.resolve({ id: sessionId }),
    });
    expect(results.status).toBe(200);
    const resultsBody = await results.json();
    expect(resultsBody.results).toHaveLength(1);
    expect(resultsBody.results[0]).toMatchObject({
      question_number: "1",
      status: "uploaded",
      results_released_at: null,
    });
  });

  it("rejects an unknown question number", async () => {
    const student = await createStudent();
    const sessionId = await seedReadySession(student.userId);

    const initiate = await initiateAnswer(
      jsonRequest(`/api/v1/self-practice/sessions/${sessionId}/answers/initiate`, {
        token: student.token,
        idempotencyKey: nextKey(),
        body: { question_number: "99", page_count: 1 },
      }),
      { params: Promise.resolve({ id: sessionId }) },
    );
    expect(initiate.status).toBe(404);
    expect((await initiate.json()).error.code).toBe("SELF_PRACTICE_QUESTION_NOT_FOUND");
  });

  it("rejects an answer upload before setup is complete", async () => {
    const student = await createStudent();
    const sessionId = await seedPendingSession(student.userId);

    const initiate = await initiateAnswer(
      jsonRequest(`/api/v1/self-practice/sessions/${sessionId}/answers/initiate`, {
        token: student.token,
        idempotencyKey: nextKey(),
        body: { question_number: "1", page_count: 1 },
      }),
      { params: Promise.resolve({ id: sessionId }) },
    );
    expect(initiate.status).toBe(409);
    expect((await initiate.json()).error.code).toBe("SELF_PRACTICE_SESSION_NOT_READY");
  });

  it("forbids a different student from initiating on someone else's session", async () => {
    const owner = await createStudent();
    const other = await createStudent();
    const sessionId = await seedReadySession(owner.userId);

    const initiate = await initiateAnswer(
      jsonRequest(`/api/v1/self-practice/sessions/${sessionId}/answers/initiate`, {
        token: other.token,
        idempotencyKey: nextKey(),
        body: { question_number: "1", page_count: 1 },
      }),
      { params: Promise.resolve({ id: sessionId }) },
    );
    expect(initiate.status).toBe(403);
    expect((await initiate.json()).error.code).toBe("FORBIDDEN");
  });

  it("returns 404 reading results for a session the caller does not own", async () => {
    const owner = await createStudent();
    const other = await createStudent();
    const sessionId = await seedReadySession(owner.userId);

    const results = await getResults(getRequest(`/api/v1/self-practice/sessions/${sessionId}/results`, other.token), {
      params: Promise.resolve({ id: sessionId }),
    });
    expect(results.status).toBe(404);
    expect((await results.json()).error.code).toBe("SELF_PRACTICE_SESSION_NOT_FOUND");
  });
});

// --------------------------------------------------------------------------
// Helpers
// --------------------------------------------------------------------------

async function seedReadySession(studentId: string): Promise<string> {
  return seedSession(studentId, "setup_complete");
}

async function seedPendingSession(studentId: string): Promise<string> {
  return seedSession(studentId, "pending");
}

async function seedSession(
  studentId: string,
  setupStatus: "pending" | "setup_complete",
): Promise<string> {
  const insert = await service
    .from("self_practice_sessions")
    .insert({
      student_id: studentId,
      funding_type: "trial",
      setup_status: setupStatus,
      status: "active",
      qp_storage_path: `students/${studentId}/self-practice/x/question-paper/qp.pdf`,
      ms_storage_path: `students/${studentId}/self-practice/x/mark-scheme/ms.pdf`,
      subject: "Physics",
      board: "Cambridge",
      paper_code: "Paper 4",
      extracted_questions:
        setupStatus === "setup_complete"
          ? [
              {
                display_order: 1,
                question_number: "1",
                question_text: "State Newton's first law.",
                max_marks: 4,
                context_document_storage_path: null,
                context_page_numbers: [1],
              },
            ]
          : [],
    })
    .select("id")
    .single();
  if (insert.error || !insert.data) {
    throw new Error(insert.error?.message ?? "failed to seed session");
  }
  if (setupStatus === "setup_complete") {
    const snap = await service.from("self_practice_grading_snapshots").insert({
      self_practice_session_id: insert.data.id,
      per_question: [{ question_number: "1", mark_scheme_text: "1 mark per point.", max_marks: 4 }],
    });
    if (snap.error) throw new Error(snap.error.message);
  }
  return insert.data.id;
}

async function createStudent(): Promise<Actor> {
  const email = `student-${randomUUID()}@selfpractice.test`;
  const password = `Self-practice-${randomUUID()}!`;

  const authUser = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (authUser.error || !authUser.data.user) {
    throw new Error(authUser.error?.message ?? "failed to create auth user");
  }
  const authUserId = authUser.data.user.id;
  createdAuthUserIds.add(authUserId);

  const rpc = await service.rpc("create_signup_identity", {
    p_auth_user_id: authUserId,
    p_role: "student",
    p_full_name: "Student Self Practice",
    p_email: email,
  });
  if (rpc.error || !rpc.data?.[0]) {
    throw new Error(rpc.error?.message ?? "failed to create student profile");
  }
  const profileId = rpc.data[0].profile_id as string;
  createdStudentIds.add(profileId);

  const signIn = await anon.auth.signInWithPassword({ email, password });
  if (signIn.error || !signIn.data.session?.access_token) {
    throw new Error(signIn.error?.message ?? "failed to sign in student");
  }
  return { userId: profileId, authUserId, email, token: signIn.data.session.access_token };
}

function jsonRequest(
  path: string,
  options: { token: string | null; idempotencyKey: string | null; body: unknown },
): Request {
  const headers = new Headers({
    "content-type": "application/json",
    "x-forwarded-for": nextForwardedFor(),
  });
  if (options.token) headers.set("authorization", `Bearer ${options.token}`);
  if (options.idempotencyKey) headers.set("idempotency-key", options.idempotencyKey);
  return new Request(`http://localhost:3000${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(options.body),
  });
}

function getRequest(path: string, token: string | null): Request {
  const headers = new Headers({ "x-forwarded-for": nextForwardedFor() });
  if (token) headers.set("authorization", `Bearer ${token}`);
  return new Request(`http://localhost:3000${path}`, { method: "GET", headers });
}

function nextForwardedFor(): string {
  ipCounter += 1;
  return `203.0.116.${ipCounter}`;
}

function nextKey(): string {
  return randomUUID();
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
  return createClient(supabaseUrl(), serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function anonClient(): SupabaseClient {
  return createClient(supabaseUrl(), supabaseAnonKey(), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
