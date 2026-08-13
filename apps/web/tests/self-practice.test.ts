import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { GET as listSessions, POST as createSession } from "../src/app/api/v1/self-practice/sessions/route";
import { GET as getSession } from "../src/app/api/v1/self-practice/sessions/[id]/route";
import { POST as uploadMaterial } from "../src/app/api/v1/self-practice/sessions/[id]/upload-material/route";
import { POST as startSetup } from "../src/app/api/v1/self-practice/sessions/[id]/start-setup/route";

type Actor = { userId: string; authUserId: string; email: string; token: string };

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

let service: SupabaseClient;
let anon: SupabaseClient;
let ipCounter = 40;

const createdAuthUserIds = new Set<string>();
const createdStudentIds = new Set<string>();

beforeAll(() => {
  ensureSupabaseEnv();
  service = serviceClient();
  anon = anonClient();
});

beforeEach(async () => {
  const result = await service
    .from("platform_settings")
    .update({ self_practice_enabled: true })
    .eq("id", "00000000-0000-0000-0000-000000000001");
  if (result.error) throw result.error;
});

afterEach(async () => {
  for (const studentId of createdStudentIds) {
    await service.from("self_practice_sessions").delete().eq("student_id", studentId);
    await service.from("paper_packs").delete().eq("student_id", studentId);
    await service.from("students").delete().eq("id", studentId);
  }
  for (const authUserId of createdAuthUserIds) {
    await service.auth.admin.deleteUser(authUserId);
  }
  createdStudentIds.clear();
  createdAuthUserIds.clear();
});

describe("self-practice session API", () => {
  it("reports Coming Soon and blocks new sessions while the release gate is closed", async () => {
    const student = await createStudent();
    const disabled = await service
      .from("platform_settings")
      .update({ self_practice_enabled: false })
      .eq("id", "00000000-0000-0000-0000-000000000001");
    if (disabled.error) throw disabled.error;

    const list = await listSessions(getRequest("/api/v1/self-practice/sessions", student.token));
    expect(list.status).toBe(200);
    expect(await list.json()).toMatchObject({ self_practice_enabled: false, sessions: [] });

    const create = await createSession(jsonRequest("/api/v1/self-practice/sessions", {
      token: student.token,
      idempotencyKey: nextKey(),
      body: { session_type: "trial", subject: "Physics", board: "Cambridge", paper_type: "Paper 4" },
    }));
    expect(create.status).toBe(503);
    expect((await create.json()).error.code).toBe("SELF_PRACTICE_UNAVAILABLE");
  });

  it("starts a trial once and rejects a second trial", async () => {
    const student = await createStudent();

    const first = await createSession(jsonRequest("/api/v1/self-practice/sessions", {
      token: student.token,
      idempotencyKey: nextKey(),
      body: { session_type: "trial", subject: "Physics", board: "Cambridge", paper_type: "Paper 4" },
    }));
    expect(first.status).toBe(201);
    const firstBody = await first.json();
    expect(firstBody).toMatchObject({ session_type: "trial", papers_remaining_after: null, status: "setup" });
    expect(firstBody.session_id).toEqual(expect.any(String));

    const availability = await listSessions(getRequest("/api/v1/self-practice/sessions", student.token));
    expect(await availability.json()).toMatchObject({
      self_practice_enabled: true,
      trial_available: false,
      papers_remaining: 0,
    });

    const second = await createSession(jsonRequest("/api/v1/self-practice/sessions", {
      token: student.token,
      idempotencyKey: nextKey(),
      body: { session_type: "trial", subject: "Physics", board: "Cambridge", paper_type: "Paper 4" },
    }));
    expect(second.status).toBe(409);
    expect((await second.json()).error.code).toBe("TRIAL_ALREADY_USED");
  });

  it("starts a paid session against a pack and reports the projected balance", async () => {
    const student = await createStudent();
    await seedPaperPack(student.userId, 3);

    const response = await createSession(jsonRequest("/api/v1/self-practice/sessions", {
      token: student.token,
      idempotencyKey: nextKey(),
      body: { session_type: "paid", subject: "Chemistry", board: "Edexcel", paper_type: "Paper 1" },
    }));
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ session_type: "paid", papers_remaining_after: 2, status: "setup" });

    const availability = await listSessions(getRequest("/api/v1/self-practice/sessions", student.token));
    expect(await availability.json()).toMatchObject({ trial_available: true, papers_remaining: 3 });
  });

  it("rejects a paid session with no papers remaining", async () => {
    const student = await createStudent();

    const response = await createSession(jsonRequest("/api/v1/self-practice/sessions", {
      token: student.token,
      idempotencyKey: nextKey(),
      body: { session_type: "paid", subject: "Chemistry", board: "Edexcel", paper_type: "Paper 1" },
    }));
    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe("NO_PAPERS_REMAINING");
  });

  it("forbids a non-student from creating a session", async () => {
    const teacher = await createActor("teacher");

    const response = await createSession(jsonRequest("/api/v1/self-practice/sessions", {
      token: teacher.token,
      idempotencyKey: nextKey(),
      body: { session_type: "trial", subject: "Physics", board: "Cambridge", paper_type: "Paper 4" },
    }));
    expect(response.status).toBe(403);
    expect((await response.json()).error.code).toBe("FORBIDDEN");
  });

  it("requires an idempotency key to create a session", async () => {
    const student = await createStudent();

    const response = await createSession(jsonRequest("/api/v1/self-practice/sessions", {
      token: student.token,
      idempotencyKey: null,
      body: { session_type: "trial", subject: "Physics", board: "Cambridge", paper_type: "Paper 4" },
    }));
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("IDEMPOTENCY_KEY_REQUIRED");
  });

  it("records an uploaded material path and returns a signed upload URL", async () => {
    const student = await createStudent();
    const sessionId = await createTrialSession(student);

    const response = await uploadMaterial(
      jsonRequest(`/api/v1/self-practice/sessions/${sessionId}/upload-material`, {
        token: student.token,
        idempotencyKey: nextKey(),
        body: { file_kind: "question_paper" },
      }),
      { params: Promise.resolve({ id: sessionId }) },
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({ session_id: sessionId, file_kind: "question_paper", status: "uploaded" });
    expect(body.storage_path).toContain(`students/${student.userId}/self-practice/${sessionId}/`);
    expect(body.upload.signed_url).toMatch(/^https?:\/\//);
    expect(body.upload.token).toEqual(expect.any(String));
  });

  it("rejects start-setup before both materials are uploaded", async () => {
    const student = await createStudent();
    const sessionId = await createTrialSession(student);

    const response = await startSetup(
      jsonRequest(`/api/v1/self-practice/sessions/${sessionId}/start-setup`, {
        token: student.token,
        idempotencyKey: nextKey(),
        body: {},
      }),
      { params: Promise.resolve({ id: sessionId }) },
    );
    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe("SELF_PRACTICE_MATERIALS_INCOMPLETE");
  });

  it("returns the session status to its owner", async () => {
    const student = await createStudent();
    const sessionId = await createTrialSession(student);

    const response = await getSession(getRequest(`/api/v1/self-practice/sessions/${sessionId}`, student.token), {
      params: Promise.resolve({ id: sessionId }),
    });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({ session_id: sessionId, session_type: "trial", setup_status: "pending" });
    expect(body).not.toHaveProperty("extracted_questions");
  });
});

// --------------------------------------------------------------------------
// Helpers
// --------------------------------------------------------------------------

async function createTrialSession(student: Actor): Promise<string> {
  const response = await createSession(jsonRequest("/api/v1/self-practice/sessions", {
    token: student.token,
    idempotencyKey: nextKey(),
    body: { session_type: "trial", subject: "Physics", board: "Cambridge", paper_type: "Paper 4" },
  }));
  const body = await response.json();
  return body.session_id as string;
}

async function seedPaperPack(studentId: string, remaining: number): Promise<void> {
  const { error } = await service.from("paper_packs").insert({
    student_id: studentId,
    papers_purchased: remaining,
    papers_remaining: remaining,
    expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    status: "active",
  });
  if (error) throw new Error(error.message);
}

async function createStudent(): Promise<Actor> {
  return createActor("student");
}

async function createActor(role: "teacher" | "student"): Promise<Actor> {
  const email = `${role}-${randomUUID()}@selfpractice.test`;
  const password = `Self-practice-${randomUUID()}!`;

  const authUser = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (authUser.error || !authUser.data.user) {
    throw new Error(authUser.error?.message ?? "failed to create auth user");
  }
  const authUserId = authUser.data.user.id;
  createdAuthUserIds.add(authUserId);

  const rpc = await service.rpc("create_signup_identity", {
    p_auth_user_id: authUserId,
    p_role: role,
    p_full_name: `${role} Self Practice`,
    p_email: email,
  });
  if (rpc.error || !rpc.data?.[0]) {
    throw new Error(rpc.error?.message ?? `failed to create ${role} profile`);
  }
  const profileId = rpc.data[0].profile_id as string;
  if (role === "student") {
    createdStudentIds.add(profileId);
  }

  const signIn = await anon.auth.signInWithPassword({ email, password });
  if (signIn.error || !signIn.data.session?.access_token) {
    throw new Error(signIn.error?.message ?? `failed to sign in ${role}`);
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
  return `203.0.114.${ipCounter}`;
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
