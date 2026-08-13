import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

import type { Database } from "@bujhchi/db";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";

import { handleSetFeatureFlag } from "../src/lib/admin/feature-flags";
import { handleSetPlatformSettings } from "../src/lib/admin/platform-settings";
import { handleCreateAdminUser } from "../src/lib/admin/users";
import { handleListDeadLetters } from "../src/lib/admin/dead-letters";
import { handleDismissDeadLetter } from "../src/lib/admin/dead-letter-actions";
import {
  handleAdminOverview,
  handleAdminStudentLookup,
  handleAdminTeacherLookup,
} from "../src/lib/admin/mobile-reads";
import { signStepUpToken } from "../src/lib/api/step-up";

type Client = SupabaseClient<Database>;

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const password = "test-password-123";
const STEP_UP_SECRET = "block39-test-step-up-secret";

let service: Client;
let supabaseUrl: string;
let anonKey: string;

function ensureEnv(): void {
  if (
    process.env.SUPABASE_SERVICE_ROLE_KEY &&
    (process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
  ) {
    supabaseUrl = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
    anonKey = process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  } else {
    const raw = execFileSync("cmd.exe", ["/d", "/s", "/c", "pnpm exec supabase status -o json"], {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    const s = JSON.parse(raw.slice(raw.indexOf("{"))) as {
      API_URL: string;
      ANON_KEY: string;
      SERVICE_ROLE_KEY: string;
    };
    process.env.SUPABASE_URL = s.API_URL;
    process.env.NEXT_PUBLIC_SUPABASE_URL = s.API_URL;
    process.env.SUPABASE_ANON_KEY = s.ANON_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = s.ANON_KEY;
    process.env.SUPABASE_SERVICE_ROLE_KEY = s.SERVICE_ROLE_KEY;
    supabaseUrl = s.API_URL;
    anonKey = s.ANON_KEY;
  }
  process.env.ADMIN_STEP_UP_SECRET = STEP_UP_SECRET;
  // Subsequent admin creation is disabled unless explicitly enabled; the create
  // tests below exercise the enabled path.
  process.env.ADMIN_ALLOW_ADMIN_CREATION = "true";
}

function serviceClient(): Client {
  return createClient<Database>(supabaseUrl, process.env.SUPABASE_SERVICE_ROLE_KEY ?? "", {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function signIn(email: string, pw: string = password): Promise<string> {
  const anon = createClient<Database>(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const res = await anon.auth.signInWithPassword({ email, password: pw });
  if (res.error || !res.data.session?.access_token) {
    throw new Error(res.error?.message ?? "sign in failed");
  }
  return res.data.session.access_token;
}

interface Admin {
  adminUserId: string;
  accessToken: string;
}

async function createAdmin(): Promise<Admin> {
  const email = `block39-admin-${randomUUID().slice(0, 8)}@example.com`;
  const authUser = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (authUser.error || !authUser.data.user) throw new Error(authUser.error?.message ?? "admin auth");
  const userId = authUser.data.user.id;
  await service.from("auth_user_roles").insert({ auth_user_id: userId, role: "admin" });
  const admin = await service
    .from("admin_users")
    .insert({ auth_user_id: userId, full_name: "Block 39 Admin", email, status: "active" })
    .select("id")
    .single();
  if (admin.error || !admin.data) throw admin.error ?? new Error("admin insert");
  return { adminUserId: admin.data.id, accessToken: await signIn(email) };
}

async function createTeacher(): Promise<string> {
  const email = `block39-teacher-${randomUUID().slice(0, 8)}@example.com`;
  const authUser = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (authUser.error || !authUser.data.user) throw new Error(authUser.error?.message ?? "teacher auth");
  const rpc = await service.rpc("create_signup_identity", {
    p_auth_user_id: authUser.data.user.id,
    p_role: "teacher",
    p_full_name: "Block 39 Teacher",
    p_email: email,
  });
  if (rpc.error || !rpc.data?.[0]) throw rpc.error ?? new Error("teacher profile");
  return rpc.data[0].profile_id;
}

async function createStudent(): Promise<string> {
  const email = `block39-student-${randomUUID().slice(0, 8)}@example.com`;
  const authUser = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (authUser.error || !authUser.data.user) throw new Error(authUser.error?.message ?? "student auth");
  const rpc = await service.rpc("create_signup_identity", {
    p_auth_user_id: authUser.data.user.id,
    p_role: "student",
    p_full_name: "Block 39 Student",
    p_email: email,
  });
  if (rpc.error || !rpc.data?.[0]) throw rpc.error ?? new Error("student profile");
  return rpc.data[0].profile_id;
}

function validToken(admin: Admin): string {
  return signStepUpToken(admin.adminUserId, STEP_UP_SECRET);
}

function req(
  url: string,
  body: unknown,
  opts: { token?: string; stepUp?: string; key?: string } = {},
): Request {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.stepUp) headers["X-Step-Up-Token"] = opts.stepUp;
  if (opts.key) headers["Idempotency-Key"] = opts.key;
  return new Request(url, { method: "POST", headers, body: JSON.stringify(body) });
}

function getReq(url: string, opts: { token?: string } = {}): Request {
  const headers: Record<string, string> = {};
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  return new Request(url, { method: "GET", headers });
}

async function auditCount(action: string, targetId: string): Promise<number> {
  const rows = await service
    .from("admin_audit_logs")
    .select("id", { count: "exact", head: true })
    .eq("action_type", action)
    .eq("target_entity_id", targetId);
  return rows.count ?? 0;
}

beforeAll(() => {
  ensureEnv();
  service = serviceClient();
});

describe("POST /api/v1/admin/platform-settings", () => {
  it("changes the self-practice release gate and writes an audit row", async () => {
    const admin = await createAdmin();
    const auditBefore = await auditCount("self_practice_release_set", "00000000-0000-0000-0000-000000000001");
    const res = await handleSetPlatformSettings(
      req(
        "http://localhost/api/v1/admin/platform-settings",
        { self_practice_enabled: true },
        { token: admin.accessToken, stepUp: validToken(admin), key: randomUUID() },
      ),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ self_practice_enabled: true });

    const setting = await service
      .from("platform_settings")
      .select("self_practice_enabled")
      .eq("id", "00000000-0000-0000-0000-000000000001")
      .single();
    expect(setting.data?.self_practice_enabled).toBe(true);
    expect(await auditCount("self_practice_release_set", "00000000-0000-0000-0000-000000000001")).toBe(auditBefore + 1);
  });

  it("rejects a release-gate change without step-up", async () => {
    const admin = await createAdmin();
    const res = await handleSetPlatformSettings(
      req(
        "http://localhost/api/v1/admin/platform-settings",
        { self_practice_enabled: false },
        { token: admin.accessToken, key: randomUUID() },
      ),
    );
    expect(res.status).toBe(401);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("STEP_UP_REQUIRED");
  });
});

describe("GET /api/v1/admin mobile read endpoints", () => {
  it("returns overview attention counts for an active bearer admin", async () => {
    const admin = await createAdmin();
    await service.rpc("enqueue_grading_job_dead_letter", {
      p_message: {
        code: "SNAPSHOT_QUESTION_NOT_FOUND",
        run_id: randomUUID(),
        answer_upload_id: randomUUID(),
        correlation_id: "corr-overview",
      },
    });

    const res = await handleAdminOverview(
      getReq("http://localhost/api/v1/admin/overview", { token: admin.accessToken }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      fulfillments_needing_attention: unknown[];
      dead_letter_count: number;
    };
    expect(Array.isArray(body.fulfillments_needing_attention)).toBe(true);
    expect(typeof body.dead_letter_count).toBe("number");
    expect(JSON.stringify(body)).not.toContain("mark_scheme");
  });

  it("rejects overview reads for a non-admin caller", async () => {
    const teacherId = await createTeacher();
    const teacherEmail = (await service.from("teachers").select("email").eq("id", teacherId).single()).data!.email;
    const teacherToken = await signIn(teacherEmail);

    const res = await handleAdminOverview(
      getReq("http://localhost/api/v1/admin/overview", { token: teacherToken }),
    );
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("FORBIDDEN");
  });

  it("returns teacher lookup rows for an active bearer admin", async () => {
    const admin = await createAdmin();
    const teacherId = await createTeacher();
    const teacher = await service.from("teachers").select("email").eq("id", teacherId).single();
    const now = Date.now();
    await service.from("teacher_plan_periods").insert({
      teacher_id: teacherId,
      started_at: new Date(now - 60_000).toISOString(),
      expires_at: new Date(now + 30 * 24 * 60 * 60 * 1000).toISOString(),
      status: "active",
      included_credits_granted: 0,
    });
    await service.from("credit_lots").insert({
      teacher_id: teacherId,
      origin: "admin_granted",
      granted_amount: 25,
      remaining_amount: 25,
      status: "active",
      expires_at: new Date(now + 30 * 24 * 60 * 60 * 1000).toISOString(),
      purchase_order_id: null,
    });

    const res = await handleAdminTeacherLookup(
      getReq(`http://localhost/api/v1/admin/teachers?query=${encodeURIComponent(teacher.data!.email)}`, {
        token: admin.accessToken,
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { teachers: Array<Record<string, unknown>> };
    expect(body.teachers).toHaveLength(1);
    expect(body.teachers[0]).toMatchObject({
      id: teacherId,
      email: teacher.data!.email,
      plan_status: "active",
      spendable_balance: 25,
      admin_credit_balance: 25,
    });

    const empty = await handleAdminTeacherLookup(
      getReq("http://localhost/api/v1/admin/teachers?query=", { token: admin.accessToken }),
    );
    expect(((await empty.json()) as { teachers: unknown[] }).teachers).toEqual([]);
  });

  it("rejects teacher lookup reads for a non-admin caller", async () => {
    const teacherId = await createTeacher();
    const teacherEmail = (await service.from("teachers").select("email").eq("id", teacherId).single()).data!.email;
    const teacherToken = await signIn(teacherEmail);

    const res = await handleAdminTeacherLookup(
      getReq(`http://localhost/api/v1/admin/teachers?query=${encodeURIComponent(teacherEmail)}`, {
        token: teacherToken,
      }),
    );
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("FORBIDDEN");
  });

  it("returns student lookup rows for an active bearer admin", async () => {
    const admin = await createAdmin();
    const studentId = await createStudent();
    const student = await service.from("students").select("email").eq("id", studentId).single();
    const now = Date.now();
    await service.from("students").update({ has_used_trial: true }).eq("id", studentId);
    await service.from("paper_packs").insert({
      id: randomUUID(),
      student_id: studentId,
      papers_purchased: 3,
      papers_remaining: 2,
      status: "active",
      purchase_order_id: null,
      purchased_at: new Date(now).toISOString(),
      expires_at: new Date(now + 30 * 24 * 60 * 60 * 1000).toISOString(),
    });

    const res = await handleAdminStudentLookup(
      getReq(`http://localhost/api/v1/admin/students?query=${encodeURIComponent(student.data!.email)}`, {
        token: admin.accessToken,
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { students: Array<Record<string, unknown>> };
    expect(body.students).toHaveLength(1);
    expect(body.students[0]).toMatchObject({
      id: studentId,
      email: student.data!.email,
      has_used_trial: true,
      active_papers_remaining: 2,
    });
    expect((body.students[0]?.active_paper_packs as unknown[])).toHaveLength(1);

    const empty = await handleAdminStudentLookup(
      getReq("http://localhost/api/v1/admin/students?query=", { token: admin.accessToken }),
    );
    expect(((await empty.json()) as { students: unknown[] }).students).toEqual([]);
  });

  it("rejects student lookup reads for a non-admin caller", async () => {
    const teacherId = await createTeacher();
    const teacherEmail = (await service.from("teachers").select("email").eq("id", teacherId).single()).data!.email;
    const teacherToken = await signIn(teacherEmail);

    const res = await handleAdminStudentLookup(
      getReq("http://localhost/api/v1/admin/students?query=student@example.com", {
        token: teacherToken,
      }),
    );
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("FORBIDDEN");
  });
});

describe("POST /api/v1/admin/feature-flags", () => {
  it("toggles real_grading on then off and audits each change", async () => {
    const admin = await createAdmin();
    const teacherId = await createTeacher();

    const on = await handleSetFeatureFlag(
      req(
        "http://localhost/api/v1/admin/feature-flags",
        { teacher_id: teacherId, flag_key: "real_grading", enabled: true },
        { token: admin.accessToken, stepUp: validToken(admin), key: randomUUID() },
      ),
    );
    expect(on.status).toBe(200);
    expect(((await on.json()) as { enabled: boolean }).enabled).toBe(true);

    const flag = await service
      .from("teacher_feature_flags")
      .select("enabled, updated_by_admin_user_id")
      .eq("teacher_id", teacherId)
      .eq("flag_key", "real_grading")
      .single();
    expect(flag.data?.enabled).toBe(true);
    expect(flag.data?.updated_by_admin_user_id).toBe(admin.adminUserId);

    const off = await handleSetFeatureFlag(
      req(
        "http://localhost/api/v1/admin/feature-flags",
        { teacher_id: teacherId, flag_key: "real_grading", enabled: false },
        { token: admin.accessToken, stepUp: validToken(admin), key: randomUUID() },
      ),
    );
    expect(((await off.json()) as { enabled: boolean }).enabled).toBe(false);
    expect(await auditCount("feature_flag_set", teacherId)).toBe(2);
  });

  it("rejects without a step-up token", async () => {
    const admin = await createAdmin();
    const teacherId = await createTeacher();
    const res = await handleSetFeatureFlag(
      req(
        "http://localhost/api/v1/admin/feature-flags",
        { teacher_id: teacherId, flag_key: "real_grading", enabled: true },
        { token: admin.accessToken, key: randomUUID() },
      ),
    );
    expect(res.status).toBe(401);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("STEP_UP_REQUIRED");
  });

  it("returns 404 for an unknown teacher", async () => {
    const admin = await createAdmin();
    const res = await handleSetFeatureFlag(
      req(
        "http://localhost/api/v1/admin/feature-flags",
        { teacher_id: randomUUID(), flag_key: "real_grading", enabled: true },
        { token: admin.accessToken, stepUp: validToken(admin), key: randomUUID() },
      ),
    );
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("TEACHER_NOT_FOUND");
  });
});

describe("POST /api/v1/admin/users", () => {
  it("creates a second admin who can sign in, and audits it", async () => {
    const admin = await createAdmin();
    const newEmail = `block39-new-admin-${randomUUID().slice(0, 8)}@example.com`;
    const res = await handleCreateAdminUser(
      req(
        "http://localhost/api/v1/admin/users",
        { email: newEmail, password: "new-admin-pass-123", full_name: "Second Admin" },
        { token: admin.accessToken, stepUp: validToken(admin), key: randomUUID() },
      ),
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as { admin_user_id: string };
    expect(typeof body.admin_user_id).toBe("string");

    const role = await service
      .from("auth_user_roles")
      .select("role")
      .eq("auth_user_id", (await service.from("admin_users").select("auth_user_id").eq("id", body.admin_user_id).single()).data!.auth_user_id)
      .single();
    expect(role.data?.role).toBe("admin");
    expect(await auditCount("admin_user_create", body.admin_user_id)).toBe(1);

    // The new admin can authenticate with the password they were created with.
    const token = await signIn(newEmail, "new-admin-pass-123");
    expect(typeof token).toBe("string");
  });

  it("returns 409 for a duplicate email", async () => {
    const admin = await createAdmin();
    const email = `block39-dupe-${randomUUID().slice(0, 8)}@example.com`;
    const first = await handleCreateAdminUser(
      req(
        "http://localhost/api/v1/admin/users",
        { email, password: "new-admin-pass-123", full_name: "Dupe" },
        { token: admin.accessToken, stepUp: validToken(admin), key: randomUUID() },
      ),
    );
    expect(first.status).toBe(201);
    const second = await handleCreateAdminUser(
      req(
        "http://localhost/api/v1/admin/users",
        { email, password: "new-admin-pass-123", full_name: "Dupe" },
        { token: admin.accessToken, stepUp: validToken(admin), key: randomUUID() },
      ),
    );
    expect(second.status).toBe(409);
    expect(((await second.json()) as { error: { code: string } }).error.code).toBe("ADMIN_EMAIL_TAKEN");
  });

  it("rejects without a step-up token", async () => {
    const admin = await createAdmin();
    const res = await handleCreateAdminUser(
      req(
        "http://localhost/api/v1/admin/users",
        { email: `x-${randomUUID().slice(0, 8)}@example.com`, password: "new-admin-pass-123", full_name: "X" },
        { token: admin.accessToken, key: randomUUID() },
      ),
    );
    expect(res.status).toBe(401);
  });

  it("fails closed when admin creation is disabled", async () => {
    const admin = await createAdmin();
    delete process.env.ADMIN_ALLOW_ADMIN_CREATION;
    try {
      const res = await handleCreateAdminUser(
        req(
          "http://localhost/api/v1/admin/users",
          { email: `x-${randomUUID().slice(0, 8)}@example.com`, password: "new-admin-pass-123", full_name: "X" },
          { token: admin.accessToken, stepUp: validToken(admin), key: randomUUID() },
        ),
      );
      expect(res.status).toBe(403);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe("ADMIN_CREATION_DISABLED");
    } finally {
      process.env.ADMIN_ALLOW_ADMIN_CREATION = "true";
    }
  });
});

describe("POST /api/v1/admin/dead-letters/:msg_id/dismiss", () => {
  it("lists dead-letter messages for an active bearer admin", async () => {
    const admin = await createAdmin();
    const answerUploadId = randomUUID();
    const runId = randomUUID();
    await service.rpc("enqueue_grading_job_dead_letter", {
      p_message: {
        code: "SNAPSHOT_QUESTION_NOT_FOUND",
        run_id: runId,
        answer_upload_id: answerUploadId,
        correlation_id: "corr-list",
      },
    });

    const res = await handleListDeadLetters(
      new Request("http://localhost/api/v1/admin/dead-letters?limit=10", {
        headers: { Authorization: `Bearer ${admin.accessToken}` },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { jobs: Array<Record<string, unknown>> };
    const listed = body.jobs.find((job) => job.answer_upload_id === answerUploadId);
    expect(listed).toMatchObject({
      code: "SNAPSHOT_QUESTION_NOT_FOUND",
      run_id: runId,
      answer_upload_id: answerUploadId,
      correlation_id: "corr-list",
    });
    expect(JSON.stringify(body)).not.toContain("mark_scheme");
    expect(JSON.stringify(body)).not.toContain("feedback_teacher");
  });

  it("dismisses a dead-letter message and audits it", async () => {
    const admin = await createAdmin();
    const answerUploadId = randomUUID();
    await service.rpc("enqueue_grading_job_dead_letter", {
      p_message: { code: "SNAPSHOT_QUESTION_NOT_FOUND", run_id: randomUUID(), answer_upload_id: answerUploadId },
    });
    const list = await service.rpc("admin_list_dead_letter_grading_jobs", { p_limit: 50 });
    const job = (list.data ?? []).find((j) => j.answer_upload_id === answerUploadId);
    expect(job).toBeTruthy();

    const res = await handleDismissDeadLetter(
      req(
        `http://localhost/api/v1/admin/dead-letters/${job!.msg_id}/dismiss`,
        { reason: "duplicate failure" },
        { token: admin.accessToken, stepUp: validToken(admin), key: randomUUID() },
      ),
      String(job!.msg_id),
    );
    expect(res.status).toBe(200);
    expect(((await res.json()) as { dismissed: boolean }).dismissed).toBe(true);

    const after = await service.rpc("admin_list_dead_letter_grading_jobs", { p_limit: 50 });
    expect((after.data ?? []).some((j) => j.msg_id === job!.msg_id)).toBe(false);
    expect(await auditCount("grading_dead_letter_dismiss", answerUploadId)).toBe(1);
  });

  it("returns 404 for an unknown msg_id", async () => {
    const admin = await createAdmin();
    const res = await handleDismissDeadLetter(
      req(
        "http://localhost/api/v1/admin/dead-letters/999999999/dismiss",
        { reason: "x" },
        { token: admin.accessToken, stepUp: validToken(admin), key: randomUUID() },
      ),
      "999999999",
    );
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("DEAD_LETTER_NOT_FOUND");
  });

  it("rejects a non-admin caller", async () => {
    const teacherId = await createTeacher();
    const teacherEmail = (await service.from("teachers").select("email").eq("id", teacherId).single()).data!.email;
    const teacherToken = await signIn(teacherEmail);
    const admin = await createAdmin();
    const res = await handleDismissDeadLetter(
      req(
        "http://localhost/api/v1/admin/dead-letters/1/dismiss",
        { reason: "x" },
        { token: teacherToken, stepUp: validToken(admin), key: randomUUID() },
      ),
      "1",
    );
    expect([401, 403]).toContain(res.status);
  });
});
