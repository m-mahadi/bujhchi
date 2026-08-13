import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

import type { Database, Json } from "@bujhchi/db";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { handleAdminStepUp } from "../src/lib/admin/step-up";
import { handleCreateCreditGrant } from "../src/lib/admin/credit-grants";
import { handleCreatePaperPackGrant } from "../src/lib/admin/paper-pack-grants";
import { handleCreatePlanGrant } from "../src/lib/admin/plan-grants";
import { handleCreateTrialReset } from "../src/lib/admin/trial-resets";
import { handleCreateRefund } from "../src/lib/admin/refunds";
import { signStepUpToken } from "../src/lib/api/step-up";

type Client = SupabaseClient<Database>;

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const password = "test-password-123";
const STEP_UP_SECRET = "block35-test-step-up-secret";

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
}

function serviceClient(): Client {
  return createClient<Database>(supabaseUrl, process.env.SUPABASE_SERVICE_ROLE_KEY ?? "", {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function signIn(email: string): Promise<string> {
  const anon = createClient<Database>(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const res = await anon.auth.signInWithPassword({ email, password });
  if (res.error || !res.data.session?.access_token) {
    throw new Error(res.error?.message ?? "sign in failed");
  }
  return res.data.session.access_token;
}

interface Admin {
  adminUserId: string;
  userId: string;
  email: string;
  accessToken: string;
}

async function createAdmin(): Promise<Admin> {
  const email = `block35-admin-${randomUUID().slice(0, 8)}@example.com`;
  const authUser = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (authUser.error || !authUser.data.user) throw new Error(authUser.error?.message ?? "admin auth");
  const userId = authUser.data.user.id;
  const role = await service.from("auth_user_roles").insert({ auth_user_id: userId, role: "admin" });
  if (role.error) throw role.error;
  const admin = await service
    .from("admin_users")
    .insert({ auth_user_id: userId, full_name: "Block 35 Admin", email, status: "active" })
    .select("id")
    .single();
  if (admin.error || !admin.data) throw admin.error ?? new Error("admin insert");
  return { adminUserId: admin.data.id, userId, email, accessToken: await signIn(email) };
}

interface Teacher {
  teacherId: string;
  userId: string;
}

async function createTeacher(): Promise<Teacher> {
  const email = `block35-teacher-${randomUUID().slice(0, 8)}@example.com`;
  const authUser = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (authUser.error || !authUser.data.user) throw new Error(authUser.error?.message ?? "teacher auth");
  const rpc = await service.rpc("create_signup_identity", {
    p_auth_user_id: authUser.data.user.id,
    p_role: "teacher",
    p_full_name: "Block 35 Teacher",
    p_email: email,
  });
  if (rpc.error || !rpc.data?.[0]) throw rpc.error ?? new Error("teacher profile");
  return { teacherId: rpc.data[0].profile_id, userId: authUser.data.user.id };
}

async function createStudent(): Promise<string> {
  const email = `paper-grant-student-${randomUUID().slice(0, 8)}@example.com`;
  const authUser = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (authUser.error || !authUser.data.user) throw new Error(authUser.error?.message ?? "student auth");
  const rpc = await service.rpc("create_signup_identity", {
    p_auth_user_id: authUser.data.user.id,
    p_role: "student",
    p_full_name: "Paper Grant Student",
    p_email: email,
  });
  if (rpc.error || !rpc.data?.[0]) throw rpc.error ?? new Error("student profile");
  return rpc.data[0].profile_id;
}

async function activatePlanNoLot(teacherId: string): Promise<void> {
  const now = Date.now();
  const plan = await service.from("teacher_plan_periods").insert({
    teacher_id: teacherId,
    started_at: new Date(now - 60_000).toISOString(),
    expires_at: new Date(now + 30 * 24 * 60 * 60 * 1000).toISOString(),
    status: "active",
    included_credits_granted: 0,
  });
  if (plan.error) throw plan.error;
}

/** Seeds a paid topup order + succeeded attempt + credit lot + fulfillment (as Block 33 would). */
async function seedPaidTopupOrder(
  teacher: Teacher,
  granted: number,
  remaining: number,
): Promise<{ orderId: string; lotId: string }> {
  const order = await service
    .from("purchase_orders")
    .insert({
      beneficiary_auth_user_id: teacher.userId,
      beneficiary_type: "teacher",
      teacher_id: teacher.teacherId,
      purchase_type: "teacher_topup",
      item_snapshot: { product_type: "topup_500", granted_credits: granted, validity_days: 90 } as unknown as Json,
      amount_paisa: 100_000,
      currency: "BDT",
      status: "pending",
    })
    .select("id")
    .single();
  if (order.error || !order.data) throw order.error ?? new Error("order");
  const orderId = order.data.id;

  const attempt = await service
    .from("payment_attempts")
    .insert({
      purchase_order_id: orderId,
      provider: "sslcommerz",
      status: "succeeded",
      amount_paisa: 100_000,
      completed_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (attempt.error || !attempt.data) throw attempt.error ?? new Error("attempt");

  const lot = await service
    .from("credit_lots")
    .insert({
      teacher_id: teacher.teacherId,
      origin: "topup",
      granted_amount: granted,
      remaining_amount: remaining,
      expires_at: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString(),
      purchase_order_id: orderId,
      status: "active",
    })
    .select("id")
    .single();
  if (lot.error || !lot.data) throw lot.error ?? new Error("lot");
  const lotId = lot.data.id;

  // The order must be 'paid' BEFORE the fulfillment row is inserted (migration 013
  // fulfillment-matching trigger). Service role is allowed to set 'paid'.
  const paid = await service
    .from("purchase_orders")
    .update({ status: "paid", paid_at: new Date().toISOString(), paid_payment_attempt_id: attempt.data.id })
    .eq("id", orderId);
  if (paid.error) throw paid.error;

  const fulfillment = await service.from("fulfillments").insert({
    purchase_order_id: orderId,
    source_payment_attempt_id: attempt.data.id,
    fulfillment_type: "credit_lot",
    credit_lot_id: lotId,
    status: "fulfilled",
    fulfilled_at: new Date().toISOString(),
  });
  if (fulfillment.error) throw fulfillment.error;

  return { orderId, lotId };
}

function validToken(admin: Admin): string {
  return signStepUpToken(admin.adminUserId, STEP_UP_SECRET);
}

function grantRequest(
  body: unknown,
  opts: { token?: string; stepUp?: string; key?: string } = {},
): Request {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.stepUp) headers["X-Step-Up-Token"] = opts.stepUp;
  if (opts.key) headers["Idempotency-Key"] = opts.key;
  return new Request("http://localhost/api/v1/admin/credit-grants", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

function refundRequest(
  body: unknown,
  opts: { token?: string; stepUp?: string; key?: string } = {},
): Request {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.stepUp) headers["X-Step-Up-Token"] = opts.stepUp;
  if (opts.key) headers["Idempotency-Key"] = opts.key;
  return new Request("http://localhost/api/v1/admin/refunds", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

function paperPackRequest(
  body: unknown,
  opts: { token?: string; stepUp?: string; key?: string } = {},
): Request {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.stepUp) headers["X-Step-Up-Token"] = opts.stepUp;
  if (opts.key) headers["Idempotency-Key"] = opts.key;
  return new Request("http://localhost/api/v1/admin/paper-pack-grants", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

function adminRequest(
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

async function auditCount(targetId: string, action: string): Promise<number> {
  const rows = await service
    .from("admin_audit_logs")
    .select("id", { count: "exact", head: true })
    .eq("target_entity_id", targetId)
    .eq("action_type", action);
  return rows.count ?? 0;
}

async function clawbackRows(teacherId: string): Promise<{ delta_amount: number }[]> {
  const rows = await service
    .from("credit_transactions")
    .select("delta_amount")
    .eq("teacher_id", teacherId)
    .eq("transaction_type", "clawback");
  return rows.data ?? [];
}

beforeAll(() => {
  ensureEnv();
  service = serviceClient();
});

afterAll(() => {
  // Append-only ledgers; rely on db reset for isolation.
});

describe("POST /api/v1/admin/credit-grants", () => {
  it("grants credits with a valid step-up token and writes an audit row", async () => {
    const admin = await createAdmin();
    const teacher = await createTeacher();
    await activatePlanNoLot(teacher.teacherId);

    const res = await handleCreateCreditGrant(
      grantRequest(
        { teacher_id: teacher.teacherId, amount: 500, reason: "beta goodwill" },
        { token: admin.accessToken, stepUp: validToken(admin), key: randomUUID() },
      ),
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as { granted_amount: number; balance_after: number; credit_lot_id: string };
    expect(body.granted_amount).toBe(500);
    expect(body.balance_after).toBe(500);
    expect(typeof body.credit_lot_id).toBe("string");
    expect(await auditCount(teacher.teacherId, "credit_grant")).toBe(1);
  });

  it("rejects a grant with no step-up token", async () => {
    const admin = await createAdmin();
    const teacher = await createTeacher();
    const res = await handleCreateCreditGrant(
      grantRequest(
        { teacher_id: teacher.teacherId, amount: 100, reason: "x" },
        { token: admin.accessToken, key: randomUUID() },
      ),
    );
    expect(res.status).toBe(401);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("STEP_UP_REQUIRED");
  });

  it("rejects a grant with an expired step-up token", async () => {
    const admin = await createAdmin();
    const teacher = await createTeacher();
    const expired = signStepUpToken(admin.adminUserId, STEP_UP_SECRET, Date.now() - 10 * 60_000, 5 * 60_000);
    const res = await handleCreateCreditGrant(
      grantRequest(
        { teacher_id: teacher.teacherId, amount: 100, reason: "x" },
        { token: admin.accessToken, stepUp: expired, key: randomUUID() },
      ),
    );
    expect(res.status).toBe(401);
  });

  it("rejects a step-up token minted for a different admin", async () => {
    const adminA = await createAdmin();
    const adminB = await createAdmin();
    const teacher = await createTeacher();
    const res = await handleCreateCreditGrant(
      grantRequest(
        { teacher_id: teacher.teacherId, amount: 100, reason: "x" },
        { token: adminA.accessToken, stepUp: validToken(adminB), key: randomUUID() },
      ),
    );
    expect(res.status).toBe(401);
  });

  it("rejects a non-admin caller", async () => {
    const teacher = await createTeacher();
    const teacherToken = await signIn(
      (await service.from("teachers").select("email").eq("id", teacher.teacherId).single()).data!.email,
    );
    const admin = await createAdmin();
    const res = await handleCreateCreditGrant(
      grantRequest(
        { teacher_id: teacher.teacherId, amount: 100, reason: "x" },
        { token: teacherToken, stepUp: validToken(admin), key: randomUUID() },
      ),
    );
    expect([401, 403]).toContain(res.status);
  });

  it("is idempotent on a repeated key", async () => {
    const admin = await createAdmin();
    const teacher = await createTeacher();
    await activatePlanNoLot(teacher.teacherId);
    const key = randomUUID();
    const token = validToken(admin);
    const first = await handleCreateCreditGrant(
      grantRequest({ teacher_id: teacher.teacherId, amount: 300, reason: "x" }, { token: admin.accessToken, stepUp: token, key }),
    );
    const second = await handleCreateCreditGrant(
      grantRequest({ teacher_id: teacher.teacherId, amount: 300, reason: "x" }, { token: admin.accessToken, stepUp: token, key }),
    );
    const a = (await first.json()) as { credit_lot_id: string };
    const b = (await second.json()) as { credit_lot_id: string };
    expect(b.credit_lot_id).toBe(a.credit_lot_id);
    const lots = await service
      .from("credit_lots")
      .select("id", { count: "exact", head: true })
      .eq("teacher_id", teacher.teacherId)
      .eq("origin", "admin_granted");
    expect(lots.count).toBe(1);
  });
});

describe("POST /api/v1/admin/refunds", () => {
  it("refunds an unspent lot: balance 0, lot preserved + revoked, clawback recorded", async () => {
    const admin = await createAdmin();
    const teacher = await createTeacher();
    const { orderId, lotId } = await seedPaidTopupOrder(teacher, 500, 500);

    const res = await handleCreateRefund(
      refundRequest(
        { purchase_order_id: orderId, reason: "duplicate charge" },
        { token: admin.accessToken, stepUp: validToken(admin), key: randomUUID() },
      ),
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as { balance_before: number; balance_after: number; clawback_amount: number };
    expect(body.balance_before).toBe(500);
    expect(body.balance_after).toBe(0);

    const lot = await service.from("credit_lots").select("remaining_amount, status").eq("id", lotId).single();
    expect(lot.data?.remaining_amount).toBe(500); // preserved, never zeroed
    expect(lot.data?.status).toBe("revoked");

    const cbs = await clawbackRows(teacher.teacherId);
    expect(cbs.length).toBe(1);
    expect(cbs[0]?.delta_amount).toBe(-500);

    const order = await service.from("purchase_orders").select("status").eq("id", orderId).single();
    expect(order.data?.status).toBe("refunded");
    expect(await auditCount(orderId, "refund")).toBe(1);
    const audit = await service
      .from("admin_audit_logs")
      .select("metadata")
      .eq("target_entity_id", orderId)
      .eq("action_type", "refund")
      .single();
    expect((audit.data?.metadata as { credit_lot_id?: string; reason?: string })?.credit_lot_id).toBe(lotId);
    expect((audit.data?.metadata as { credit_lot_id?: string; reason?: string })?.reason).toBe("duplicate charge");
  });

  it("refunds a partially-spent lot: balance goes negative, nothing deleted", async () => {
    const admin = await createAdmin();
    const teacher = await createTeacher();
    const { orderId, lotId } = await seedPaidTopupOrder(teacher, 500, 250); // 250 already spent

    const res = await handleCreateRefund(
      refundRequest(
        { purchase_order_id: orderId, reason: "goodwill refund" },
        { token: admin.accessToken, stepUp: validToken(admin), key: randomUUID() },
      ),
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as { balance_before: number; balance_after: number; clawback_amount: number };
    expect(body.balance_before).toBe(250);
    expect(body.balance_after).toBe(-250);

    const lot = await service.from("credit_lots").select("remaining_amount, status").eq("id", lotId).single();
    expect(lot.data?.remaining_amount).toBe(250); // not zeroed
    const cbs = await clawbackRows(teacher.teacherId);
    expect(cbs[0]?.delta_amount).toBe(-500);
  });

  it("rejects a refund with no step-up token", async () => {
    const admin = await createAdmin();
    const teacher = await createTeacher();
    const { orderId } = await seedPaidTopupOrder(teacher, 500, 500);
    const res = await handleCreateRefund(
      refundRequest({ purchase_order_id: orderId, reason: "x" }, { token: admin.accessToken, key: randomUUID() }),
    );
    expect(res.status).toBe(401);
    const order = await service.from("purchase_orders").select("status").eq("id", orderId).single();
    expect(order.data?.status).toBe("paid"); // unchanged
  });

  it("returns 404 for an unknown order and 409 for a non-paid order", async () => {
    const admin = await createAdmin();
    const teacher = await createTeacher();
    const missing = await handleCreateRefund(
      refundRequest({ purchase_order_id: randomUUID(), reason: "x" }, { token: admin.accessToken, stepUp: validToken(admin), key: randomUUID() }),
    );
    expect(missing.status).toBe(404);

    const pending = await service
      .from("purchase_orders")
      .insert({
        beneficiary_auth_user_id: teacher.userId,
        beneficiary_type: "teacher",
        teacher_id: teacher.teacherId,
        purchase_type: "teacher_topup",
        item_snapshot: {} as unknown as Json,
        amount_paisa: 100_000,
        currency: "BDT",
        status: "pending",
      })
      .select("id")
      .single();
    const notRefundable = await handleCreateRefund(
      refundRequest({ purchase_order_id: pending.data!.id, reason: "x" }, { token: admin.accessToken, stepUp: validToken(admin), key: randomUUID() }),
    );
    expect(notRefundable.status).toBe(409);
  });
});

describe("POST /api/v1/admin/paper-pack-grants", () => {
  it("grants papers with a valid step-up token and writes an audit row", async () => {
    const admin = await createAdmin();
    const studentId = await createStudent();

    const res = await handleCreatePaperPackGrant(
      paperPackRequest(
        { student_id: studentId, papers: 10, reason: "free beta grant" },
        { token: admin.accessToken, stepUp: validToken(admin), key: randomUUID() },
      ),
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      paper_pack_id: string;
      papers_granted: number;
      active_papers_remaining_after: number;
      audit_log_id: string;
    };
    expect(body.papers_granted).toBe(10);
    expect(body.active_papers_remaining_after).toBe(10);
    expect(typeof body.paper_pack_id).toBe("string");

    const pack = await service
      .from("paper_packs")
      .select("papers_purchased, papers_remaining, status, purchase_order_id")
      .eq("id", body.paper_pack_id)
      .single();
    expect(pack.data?.papers_purchased).toBe(10);
    expect(pack.data?.papers_remaining).toBe(10);
    expect(pack.data?.status).toBe("active");
    expect(pack.data?.purchase_order_id).toBeNull();
    expect(await auditCount(studentId, "paper_pack_grant")).toBe(1);
  });

  it("rejects a grant with no step-up token", async () => {
    const admin = await createAdmin();
    const studentId = await createStudent();
    const res = await handleCreatePaperPackGrant(
      paperPackRequest(
        { student_id: studentId, papers: 10, reason: "x" },
        { token: admin.accessToken, key: randomUUID() },
      ),
    );
    expect(res.status).toBe(401);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("STEP_UP_REQUIRED");
  });

  it("returns 404 for an unknown student", async () => {
    const admin = await createAdmin();
    const res = await handleCreatePaperPackGrant(
      paperPackRequest(
        { student_id: randomUUID(), papers: 10, reason: "x" },
        { token: admin.accessToken, stepUp: validToken(admin), key: randomUUID() },
      ),
    );
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("STUDENT_NOT_FOUND");
  });

  it("rejects more than the max grantable papers", async () => {
    const admin = await createAdmin();
    const studentId = await createStudent();
    const res = await handleCreatePaperPackGrant(
      paperPackRequest(
        { student_id: studentId, papers: 51, reason: "x" },
        { token: admin.accessToken, stepUp: validToken(admin), key: randomUUID() },
      ),
    );
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("VALIDATION_FAILED");
  });

  it("is idempotent on a repeated key (no second pack)", async () => {
    const admin = await createAdmin();
    const studentId = await createStudent();
    const key = randomUUID();
    const token = validToken(admin);
    const first = await handleCreatePaperPackGrant(
      paperPackRequest({ student_id: studentId, papers: 10, reason: "x" }, { token: admin.accessToken, stepUp: token, key }),
    );
    const second = await handleCreatePaperPackGrant(
      paperPackRequest({ student_id: studentId, papers: 10, reason: "x" }, { token: admin.accessToken, stepUp: token, key }),
    );
    const a = (await first.json()) as { paper_pack_id: string };
    const b = (await second.json()) as { paper_pack_id: string };
    expect(b.paper_pack_id).toBe(a.paper_pack_id);
    const packs = await service
      .from("paper_packs")
      .select("id", { count: "exact", head: true })
      .eq("student_id", studentId);
    expect(packs.count).toBe(1);
  });
});

describe("POST /api/v1/admin/plan-grants", () => {
  it("grants active plan access (no credit lot) and audits it", async () => {
    const admin = await createAdmin();
    const teacher = await createTeacher();

    const res = await handleCreatePlanGrant(
      adminRequest(
        "http://localhost/api/v1/admin/plan-grants",
        { teacher_id: teacher.teacherId, validity_days: 30, reason: "beta access" },
        { token: admin.accessToken, stepUp: validToken(admin), key: randomUUID() },
      ),
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as { plan_period_id: string; expires_at: string };
    expect(typeof body.plan_period_id).toBe("string");

    const plan = await service
      .from("teacher_plan_periods")
      .select("status, included_credits_granted, purchase_order_id")
      .eq("id", body.plan_period_id)
      .single();
    expect(plan.data?.status).toBe("active");
    expect(plan.data?.included_credits_granted).toBe(0);
    expect(plan.data?.purchase_order_id).toBeNull();

    // Access-only grant must not create a credit lot.
    const lots = await service
      .from("credit_lots")
      .select("id", { count: "exact", head: true })
      .eq("teacher_id", teacher.teacherId);
    expect(lots.count).toBe(0);
    expect(await auditCount(teacher.teacherId, "plan_access_grant")).toBe(1);
  });

  it("rejects without a step-up token", async () => {
    const admin = await createAdmin();
    const teacher = await createTeacher();
    const res = await handleCreatePlanGrant(
      adminRequest(
        "http://localhost/api/v1/admin/plan-grants",
        { teacher_id: teacher.teacherId, reason: "x" },
        { token: admin.accessToken, key: randomUUID() },
      ),
    );
    expect(res.status).toBe(401);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("STEP_UP_REQUIRED");
  });

  it("returns 404 for an unknown teacher", async () => {
    const admin = await createAdmin();
    const res = await handleCreatePlanGrant(
      adminRequest(
        "http://localhost/api/v1/admin/plan-grants",
        { teacher_id: randomUUID(), reason: "x" },
        { token: admin.accessToken, stepUp: validToken(admin), key: randomUUID() },
      ),
    );
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("TEACHER_NOT_FOUND");
  });

  it("is idempotent on a repeated key (no second plan period)", async () => {
    const admin = await createAdmin();
    const teacher = await createTeacher();
    const key = randomUUID();
    const token = validToken(admin);
    const first = await handleCreatePlanGrant(
      adminRequest("http://localhost/api/v1/admin/plan-grants", { teacher_id: teacher.teacherId, reason: "x" }, { token: admin.accessToken, stepUp: token, key }),
    );
    const second = await handleCreatePlanGrant(
      adminRequest("http://localhost/api/v1/admin/plan-grants", { teacher_id: teacher.teacherId, reason: "x" }, { token: admin.accessToken, stepUp: token, key }),
    );
    const a = (await first.json()) as { plan_period_id: string };
    const b = (await second.json()) as { plan_period_id: string };
    expect(b.plan_period_id).toBe(a.plan_period_id);
    const plans = await service
      .from("teacher_plan_periods")
      .select("id", { count: "exact", head: true })
      .eq("teacher_id", teacher.teacherId);
    expect(plans.count).toBe(1);
  });
});

describe("POST /api/v1/admin/trial-resets", () => {
  it("resets a used trial and audits it", async () => {
    const admin = await createAdmin();
    const studentId = await createStudent();
    await service.from("students").update({ has_used_trial: true }).eq("id", studentId);

    const res = await handleCreateTrialReset(
      adminRequest(
        "http://localhost/api/v1/admin/trial-resets",
        { student_id: studentId, reason: "setup failed, restore trial" },
        { token: admin.accessToken, stepUp: validToken(admin), key: randomUUID() },
      ),
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as { was_used: boolean };
    expect(body.was_used).toBe(true);

    const student = await service.from("students").select("has_used_trial").eq("id", studentId).single();
    expect(student.data?.has_used_trial).toBe(false);
    expect(await auditCount(studentId, "trial_reset")).toBe(1);
  });

  it("rejects without a step-up token", async () => {
    const admin = await createAdmin();
    const studentId = await createStudent();
    const res = await handleCreateTrialReset(
      adminRequest(
        "http://localhost/api/v1/admin/trial-resets",
        { student_id: studentId, reason: "x" },
        { token: admin.accessToken, key: randomUUID() },
      ),
    );
    expect(res.status).toBe(401);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("STEP_UP_REQUIRED");
  });

  it("returns 404 for an unknown student", async () => {
    const admin = await createAdmin();
    const res = await handleCreateTrialReset(
      adminRequest(
        "http://localhost/api/v1/admin/trial-resets",
        { student_id: randomUUID(), reason: "x" },
        { token: admin.accessToken, stepUp: validToken(admin), key: randomUUID() },
      ),
    );
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("STUDENT_NOT_FOUND");
  });

  it("rejects a malformed student_id as VALIDATION_FAILED", async () => {
    const admin = await createAdmin();
    const res = await handleCreateTrialReset(
      adminRequest(
        "http://localhost/api/v1/admin/trial-resets",
        { student_id: "not-a-uuid", reason: "x" },
        { token: admin.accessToken, stepUp: validToken(admin), key: randomUUID() },
      ),
    );
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("VALIDATION_FAILED");
  });
});

describe("POST /api/v1/admin/step-up", () => {
  it("mints a token for a correct password and rejects a wrong one", async () => {
    const admin = await createAdmin();
    const ok = await handleAdminStepUp(
      new Request("http://localhost/api/v1/admin/step-up", {
        method: "POST",
        headers: { "content-type": "application/json", Authorization: `Bearer ${admin.accessToken}` },
        body: JSON.stringify({ password }),
      }),
    );
    expect(ok.status).toBe(201);
    const body = (await ok.json()) as { step_up_token: string; expires_at: string };
    expect(typeof body.step_up_token).toBe("string");

    // The minted token works on a real mutation.
    const teacher = await createTeacher();
    await activatePlanNoLot(teacher.teacherId);
    const grant = await handleCreateCreditGrant(
      grantRequest({ teacher_id: teacher.teacherId, amount: 50, reason: "x" }, { token: admin.accessToken, stepUp: body.step_up_token, key: randomUUID() }),
    );
    expect(grant.status).toBe(201);

    const wrong = await handleAdminStepUp(
      new Request("http://localhost/api/v1/admin/step-up", {
        method: "POST",
        headers: { "content-type": "application/json", Authorization: `Bearer ${admin.accessToken}` },
        body: JSON.stringify({ password: "wrong-password" }),
      }),
    );
    expect(wrong.status).toBe(401);
  });
});
