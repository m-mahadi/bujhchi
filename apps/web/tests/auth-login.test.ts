import { execFileSync } from "node:child_process";
import { randomInt, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

import type { Database } from "@bujhchi/db";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { POST as passwordReset } from "../src/app/api/v1/auth/password-reset/route";
import { teacherGreeting } from "../src/lib/auth/greeting";
import { appPathAllowedForRole, safeAppPath } from "../src/lib/auth/redirect";
import { homePathForRole, loginErrorMessage, resolveAppRole } from "../src/lib/auth/role";
import { loadTeacherHomeData } from "../src/lib/teacher/home-data";

type Client = SupabaseClient<Database>;

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const password = "test-password-123";
const createdEmails = new Set<string>();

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

function anonClient(): Client {
  return createClient<Database>(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function authedClient(accessToken: string): Client {
  return createClient<Database>(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

const JOIN_CODE_ALPHABET = "BCDFGHJKMNPQRSTVWXYZ23456789";

function joinCode(): string {
  let code = "";
  while (code.length < 10) {
    code += JOIN_CODE_ALPHABET.charAt(randomInt(0, JOIN_CODE_ALPHABET.length));
  }
  return code;
}

async function createTeacherWithBatch(): Promise<{ email: string; batchName: string; authUserId: string }> {
  const suffix = randomUUID().slice(0, 8);
  const email = `block14-teacher-${suffix}@example.com`;
  createdEmails.add(email);

  const authUser = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (authUser.error || !authUser.data.user) {
    throw new Error(authUser.error?.message ?? "failed to create auth user");
  }

  const authUserId = authUser.data.user.id;
  const rpc = await service.rpc("create_signup_identity", {
    p_auth_user_id: authUserId,
    p_role: "teacher",
    p_full_name: "Block 14 Teacher",
    p_email: email,
  });
  if (rpc.error || !rpc.data?.[0]) {
    throw new Error(rpc.error?.message ?? "failed to create teacher profile");
  }

  const teacherId = rpc.data[0].profile_id;
  const planStart = new Date(Date.now() - 60_000).toISOString();
  const planEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

  await service.from("teacher_plan_periods").insert({
    teacher_id: teacherId,
    status: "active",
    started_at: planStart,
    expires_at: planEnd,
    included_credits_granted: 500,
  });

  const batchName = `Block 14 Batch ${suffix}`;
  const batchInsert = await service.from("batches").insert({
    teacher_id: teacherId,
    name: batchName,
    subject: "Physics",
    join_code: joinCode(),
    status: "active",
  });
  if (batchInsert.error) {
    throw new Error(batchInsert.error.message);
  }

  return { email, batchName, authUserId };
}

async function cleanupEmail(email: string): Promise<void> {
  const users = await service.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const match = users.data.users.find((user) => user.email?.toLowerCase() === email.toLowerCase());
  if (!match) return;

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
  for (const email of createdEmails) {
    await cleanupEmail(email);
  }
  createdEmails.clear();
});

describe("Block 14 redirect helpers", () => {
  it("accepts in-app teacher and student paths only", () => {
    expect(safeAppPath("/teacher/home")).toBe("/teacher/home");
    expect(safeAppPath("/student/home")).toBe("/student/home");
    expect(safeAppPath("/admin")).toBe("/admin");
    expect(safeAppPath("/teacher")).toBe("/teacher");
  });

  it("rejects open redirects and unrelated paths", () => {
    expect(safeAppPath("//evil.com")).toBeNull();
    expect(safeAppPath("/\\evil.com")).toBeNull();
    expect(safeAppPath("/teacher/../admin")).toBeNull();
    expect(safeAppPath("/teacherX/home")).toBeNull();
    expect(safeAppPath("https://evil.com")).toBeNull();
    expect(safeAppPath("/login")).toBeNull();
  });

  it("honors next paths only for the signed-in role", () => {
    expect(appPathAllowedForRole("/admin", "admin")).toBe(true);
    expect(appPathAllowedForRole("/admin/students", "admin")).toBe(true);
    expect(appPathAllowedForRole("/admin", "teacher")).toBe(false);
    expect(appPathAllowedForRole("/teacher/home", "teacher")).toBe(true);
    expect(appPathAllowedForRole("/student/home", "teacher")).toBe(false);
  });
});

describe("Block 14 auth helpers", () => {
  it("maps invalid credentials to a safe login message", () => {
    expect(loginErrorMessage("invalid_credentials")).toBe("Email or password is incorrect.");
    expect(loginErrorMessage(undefined)).toBe("Sign-in failed. Please try again.");
  });

  it("maps roles to home paths", () => {
    expect(homePathForRole("teacher")).toBe("/teacher/home");
    expect(homePathForRole("student")).toBe("/student/home");
    expect(homePathForRole("admin")).toBe("/admin");
  });

  it("builds a time-aware teacher greeting", () => {
    expect(teacherGreeting("Tahmid", new Date("2026-05-19T09:00:00"))).toBe("Good morning, Tahmid.");
    expect(teacherGreeting("Tahmid", new Date("2026-05-19T14:00:00"))).toBe("Good afternoon, Tahmid.");
    expect(teacherGreeting("Tahmid", new Date("2026-05-19T20:00:00"))).toBe("Good evening, Tahmid.");
  });
});

describe("Block 14 login + teacher home data", () => {
  it("teacher sign-in resolves role and loads seeded batches via RLS", async () => {
    const { email, batchName, authUserId } = await createTeacherWithBatch();

    const signIn = await anonClient().auth.signInWithPassword({ email, password });
    expect(signIn.error).toBeNull();
    expect(signIn.data.session?.access_token).toBeTruthy();

    const client = authedClient(signIn.data.session!.access_token);
    const session = await resolveAppRole(client);
    expect(session?.role).toBe("teacher");

    const home = await loadTeacherHomeData(client, authUserId);
    expect(home?.teacher.email).toBe(email);
    expect(home?.batches.some((batch) => batch.name === batchName)).toBe(true);
  });

  it("counts only active enrollments on teacher home batches", async () => {
    const { email, authUserId } = await createTeacherWithBatch();

    const signIn = await anonClient().auth.signInWithPassword({ email, password });
    const client = authedClient(signIn.data.session!.access_token);
    const home = await loadTeacherHomeData(client, authUserId);
    const batchId = home!.batches[0]!.id;
    const now = new Date().toISOString();

    async function createStudent(label: string): Promise<string> {
      const studentEmail = `block14-student-${label}-${randomUUID().slice(0, 8)}@example.com`;
      createdEmails.add(studentEmail);
      const studentAuth = await service.auth.admin.createUser({
        email: studentEmail,
        password,
        email_confirm: true,
      });
      const studentId = (
        await service.rpc("create_signup_identity", {
          p_auth_user_id: studentAuth.data.user!.id,
          p_role: "student",
          p_full_name: `Student ${label}`,
          p_email: studentEmail,
        })
      ).data![0]!.profile_id;
      return studentId;
    }

    const activeStudentId = await createStudent("active");
    const leftStudentId = await createStudent("left");

    await service.from("enrollments").insert([
      {
        batch_id: batchId,
        student_id: activeStudentId,
        status: "active",
        joined_at: now,
        responded_at: now,
        last_activated_at: now,
      },
      {
        batch_id: batchId,
        student_id: leftStudentId,
        status: "left",
        joined_at: now,
        responded_at: now,
        last_activated_at: now,
        left_at: now,
      },
    ]);

    const refreshed = await loadTeacherHomeData(client, authUserId);
    expect(refreshed?.batches[0]?.active_enrollment_count).toBe(1);
  });

  it("brand-new teacher with no batches returns an empty list without error", async () => {
    const suffix = randomUUID().slice(0, 8);
    const email = `block14-empty-${suffix}@example.com`;
    createdEmails.add(email);

    const authUser = await service.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    const authUserId = authUser.data.user!.id;
    await service.rpc("create_signup_identity", {
      p_auth_user_id: authUserId,
      p_role: "teacher",
      p_full_name: "Empty Teacher",
      p_email: email,
    });

    const signIn = await anonClient().auth.signInWithPassword({ email, password });
    const client = authedClient(signIn.data.session!.access_token);
    const home = await loadTeacherHomeData(client, authUserId);

    expect(home?.batches).toEqual([]);
  });

  it("bad password sign-in fails without creating a session", async () => {
    const { email } = await createTeacherWithBatch();

    const signIn = await anonClient().auth.signInWithPassword({
      email,
      password: "wrong-password",
    });

    expect(signIn.error).not.toBeNull();
    expect(signIn.data.session).toBeNull();
  });

  it("password reset accepts valid email syntax via Block 13 endpoint", async () => {
    const response = await passwordReset(
      new Request("http://localhost/api/v1/auth/password-reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "nobody@example.com" }),
      }),
    );

    expect(response.status).toBe(202);
    const body = (await response.json()) as { accepted: boolean };
    expect(body.accepted).toBe(true);
  });
});

describe("Block 14 client bundle safety", () => {
  it("does not expose service role key in public env vars used by the web app", () => {
    expect(process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY).toBeUndefined();
    expect(process.env.NEXT_PUBLIC_SERVICE_ROLE_KEY).toBeUndefined();
  });
});
