import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";

import type { Database, Json } from "@bujhchi/db";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createCredits, createRealCreditChecker } from "../src";

type Client = SupabaseClient<Database>;

const password = "test-password-123";
const DAY_MS = 24 * 60 * 60 * 1000;

let service: Client;
let supabaseUrl: string;
let okTeacher: Teacher;
let insTeacher: Teacher;

function ensureSupabaseEnv(): void {
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    supabaseUrl =
      process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
    return;
  }
  const raw =
    process.platform === "win32"
      ? execFileSync("cmd.exe", ["/d", "/s", "/c", "pnpm exec supabase status -o json"], {
          cwd: new URL("../../..", import.meta.url).pathname.replace(/^\//, ""),
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
        })
      : execFileSync("pnpm", ["exec", "supabase", "status", "-o json"], {
          cwd: new URL("../../..", import.meta.url).pathname.replace(/^\//, ""),
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
        });
  const status = JSON.parse(raw.slice(raw.indexOf("{"))) as {
    API_URL: string;
    SERVICE_ROLE_KEY: string;
  };
  process.env.SUPABASE_URL = status.API_URL;
  process.env.SUPABASE_SERVICE_ROLE_KEY = status.SERVICE_ROLE_KEY;
  supabaseUrl = status.API_URL;
}

function serviceClient(): Client {
  return createClient<Database>(supabaseUrl, process.env.SUPABASE_SERVICE_ROLE_KEY ?? "", {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

interface Teacher {
  teacherId: string;
  userId: string;
}

async function createTeacher(): Promise<Teacher> {
  const email = `block34-${randomUUID().slice(0, 8)}@example.com`;
  const authUser = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (authUser.error || !authUser.data.user) {
    throw new Error(authUser.error?.message ?? "auth create failed");
  }
  const rpc = await service.rpc("create_signup_identity", {
    p_auth_user_id: authUser.data.user.id,
    p_role: "teacher",
    p_full_name: "Block 34 Teacher",
    p_email: email,
  });
  if (rpc.error || !rpc.data?.[0]) {
    throw new Error(rpc.error?.message ?? "profile create failed");
  }
  return { teacherId: rpc.data[0].profile_id, userId: authUser.data.user.id };
}

async function activatePlan(teacherId: string, daysValid = 30): Promise<string> {
  const now = Date.now();
  const plan = await service
    .from("teacher_plan_periods")
    .insert({
      teacher_id: teacherId,
      started_at: new Date(now - 60_000).toISOString(),
      expires_at: new Date(now + daysValid * DAY_MS).toISOString(),
      status: "active",
      included_credits_granted: 0,
    })
    .select("id")
    .single();
  if (plan.error || !plan.data) throw plan.error ?? new Error("plan insert failed");
  return plan.data.id;
}

async function expiredPlan(teacherId: string): Promise<void> {
  const now = Date.now();
  const plan = await service
    .from("teacher_plan_periods")
    .insert({
      teacher_id: teacherId,
      started_at: new Date(now - 40 * DAY_MS).toISOString(),
      expires_at: new Date(now - 1 * DAY_MS).toISOString(),
      status: "expired",
      included_credits_granted: 0,
    })
    .select("id")
    .single();
  if (plan.error) throw plan.error;
}

interface LotSpec {
  origin: "included" | "topup" | "admin_granted";
  amount: number;
  days: number;
  planPeriodId?: string;
  purchaseOrderId?: string;
}

async function addLot(teacherId: string, spec: LotSpec): Promise<string> {
  const lot = await service
    .from("credit_lots")
    .insert({
      teacher_id: teacherId,
      origin: spec.origin,
      granted_amount: spec.amount,
      remaining_amount: spec.amount,
      expires_at: new Date(Date.now() + spec.days * DAY_MS).toISOString(),
      status: "active",
      teacher_plan_period_id: spec.planPeriodId ?? null,
      purchase_order_id: spec.purchaseOrderId ?? null,
    })
    .select("id")
    .single();
  if (lot.error || !lot.data) throw lot.error ?? new Error("lot insert failed");
  return lot.data.id;
}

async function createPendingOrder(teacher: Teacher): Promise<string> {
  const order = await service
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
  if (order.error || !order.data) throw order.error ?? new Error("order insert failed");
  return order.data.id;
}

async function lotById(id: string): Promise<{ remaining_amount: number; status: string }> {
  const row = await service
    .from("credit_lots")
    .select("remaining_amount, status")
    .eq("id", id)
    .single();
  if (row.error || !row.data) throw row.error ?? new Error("lot read failed");
  return row.data;
}

async function spendTxnCount(teacherId: string): Promise<number> {
  const rows = await service
    .from("credit_transactions")
    .select("id", { count: "exact", head: true })
    .eq("teacher_id", teacherId)
    .eq("transaction_type", "spend");
  return rows.count ?? 0;
}

async function grantTxnCount(teacherId: string): Promise<number> {
  const rows = await service
    .from("credit_transactions")
    .select("id", { count: "exact", head: true })
    .eq("teacher_id", teacherId)
    .eq("transaction_type", "grant");
  return rows.count ?? 0;
}

async function activeBalance(teacherId: string): Promise<number> {
  const rows = await service
    .from("credit_lots")
    .select("remaining_amount, expires_at, status")
    .eq("teacher_id", teacherId)
    .eq("status", "active");
  const now = Date.now();
  return (rows.data ?? [])
    .filter((r) => new Date(r.expires_at).getTime() > now)
    .reduce((sum, r) => sum + r.remaining_amount, 0);
}

beforeAll(async () => {
  ensureSupabaseEnv();
  service = serviceClient();
  okTeacher = await createTeacher();
  await activatePlan(okTeacher.teacherId);
  await addLot(okTeacher.teacherId, { origin: "admin_granted", amount: 100, days: 30 });

  insTeacher = await createTeacher();
  await activatePlan(insTeacher.teacherId);
  await addLot(insTeacher.teacherId, { origin: "admin_granted", amount: 5, days: 30 });
});

afterAll(() => {
  // Credit ledgers are append-only (DELETE blocked by trigger), so teardown is a
  // no-op; `supabase db reset` provides isolation between suite runs.
});

describe("realCreditChecker CreditChecker contract", () => {
  it("returns the expected result for the configured teacher state", async () => {
    const checker = createRealCreditChecker(service);
    await expect(checker(okTeacher.teacherId, 10)).resolves.toBe("ok");
  });

  it("is deterministic for the same input", async () => {
    const checker = createRealCreditChecker(service);
    await expect(checker(okTeacher.teacherId, 10)).resolves.toBe(await checker(okTeacher.teacherId, 10));
  });

  it("does not reject for boundary request sizes", async () => {
    const checker = createRealCreditChecker(service);
    await expect(checker(okTeacher.teacherId, 0)).resolves.toMatch(/^(ok|inactive_plan|insufficient)$/);
    await expect(checker(okTeacher.teacherId, Number.MAX_SAFE_INTEGER)).resolves.toMatch(
      /^(ok|inactive_plan|insufficient)$/,
    );
  });

  it("returns the expected result for the configured insufficient case", async () => {
    const checker = createRealCreditChecker(service);
    await expect(checker(insTeacher.teacherId, 10)).resolves.toBe("insufficient");
  });
});

describe("realCreditChecker", () => {
  it("returns inactive_plan when the teacher has no active plan, regardless of balance", async () => {
    const t = await createTeacher();
    await expiredPlan(t.teacherId);
    await addLot(t.teacherId, { origin: "admin_granted", amount: 1000, days: 30 });
    const checker = createRealCreditChecker(service);
    expect(await checker(t.teacherId, 1)).toBe("inactive_plan");
  });

  it("returns insufficient when active balance is below required, ok otherwise", async () => {
    const t = await createTeacher();
    await activatePlan(t.teacherId);
    await addLot(t.teacherId, { origin: "admin_granted", amount: 40, days: 30 });
    const checker = createRealCreditChecker(service);
    expect(await checker(t.teacherId, 41)).toBe("insufficient");
    expect(await checker(t.teacherId, 40)).toBe("ok");
    expect(await checker(t.teacherId, 0)).toBe("ok");
  });

  it("ignores expired lots when computing the balance", async () => {
    const t = await createTeacher();
    await activatePlan(t.teacherId);
    await addLot(t.teacherId, { origin: "admin_granted", amount: 100, days: -1 }); // already expired
    await addLot(t.teacherId, { origin: "admin_granted", amount: 10, days: 30 });
    const checker = createRealCreditChecker(service);
    expect(await checker(t.teacherId, 11)).toBe("insufficient");
    expect(await checker(t.teacherId, 10)).toBe("ok");
  });
});

describe("grantCredits", () => {
  it("grants a topup lot tied to a purchase order and reflects in the balance", async () => {
    const t = await createTeacher();
    await activatePlan(t.teacherId);
    const orderId = await createPendingOrder(t);
    const { grantCredits } = createCredits(service);
    const res = await grantCredits({
      teacher_id: t.teacherId,
      amount: 1500,
      origin: "topup",
      purchase_order_id: orderId,
    });
    expect(typeof res.credit_lot_id).toBe("string");
    expect(res.remaining_amount).toBe(1500);
    expect(await grantTxnCount(t.teacherId)).toBe(1);
    expect(await activeBalance(t.teacherId)).toBe(1500);
  });

  it("maps origin admin_grant to admin_granted and needs no plan or order", async () => {
    const t = await createTeacher();
    await activatePlan(t.teacherId);
    const { grantCredits } = createCredits(service);
    const res = await grantCredits({ teacher_id: t.teacherId, amount: 200, origin: "admin_grant" });
    const lot = await service
      .from("credit_lots")
      .select("origin, status")
      .eq("id", res.credit_lot_id)
      .single();
    expect(lot.data?.origin).toBe("admin_granted");
    expect(lot.data?.status).toBe("active");
  });

  it("rejects non-positive amounts and missing required references", async () => {
    const t = await createTeacher();
    await activatePlan(t.teacherId);
    const { grantCredits } = createCredits(service);
    await expect(grantCredits({ teacher_id: t.teacherId, amount: 0, origin: "admin_grant" })).rejects.toThrow();
    await expect(grantCredits({ teacher_id: t.teacherId, amount: 100, origin: "topup" })).rejects.toThrow();
    await expect(grantCredits({ teacher_id: t.teacherId, amount: 100, origin: "included" })).rejects.toThrow();
  });
});

describe("spendCredits", () => {
  it("drains included lots first, then the earliest-expiring lot, writing one row per lot", async () => {
    const t = await createTeacher();
    const planId = await activatePlan(t.teacherId);
    const included = await addLot(t.teacherId, { origin: "included", amount: 100, days: 30, planPeriodId: planId });
    const sooner = await addLot(t.teacherId, { origin: "admin_granted", amount: 50, days: 10 });
    const later = await addLot(t.teacherId, { origin: "admin_granted", amount: 50, days: 20 });

    const { spendCredits } = createCredits(service);
    const res = await spendCredits({ teacher_id: t.teacherId, amount: 130, run_id: randomUUID() });
    expect(res.success).toBe(true);
    expect(res.remaining_total).toBe(70);

    expect(await lotById(included)).toMatchObject({ remaining_amount: 0, status: "exhausted" });
    expect(await lotById(sooner)).toMatchObject({ remaining_amount: 20, status: "active" });
    expect(await lotById(later)).toMatchObject({ remaining_amount: 50, status: "active" });
    expect(await spendTxnCount(t.teacherId)).toBe(2);
  });

  it("leaves the DB unchanged and returns success:false when spending more than available", async () => {
    const t = await createTeacher();
    await activatePlan(t.teacherId);
    const lot = await addLot(t.teacherId, { origin: "admin_granted", amount: 30, days: 30 });

    const { spendCredits } = createCredits(service);
    const res = await spendCredits({ teacher_id: t.teacherId, amount: 31, run_id: randomUUID() });
    expect(res.success).toBe(false);
    expect(res.remaining_total).toBe(30);

    expect(await lotById(lot)).toMatchObject({ remaining_amount: 30, status: "active" });
    expect(await spendTxnCount(t.teacherId)).toBe(0);
  });

  it("refuses to spend when the teacher has no active plan", async () => {
    const t = await createTeacher();
    await expiredPlan(t.teacherId);
    const lot = await addLot(t.teacherId, { origin: "admin_granted", amount: 100, days: 30 });

    const { spendCredits } = createCredits(service);
    const res = await spendCredits({ teacher_id: t.teacherId, amount: 10, run_id: randomUUID() });
    expect(res.success).toBe(false);
    expect(await lotById(lot)).toMatchObject({ remaining_amount: 100 });
    expect(await spendTxnCount(t.teacherId)).toBe(0);
  });

  it("treats a zero-amount spend as an inert success", async () => {
    const t = await createTeacher();
    await activatePlan(t.teacherId);
    await addLot(t.teacherId, { origin: "admin_granted", amount: 25, days: 30 });

    const { spendCredits } = createCredits(service);
    const res = await spendCredits({ teacher_id: t.teacherId, amount: 0, run_id: randomUUID() });
    expect(res.success).toBe(true);
    expect(res.remaining_total).toBe(25);
    expect(await spendTxnCount(t.teacherId)).toBe(0);
  });

  it("supports a grant→spend→check chain reflecting the new balance", async () => {
    const t = await createTeacher();
    await activatePlan(t.teacherId);
    const { grantCredits, spendCredits } = createCredits(service);
    const checker = createRealCreditChecker(service);

    await grantCredits({ teacher_id: t.teacherId, amount: 60, origin: "admin_grant" });
    expect(await checker(t.teacherId, 60)).toBe("ok");

    const spent = await spendCredits({ teacher_id: t.teacherId, amount: 45, run_id: randomUUID() });
    expect(spent.success).toBe(true);
    expect(spent.remaining_total).toBe(15);
    expect(await checker(t.teacherId, 16)).toBe("insufficient");
    expect(await checker(t.teacherId, 15)).toBe("ok");
  });
});
