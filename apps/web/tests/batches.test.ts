import { createHash, randomInt, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import type { Database } from "@bujhchi/db";
import { JOIN_CODE_PATTERN } from "@bujhchi/contracts";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { POST as createBatch } from "../src/app/api/v1/batches/route";
import { POST as regenerateJoinCode } from "../src/app/api/v1/batches/[id]/regenerate-join-code/route";

type Client = SupabaseClient<Database>;

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const password = "test-password-123";
const createdEmails = new Set<string>();
const idempotencyRecords: Array<{ scope: string; key: string }> = [];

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

async function createTeacher(options?: {
  withPlan?: boolean;
}): Promise<{ email: string; teacherId: string; accessToken: string }> {
  const suffix = randomUUID().slice(0, 8);
  const email = `block16-teacher-${suffix}@example.com`;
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
    p_full_name: "Block 16 Teacher",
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

  return { email, teacherId, accessToken: signIn.data.session.access_token };
}

async function createStudent(): Promise<{ studentId: string; accessToken: string }> {
  const suffix = randomUUID().slice(0, 8);
  const email = `block16-student-${suffix}@example.com`;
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
    p_full_name: "Block 16 Student",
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

  return { studentId: rpc.data[0].profile_id, accessToken: signIn.data.session.access_token };
}

function idempotencyKey(scope: string): string {
  const key = `block16-${randomUUID()}`;
  idempotencyRecords.push({ scope, key });
  return key;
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

describe("Block 16 batch create + join code", () => {
  it("teacher creates a batch with a 10-char join code", async () => {
    const teacher = await createTeacher();
    const scope = "POST:/api/v1/batches";
    const body = { name: "Year 11 Physics", subject: "Physics", description: "Morning group" };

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
    const json = (await response.json()) as {
      batch_id: string;
      join_code: string;
      name: string;
      subject: string;
    };
    expect(json.name).toBe(body.name);
    expect(json.subject).toBe(body.subject);
    expect(JOIN_CODE_PATTERN.test(json.join_code)).toBe(true);

    const listed = await authedClient(teacher.accessToken)
      .from("batches")
      .select("id, join_code")
      .eq("id", json.batch_id)
      .single();
    expect(listed.error).toBeNull();
    expect(listed.data?.join_code).toBe(json.join_code);
  });

  it("rejects unauthenticated and student callers", async () => {
    const student = await createStudent();
    const scope = "POST:/api/v1/batches";

    const unauth = await createBatch(
      new Request("http://localhost/api/v1/batches", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey(scope),
        },
        body: JSON.stringify({ name: "Blocked", subject: "Physics" }),
      }),
    );
    expect(unauth.status).toBe(401);

    const studentAttempt = await createBatch(
      new Request("http://localhost/api/v1/batches", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${student.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey(scope),
        },
        body: JSON.stringify({ name: "Blocked", subject: "Physics" }),
      }),
    );
    expect(studentAttempt.status).toBe(403);
  });

  it("blocks teacher without active plan", async () => {
    const teacher = await createTeacher({ withPlan: false });
    const scope = "POST:/api/v1/batches";

    const response = await createBatch(
      new Request("http://localhost/api/v1/batches", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${teacher.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey(scope),
        },
        body: JSON.stringify({ name: "No plan batch", subject: "Physics" }),
      }),
    );

    expect(response.status).toBe(403);
  });

  it("another teacher cannot read a batch they do not own", async () => {
    const owner = await createTeacher();
    const other = await createTeacher();
    const scope = "POST:/api/v1/batches";

    const created = await createBatch(
      new Request("http://localhost/api/v1/batches", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${owner.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey(scope),
        },
        body: JSON.stringify({ name: "Private batch", subject: "Chemistry" }),
      }),
    );
    const createdJson = (await created.json()) as { batch_id: string };

    const peek = await authedClient(other.accessToken)
      .from("batches")
      .select("id")
      .eq("id", createdJson.batch_id);
    expect(peek.error).toBeNull();
    expect(peek.data).toEqual([]);
  });

  it("regenerates join code and auto-rejects pending enrollments", async () => {
    const teacher = await createTeacher();
    const student = await createStudent();
    const createScope = "POST:/api/v1/batches";

    const created = await createBatch(
      new Request("http://localhost/api/v1/batches", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${teacher.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey(createScope),
        },
        body: JSON.stringify({ name: "Rotate me", subject: "Biology" }),
      }),
    );
    const createdJson = (await created.json()) as { batch_id: string; join_code: string };
    const oldCode = createdJson.join_code;

    const enrollment = await service.from("enrollments").insert({
      student_id: student.studentId,
      batch_id: createdJson.batch_id,
      status: "requested",
      requested_at: new Date().toISOString(),
    });
    expect(enrollment.error).toBeNull();

    const regenScope = `POST:/api/v1/batches/${createdJson.batch_id}/regenerate-join-code`;
    const regen = await regenerateJoinCode(
      new Request(`http://localhost/api/v1/batches/${createdJson.batch_id}/regenerate-join-code`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${teacher.accessToken}`,
          "Idempotency-Key": idempotencyKey(regenScope),
        },
      }),
      { params: Promise.resolve({ id: createdJson.batch_id }) },
    );

    expect(regen.status).toBe(200);
    const regenJson = (await regen.json()) as {
      join_code: string;
      rejected_enrollment_count: number;
    };
    expect(regenJson.join_code).not.toBe(oldCode);
    expect(JOIN_CODE_PATTERN.test(regenJson.join_code)).toBe(true);
    expect(regenJson.rejected_enrollment_count).toBe(1);

    const enrollmentRow = await service
      .from("enrollments")
      .select("status, rejected_at")
      .eq("batch_id", createdJson.batch_id)
      .eq("student_id", student.studentId)
      .single();
    expect(enrollmentRow.data?.status).toBe("rejected");
    expect(enrollmentRow.data?.rejected_at).toBeTruthy();

    const oldCodeLookup = await service
      .from("batches")
      .select("id")
      .eq("join_code", oldCode)
      .maybeSingle();
    expect(oldCodeLookup.data).toBeNull();
  });

  it("replays idempotent create requests", async () => {
    const teacher = await createTeacher();
    const scope = "POST:/api/v1/batches";
    const key = idempotencyKey(scope);
    const body = { name: "Idempotent batch", subject: "Math" };
    const headers = {
      Authorization: `Bearer ${teacher.accessToken}`,
      "Content-Type": "application/json",
      "Idempotency-Key": key,
    };

    const first = await createBatch(
      new Request("http://localhost/api/v1/batches", {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      }),
    );
    const second = await createBatch(
      new Request("http://localhost/api/v1/batches", {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      }),
    );

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    const firstJson = await first.json();
    const secondJson = await second.json();
    expect(secondJson).toEqual(firstJson);
  });

  it("requires idempotency key", async () => {
    const teacher = await createTeacher();
    const response = await createBatch(
      new Request("http://localhost/api/v1/batches", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${teacher.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name: "Missing key", subject: "Physics" }),
      }),
    );
    expect(response.status).toBe(400);
  });
});

describe("Block 16 join code helper", () => {
  it("matches schema alphabet and length", () => {
    const code = joinCode();
    expect(code).toHaveLength(10);
    expect(JOIN_CODE_PATTERN.test(code)).toBe(true);
    expect(createHash("sha256").update(code).digest("hex")).toHaveLength(64);
  });
});
