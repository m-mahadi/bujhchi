import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import type { Database } from "@bujhchi/db";
import { canonicalizeJson, parseSignupRequest } from "@bujhchi/contracts";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { POST as passwordReset } from "../src/app/api/v1/auth/password-reset/route";
import { POST as studentSignup } from "../src/app/api/v1/auth/student/signup/route";
import { POST as teacherSignup } from "../src/app/api/v1/auth/teacher/signup/route";

type Client = SupabaseClient<Database>;
type SignupHandler = (request: Request) => Promise<Response>;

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

function authenticatedClient(accessToken: string): Client {
  return createClient<Database>(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}

function uniqueEmail(label: string): string {
  const email = `block13-${label}-${Date.now()}-${Math.random()
    .toString(16)
    .slice(2)}@test.local`;
  createdEmails.add(email.toLowerCase());
  return email;
}

function idem(label: string): string {
  return `block13-${label}-${randomUUID()}`;
}

function signupBody(email: string, overrides: Record<string, unknown> = {}) {
  return {
    full_name: "Block Thirteen User",
    email,
    password,
    ...overrides,
  };
}

async function callSignup(
  handler: SignupHandler,
  path: string,
  body: unknown,
  options: { idempotencyKey?: string; ip?: string; testFault?: string } = {},
): Promise<Response> {
  const headers = new Headers({
    "content-type": "application/json",
    "x-forwarded-for": options.ip ?? `203.0.113.${Math.floor(Math.random() * 200) + 1}`,
  });
  if (options.idempotencyKey) {
    headers.set("Idempotency-Key", options.idempotencyKey);
  }
  if (options.testFault) {
    headers.set("X-Bujhchi-Test-Fault", options.testFault);
  }

  return handler(
    new Request(`http://localhost${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
  );
}

async function callPasswordReset(
  body: unknown,
  options: { ip?: string } = {},
): Promise<Response> {
  return passwordReset(
    new Request("http://localhost/api/v1/auth/password-reset", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": options.ip ?? `198.51.100.${Math.floor(Math.random() * 200) + 1}`,
      },
      body: JSON.stringify(body),
    }),
  );
}

async function json(response: Response): Promise<unknown> {
  return response.json();
}

async function expectError(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  expect(response.headers.get("X-Request-Id")).toBeTruthy();
  const body = await json(response);
  expect(body).toMatchObject({
    error: {
      code,
      request_id: response.headers.get("X-Request-Id"),
    },
  });
  return body;
}

function expectRateLimitHeaders(response: Response): void {
  expect(response.headers.get("X-RateLimit-Limit")).toBeTruthy();
  expect(response.headers.get("X-RateLimit-Remaining")).toBeTruthy();
  expect(response.headers.get("X-RateLimit-Reset")).toBeTruthy();
}

function expectStandardHeaders(response: Response): void {
  expect(response.headers.get("X-Request-Id")).toBeTruthy();
  expectRateLimitHeaders(response);
}

async function listAuthUsersByEmail(email: string) {
  const normalized = email.toLowerCase();
  const users = [];
  let page = 1;

  while (true) {
    const result = await service.auth.admin.listUsers({ page, perPage: 1000 });
    if (result.error) throw result.error;
    users.push(...result.data.users.filter((user) => user.email?.toLowerCase() === normalized));
    if (!result.data.nextPage) break;
    page = result.data.nextPage;
  }

  return users;
}

async function readIdentityByEmail(email: string) {
  const normalized = email.toLowerCase();
  const [teachers, students, authUsers] = await Promise.all([
    service.from("teachers").select("*").eq("email", normalized),
    service.from("students").select("*").eq("email", normalized),
    listAuthUsersByEmail(normalized),
  ]);
  if (teachers.error) throw teachers.error;
  if (students.error) throw students.error;

  const authUserIds = [
    ...new Set([
      ...authUsers.map((user) => user.id),
      ...(teachers.data ?? []).map((teacher) => teacher.auth_user_id),
      ...(students.data ?? []).map((student) => student.auth_user_id),
    ]),
  ];
  const roles =
    authUserIds.length > 0
      ? await service.from("auth_user_roles").select("*").in("auth_user_id", authUserIds)
      : { data: [], error: null };
  if (roles.error) throw roles.error;

  return {
    authUsers,
    roles: roles.data ?? [],
    teachers: teachers.data ?? [],
    students: students.data ?? [],
  };
}

async function cleanupEmail(email: string): Promise<void> {
  const authUsers = await listAuthUsersByEmail(email);
  const authUserIds = authUsers.map((user) => user.id);

  await service.from("teachers").delete().eq("email", email.toLowerCase());
  await service.from("students").delete().eq("email", email.toLowerCase());
  if (authUserIds.length > 0) {
    await service.from("auth_user_roles").delete().in("auth_user_id", authUserIds);
  }
  for (const user of authUsers) {
    await service.auth.admin.deleteUser(user.id);
  }
}

async function cleanupIdempotency(): Promise<void> {
  for (const record of idempotencyRecords.splice(0)) {
    await service
      .from("idempotency_keys")
      .delete()
      .eq("scope", record.scope)
      .eq("idempotency_key", record.key);
  }
}

async function confirmAndSignIn(email: string): Promise<Client> {
  const identity = await readIdentityByEmail(email);
  expect(identity.authUsers).toHaveLength(1);
  const authUserId = identity.authUsers[0]?.id;
  expect(authUserId).toBeTruthy();
  await service.auth.admin.updateUserById(authUserId ?? "", { email_confirm: true });

  const anon = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const signedIn = await anon.auth.signInWithPassword({ email: email.toLowerCase(), password });
  if (signedIn.error) throw signedIn.error;
  return authenticatedClient(signedIn.data.session?.access_token ?? "");
}

function signupHash(body: unknown): string {
  const parsed = parseSignupRequest(body);
  if (!parsed.success) {
    throw new Error("test body unexpectedly failed signup parsing");
  }

  return createHash("sha256").update(canonicalizeJson(parsed.data)).digest("hex");
}

beforeAll(() => {
  ensureSupabaseEnv();
  process.env.AUTH_SIGNUP_ENABLED = "true";
  process.env.AUTH_SIGNUP_TEST_FAULTS_ENABLED = "true";
  process.env.AUTH_REDIRECT_BASE_URL = "http://localhost:3000";
  process.env.BUJHCHI_ENV = "test";
  service = serviceClient();
});

afterEach(async () => {
  await cleanupIdempotency();
  for (const email of Array.from(createdEmails)) {
    await cleanupEmail(email);
    createdEmails.delete(email);
  }
});

describe.sequential("Block 13 auth signup APIs", () => {
  it("teacher signup creates exactly one teacher identity chain", async () => {
    const email = uniqueEmail("teacher");
    const response = await callSignup(
      teacherSignup,
      "/api/v1/auth/teacher/signup",
      signupBody(email, { email: email.toUpperCase(), full_name: "  Block Teacher  " }),
      { idempotencyKey: idem("teacher") },
    );
    expect(response.status).toBe(201);
    expectStandardHeaders(response);
    const body = await json(response);
    expect(body).toEqual({
      teacher_id: expect.any(String),
      email: email.toLowerCase(),
    });
    expect(JSON.stringify(body)).not.toContain("token");

    const identity = await readIdentityByEmail(email);
    expect(identity.authUsers).toHaveLength(1);
    expect(identity.authUsers[0]?.email_confirmed_at ?? identity.authUsers[0]?.confirmed_at ?? null).toBeNull();
    expect(identity.roles).toEqual([
      expect.objectContaining({ auth_user_id: identity.authUsers[0]?.id, role: "teacher" }),
    ]);
    expect(identity.teachers).toEqual([
      expect.objectContaining({
        id: (body as { teacher_id: string }).teacher_id,
        auth_user_id: identity.authUsers[0]?.id,
        email: email.toLowerCase(),
        account_status: "active",
      }),
    ]);
    expect(identity.students).toHaveLength(0);

    const authed = await confirmAndSignIn(email);
    const ownTeacherRows = await authed.from("teachers").select("id");
    const studentRows = await authed.from("students").select("id");
    expect(ownTeacherRows.data).toHaveLength(1);
    expect(studentRows.data).toHaveLength(0);
  });

  it("student signup creates exactly one student identity chain", async () => {
    const email = uniqueEmail("student");
    const response = await callSignup(
      studentSignup,
      "/api/v1/auth/student/signup",
      signupBody(email),
      { idempotencyKey: idem("student") },
    );
    expect(response.status).toBe(201);
    expectStandardHeaders(response);
    const body = await json(response);
    expect(body).toEqual({
      student_id: expect.any(String),
      email: email.toLowerCase(),
    });

    const identity = await readIdentityByEmail(email);
    expect(identity.authUsers).toHaveLength(1);
    expect(identity.authUsers[0]?.email_confirmed_at ?? identity.authUsers[0]?.confirmed_at ?? null).toBeNull();
    expect(identity.roles).toEqual([
      expect.objectContaining({ auth_user_id: identity.authUsers[0]?.id, role: "student" }),
    ]);
    expect(identity.students).toEqual([
      expect.objectContaining({
        id: (body as { student_id: string }).student_id,
        auth_user_id: identity.authUsers[0]?.id,
        email: email.toLowerCase(),
        account_status: "active",
        has_used_trial: false,
      }),
    ]);
    expect(identity.teachers).toHaveLength(0);

    const authed = await confirmAndSignIn(email);
    const ownStudentRows = await authed.from("students").select("id");
    const teacherRows = await authed.from("teachers").select("id");
    expect(ownStudentRows.data).toHaveLength(1);
    expect(teacherRows.data).toHaveLength(0);
  });

  it("duplicate and cross-role email are rejected without partial profile drift", async () => {
    const email = uniqueEmail("duplicate");
    const first = await callSignup(
      teacherSignup,
      "/api/v1/auth/teacher/signup",
      signupBody(email),
      { idempotencyKey: idem("dup-first") },
    );
    expect(first.status).toBe(201);

    const crossRole = await callSignup(
      studentSignup,
      "/api/v1/auth/student/signup",
      signupBody(email.toUpperCase()),
      { idempotencyKey: idem("dup-cross") },
    );
    expectRateLimitHeaders(crossRole);
    await expectError(crossRole, 409, "EMAIL_ALREADY_REGISTERED");

    const sameRole = await callSignup(
      teacherSignup,
      "/api/v1/auth/teacher/signup",
      signupBody(email),
      { idempotencyKey: idem("dup-same") },
    );
    expectRateLimitHeaders(sameRole);
    await expectError(sameRole, 409, "EMAIL_ALREADY_REGISTERED");

    const identity = await readIdentityByEmail(email);
    expect(identity.authUsers).toHaveLength(1);
    expect(identity.roles).toHaveLength(1);
    expect(identity.teachers).toHaveLength(1);
    expect(identity.students).toHaveLength(0);
  });

  it("preexisting auth-only users are rejected with the standard duplicate envelope", async () => {
    const email = uniqueEmail("auth-only-duplicate");
    const created = await service.auth.admin.createUser({
      email,
      password,
      email_confirm: false,
    });
    if (created.error) throw created.error;

    const response = await callSignup(
      teacherSignup,
      "/api/v1/auth/teacher/signup",
      signupBody(email),
      { idempotencyKey: idem("auth-only-duplicate") },
    );
    expectRateLimitHeaders(response);
    await expectError(response, 409, "EMAIL_ALREADY_REGISTERED");

    const identity = await readIdentityByEmail(email);
    expect(identity.authUsers).toHaveLength(1);
    expect(identity.roles).toHaveLength(0);
    expect(identity.teachers).toHaveLength(0);
    expect(identity.students).toHaveLength(0);
  });

  it("invalid payload returns validation error and does not poison later valid signup", async () => {
    const email = uniqueEmail("invalid");
    const invalid = await callSignup(
      teacherSignup,
      "/api/v1/auth/teacher/signup",
      { full_name: "x", email, password: "short" },
      { idempotencyKey: idem("invalid") },
    );
    expectRateLimitHeaders(invalid);
    const errorBody = await expectError(invalid, 400, "VALIDATION_FAILED");
    expect(JSON.stringify(errorBody)).not.toContain("short");
    expect((errorBody as { error: { details?: unknown[] } }).error.details?.length).toBeGreaterThan(
      0,
    );
    expect(await readIdentityByEmail(email)).toMatchObject({
      authUsers: [],
      roles: [],
      teachers: [],
      students: [],
    });

    const valid = await callSignup(
      teacherSignup,
      "/api/v1/auth/teacher/signup",
      signupBody(email),
      { idempotencyKey: idem("valid-after-invalid") },
    );
    expect(valid.status).toBe(201);
  });

  it("signup requires idempotency key", async () => {
    const email = uniqueEmail("missing-idem");
    const response = await callSignup(
      teacherSignup,
      "/api/v1/auth/teacher/signup",
      signupBody(email),
    );
    await expectError(response, 400, "IDEMPOTENCY_KEY_REQUIRED");
    expectRateLimitHeaders(response);
    expect(await readIdentityByEmail(email)).toMatchObject({
      authUsers: [],
      roles: [],
      teachers: [],
      students: [],
    });
  });

  it("idempotency replay returns cached success", async () => {
    const email = uniqueEmail("replay");
    const key = idem("replay");
    const first = await callSignup(
      teacherSignup,
      "/api/v1/auth/teacher/signup",
      signupBody(email, { email: email.toUpperCase(), full_name: "  Replay User  " }),
      { idempotencyKey: key },
    );
    expect(first.status).toBe(201);
    const firstBody = await json(first);

    const replay = await callSignup(
      teacherSignup,
      "/api/v1/auth/teacher/signup",
      signupBody(email, { full_name: "Replay User" }),
      { idempotencyKey: key },
    );
    expect(replay.status).toBe(201);
    expectStandardHeaders(replay);
    expect(await json(replay)).toEqual(firstBody);

    const identity = await readIdentityByEmail(email);
    expect(identity.authUsers).toHaveLength(1);
    expect(identity.roles).toHaveLength(1);
    expect(identity.teachers).toHaveLength(1);
  });

  it("idempotency key reuse with different body is rejected", async () => {
    const firstEmail = uniqueEmail("reuse-first");
    const secondEmail = uniqueEmail("reuse-second");
    const key = idem("reuse");
    const first = await callSignup(
      teacherSignup,
      "/api/v1/auth/teacher/signup",
      signupBody(firstEmail),
      { idempotencyKey: key },
    );
    expect(first.status).toBe(201);

    const second = await callSignup(
      teacherSignup,
      "/api/v1/auth/teacher/signup",
      signupBody(secondEmail),
      { idempotencyKey: key },
    );
    expectRateLimitHeaders(second);
    await expectError(second, 422, "IDEMPOTENCY_KEY_REUSED");
    expect((await readIdentityByEmail(secondEmail)).authUsers).toHaveLength(0);
  });

  it("matching in-flight idempotency key returns retryable 409", async () => {
    const email = uniqueEmail("in-flight");
    const key = idem("in-flight");
    const scope = "POST:/api/v1/auth/teacher/signup";
    await service.from("idempotency_keys").insert({
      scope,
      idempotency_key: key,
      request_hash: signupHash(signupBody(email)),
      status: "in_flight",
      expires_at: new Date(Date.now() + 60_000).toISOString(),
    });
    idempotencyRecords.push({ scope, key });

    const response = await callSignup(
      teacherSignup,
      "/api/v1/auth/teacher/signup",
      signupBody(email),
      { idempotencyKey: key },
    );
    expectRateLimitHeaders(response);
    await expectError(response, 409, "IDEMPOTENCY_IN_PROGRESS");
    expect(response.headers.get("Retry-After")).toBe("1");
    expect((await readIdentityByEmail(email)).authUsers).toHaveLength(0);
  });

  it("profile failure after auth creation compensates cleanly", async () => {
    const email = uniqueEmail("compensate");
    const failed = await callSignup(
      teacherSignup,
      "/api/v1/auth/teacher/signup",
      signupBody(email),
      { idempotencyKey: idem("compensate-fail"), testFault: "profile-create" },
    );
    const failedBody = await expectError(failed, 500, "PROFILE_CREATE_FAILED");
    expect(JSON.stringify(failedBody)).not.toContain(password);
    expectRateLimitHeaders(failed);
    expect(await readIdentityByEmail(email)).toMatchObject({
      authUsers: [],
      roles: [],
      teachers: [],
      students: [],
    });

    const retried = await callSignup(
      teacherSignup,
      "/api/v1/auth/teacher/signup",
      signupBody(email),
      { idempotencyKey: idem("compensate-retry") },
    );
    expect(retried.status).toBe(201);
  });

  it("unexpected signup helper errors return the standard internal error envelope", async () => {
    const email = uniqueEmail("internal-signup");
    const previousServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    try {
      const response = await callSignup(
        teacherSignup,
        "/api/v1/auth/teacher/signup",
        signupBody(email),
        {
          idempotencyKey: idem("internal-signup"),
          ip: "203.0.113.245",
        },
      );
      expectRateLimitHeaders(response);
      await expectError(response, 500, "INTERNAL_ERROR");
    } finally {
      process.env.SUPABASE_SERVICE_ROLE_KEY = previousServiceKey;
    }

    expect((await readIdentityByEmail(email)).authUsers).toHaveLength(0);
  });

  it("compensation pending writes an audit row for manual cleanup", async () => {
    const email = uniqueEmail("compensation-pending");
    const response = await callSignup(
      teacherSignup,
      "/api/v1/auth/teacher/signup",
      signupBody(email),
      {
        idempotencyKey: idem("compensation-pending"),
        testFault: "profile-create-compensation-pending",
      },
    );
    const errorBody = await expectError(response, 500, "COMPENSATION_PENDING");
    expectRateLimitHeaders(response);
    const requestId = (errorBody as { error: { request_id: string } }).error.request_id;

    const audit = await service
      .from("admin_audit_logs")
      .select("id, admin_user_id, action_type, metadata")
      .eq("action_type", "auth_signup_compensation_failed")
      .contains("metadata", { request_id: requestId });
    if (audit.error) throw audit.error;
    expect(audit.data).toEqual([
      expect.objectContaining({
        admin_user_id: null,
        action_type: "auth_signup_compensation_failed",
      }),
    ]);
    expect(JSON.stringify(audit.data)).not.toContain(password);
  });

  it("password reset does not enumerate accounts", async () => {
    const knownEmail = uniqueEmail("reset-known");
    const unknownEmail = uniqueEmail("reset-unknown");
    const signup = await callSignup(
      teacherSignup,
      "/api/v1/auth/teacher/signup",
      signupBody(knownEmail),
      { idempotencyKey: idem("reset-known") },
    );
    expect(signup.status).toBe(201);

    const known = await callPasswordReset({ email: knownEmail.toUpperCase() });
    const unknown = await callPasswordReset({ email: unknownEmail });
    expect(known.status).toBe(202);
    expect(unknown.status).toBe(202);
    expectStandardHeaders(known);
    expectStandardHeaders(unknown);
    expect(await json(known)).toEqual({ accepted: true });
    expect(await json(unknown)).toEqual({ accepted: true });

    const invalid = await callPasswordReset({ email: "not-an-email" });
    expectRateLimitHeaders(invalid);
    await expectError(invalid, 400, "VALIDATION_FAILED");
  });

  it("unexpected password reset helper errors return the standard internal error envelope", async () => {
    const previousAnonKey = process.env.SUPABASE_ANON_KEY;
    const previousPublicAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.SUPABASE_ANON_KEY;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    try {
      const response = await callPasswordReset(
        { email: uniqueEmail("internal-reset") },
        { ip: "198.51.100.245" },
      );
      expectRateLimitHeaders(response);
      await expectError(response, 500, "INTERNAL_ERROR");
    } finally {
      process.env.SUPABASE_ANON_KEY = previousAnonKey;
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = previousPublicAnonKey;
    }
  });

  it("signup rate limit returns 429 before creating the limited identity", async () => {
    const ip = "192.0.2.55";
    const emails = Array.from({ length: 6 }, (_, index) => uniqueEmail(`signup-rate-${index}`));
    let lastResponse: Response | undefined;

    for (const [index, email] of emails.entries()) {
      lastResponse = await callSignup(
        teacherSignup,
        "/api/v1/auth/teacher/signup",
        signupBody(email),
        { idempotencyKey: idem(`signup-rate-${index}`), ip },
      );
    }

    expect(lastResponse).toBeDefined();
    await expectError(lastResponse as Response, 429, "RATE_LIMIT_EXCEEDED");
    expectRateLimitHeaders(lastResponse as Response);
    expect(lastResponse?.headers.get("Retry-After")).toBeTruthy();
    expect((await readIdentityByEmail(emails[5] ?? "")).authUsers).toHaveLength(0);
  });

  it("rate limit returns standard 429 headers", async () => {
    const ip = "192.0.2.44";
    let lastResponse: Response | undefined;

    for (let attempt = 0; attempt < 6; attempt += 1) {
      lastResponse = await callPasswordReset({ email: uniqueEmail(`rate-${attempt}`) }, { ip });
    }

    expect(lastResponse).toBeDefined();
    await expectError(lastResponse as Response, 429, "RATE_LIMIT_EXCEEDED");
    expectRateLimitHeaders(lastResponse as Response);
    expect(lastResponse?.headers.get("Retry-After")).toBeTruthy();
  });
});
