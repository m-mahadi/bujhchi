import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

import type { Database, Json } from "@bujhchi/db";
import type { OrderItemSnapshot } from "@bujhchi/contracts";
import { resolvePriceBookEntry } from "@bujhchi/contracts";
import { signSslcommerzIpnPayload } from "@bujhchi/integrations";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { handleSslcommerzWebhook } from "../src/lib/payments/webhook";

type Client = SupabaseClient<Database>;

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const password = "test-password-123";
const STORE_PASSWD = "block33-test-store-passwd";

const createdEmails = new Set<string>();

let service: Client;
let supabaseUrl: string;

function ensureSupabaseEnv(): void {
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    supabaseUrl =
      process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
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
  const status = JSON.parse(rawStatus) as { API_URL: string; SERVICE_ROLE_KEY: string };
  process.env.SUPABASE_URL = status.API_URL;
  process.env.NEXT_PUBLIC_SUPABASE_URL = status.API_URL;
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
  const email = `block33-teacher-${randomUUID().slice(0, 8)}@example.com`;
  createdEmails.add(email);
  const authUser = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (authUser.error || !authUser.data.user) {
    throw new Error(authUser.error?.message ?? "failed to create teacher auth user");
  }
  const rpc = await service.rpc("create_signup_identity", {
    p_auth_user_id: authUser.data.user.id,
    p_role: "teacher",
    p_full_name: "Block 33 Teacher",
    p_email: email,
  });
  if (rpc.error || !rpc.data?.[0]) {
    throw new Error(rpc.error?.message ?? "failed to create teacher profile");
  }
  return { teacherId: rpc.data[0].profile_id, userId: authUser.data.user.id };
}

function buildSnapshot(productType: string): OrderItemSnapshot {
  const resolved = resolvePriceBookEntry(productType);
  if (!resolved) throw new Error(`unknown product_type ${productType}`);
  const { entry, version } = resolved;
  return {
    price_book_version: version,
    product_type: entry.product_type,
    purchase_type: entry.purchase_type,
    list_price_paisa: entry.list_price_paisa,
    discount_amount_paisa: 0,
    net_price_paisa: entry.list_price_paisa,
    granted_credits: entry.granted_credits,
    validity_days: entry.validity_days,
    channel: "web",
  };
}

interface OrderFixture {
  orderId: string;
  paymentAttemptId: string;
  amountPaisa: number;
}

/** Inserts a pending order + a pending_gateway payment attempt, as Block 32 would. */
async function seedPendingOrder(teacher: Teacher, productType: string): Promise<OrderFixture> {
  const snapshot = buildSnapshot(productType);
  const order = await service
    .from("purchase_orders")
    .insert({
      beneficiary_auth_user_id: teacher.userId,
      beneficiary_type: "teacher",
      teacher_id: teacher.teacherId,
      purchase_type: snapshot.purchase_type,
      item_snapshot: snapshot as unknown as Json,
      amount_paisa: snapshot.list_price_paisa,
      currency: "BDT",
      status: "pending",
      expires_at: new Date(Date.now() + 30 * 60_000).toISOString(),
    })
    .select("id")
    .single();
  if (order.error || !order.data) throw order.error ?? new Error("failed to insert order");

  const attempt = await service
    .from("payment_attempts")
    .insert({
      purchase_order_id: order.data.id,
      provider: "sslcommerz",
      status: "pending_gateway",
      amount_paisa: snapshot.list_price_paisa,
      initiated_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (attempt.error || !attempt.data) throw attempt.error ?? new Error("failed to insert attempt");

  return {
    orderId: order.data.id,
    paymentAttemptId: attempt.data.id,
    amountPaisa: snapshot.list_price_paisa,
  };
}

interface IpnOptions {
  status?: string;
  amountTaka?: string;
  tranId?: string;
  valId?: string;
}

/** Builds a fully, genuinely signed SSLCOMMERZ IPN param set for an order. */
function buildSignedIpn(fixture: OrderFixture, opts: IpnOptions = {}): Record<string, string> {
  const tranId = opts.tranId ?? fixture.paymentAttemptId;
  const valId = opts.valId ?? randomUUID();
  const params: Record<string, string> = {
    status: opts.status ?? "VALID",
    tran_id: tranId,
    val_id: valId,
    amount: opts.amountTaka ?? (fixture.amountPaisa / 100).toFixed(2),
    currency: "BDT",
    store_amount: opts.amountTaka ?? (fixture.amountPaisa / 100).toFixed(2),
    card_type: "VISA-Dummy",
    bank_tran_id: `BANK-${valId.slice(0, 8)}`,
    value_a: fixture.orderId,
    value_b: fixture.paymentAttemptId,
  };
  const signed = signSslcommerzIpnPayload(params, STORE_PASSWD);
  return { ...params, verify_key: signed.verify_key, verify_sign: signed.verify_sign };
}

function webhookRequest(params: Record<string, string>): Request {
  return new Request("http://localhost/api/v1/webhooks/sslcommerz", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params).toString(),
  });
}

function invoke(params: Record<string, string>, svc: Client = service): Promise<Response> {
  return handleSslcommerzWebhook(webhookRequest(params), { service: svc, storePasswd: STORE_PASSWD });
}

async function countFulfillments(orderId: string): Promise<number> {
  const rows = await service.from("fulfillments").select("id").eq("purchase_order_id", orderId);
  return rows.data?.length ?? 0;
}

async function cleanupEmail(email: string): Promise<void> {
  const users = await service.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const match = users.data.users.find((user) => user.email?.toLowerCase() === email.toLowerCase());
  if (!match) return;
  const teacher = await service.from("teachers").select("id").eq("auth_user_id", match.id).maybeSingle();
  const teacherId = teacher.data?.id;
  if (teacherId) {
    const orders =
      (await service.from("purchase_orders").select("id").eq("teacher_id", teacherId)).data ?? [];
    const orderIds = orders.map((row) => row.id);
    const attempts =
      orderIds.length > 0
        ? (await service.from("payment_attempts").select("id").in("purchase_order_id", orderIds)).data ?? []
        : [];
    const attemptIds = attempts.map((row) => row.id);

    if (orderIds.length > 0) {
      await service.from("fulfillments").delete().in("purchase_order_id", orderIds);
    }
    await service.from("credit_transactions").delete().eq("teacher_id", teacherId);
    await service.from("credit_lots").delete().eq("teacher_id", teacherId);
    await service.from("teacher_plan_periods").delete().eq("teacher_id", teacherId);
    if (attemptIds.length > 0) {
      await service.from("payment_webhook_events").delete().in("payment_attempt_id", attemptIds);
    }
    if (orderIds.length > 0) {
      await service.from("payment_attempts").delete().in("purchase_order_id", orderIds);
      await service.from("purchase_orders").delete().in("id", orderIds);
    }
  }
  await service.from("teachers").delete().eq("auth_user_id", match.id);
  await service.from("auth_user_roles").delete().eq("auth_user_id", match.id);
  await service.auth.admin.deleteUser(match.id);
}

beforeAll(() => {
  ensureSupabaseEnv();
  service = serviceClient();
});

afterAll(async () => {
  if (!service) return;
  for (const email of createdEmails) {
    await cleanupEmail(email);
  }
  createdEmails.clear();
});

describe("POST /api/v1/webhooks/sslcommerz", () => {
  it("fulfills a verified top-up payment exactly once", async () => {
    const teacher = await createTeacher();
    const fixture = await seedPendingOrder(teacher, "topup_1500");

    const response = await invoke(buildSignedIpn(fixture));
    expect(response.status).toBe(200);
    expect(((await response.json()) as { status: string }).status).toBe("fulfilled");

    const order = await service
      .from("purchase_orders")
      .select("status, paid_at, paid_payment_attempt_id")
      .eq("id", fixture.orderId)
      .single();
    expect(order.data?.status).toBe("paid");
    expect(order.data?.paid_payment_attempt_id).toBe(fixture.paymentAttemptId);

    const attempt = await service
      .from("payment_attempts")
      .select("status")
      .eq("id", fixture.paymentAttemptId)
      .single();
    expect(attempt.data?.status).toBe("succeeded");

    expect(await countFulfillments(fixture.orderId)).toBe(1);

    const lots = await service
      .from("credit_lots")
      .select("origin, granted_amount, remaining_amount")
      .eq("teacher_id", teacher.teacherId);
    expect(lots.data?.length).toBe(1);
    expect(lots.data?.[0]?.origin).toBe("topup");
    expect(lots.data?.[0]?.granted_amount).toBe(1_500);
    expect(lots.data?.[0]?.remaining_amount).toBe(1_500);

    const txns = await service
      .from("credit_transactions")
      .select("transaction_type, delta_amount")
      .eq("teacher_id", teacher.teacherId);
    expect(txns.data?.length).toBe(1);
    expect(txns.data?.[0]?.transaction_type).toBe("grant");
    expect(txns.data?.[0]?.delta_amount).toBe(1_500);
  });

  it("fulfills a verified plan payment with a plan period + included credits", async () => {
    const teacher = await createTeacher();
    const fixture = await seedPendingOrder(teacher, "plan_monthly");

    const response = await invoke(buildSignedIpn(fixture));
    expect(response.status).toBe(200);

    const plans = await service
      .from("teacher_plan_periods")
      .select("status, included_credits_granted")
      .eq("teacher_id", teacher.teacherId);
    expect(plans.data?.length).toBe(1);
    expect(plans.data?.[0]?.status).toBe("active");
    expect(plans.data?.[0]?.included_credits_granted).toBe(500);

    const lots = await service.from("credit_lots").select("origin").eq("teacher_id", teacher.teacherId);
    expect(lots.data?.length).toBe(1);
    expect(lots.data?.[0]?.origin).toBe("included");

    const fulfillment = await service
      .from("fulfillments")
      .select("fulfillment_type, status")
      .eq("purchase_order_id", fixture.orderId)
      .single();
    expect(fulfillment.data?.fulfillment_type).toBe("teacher_plan");
    expect(fulfillment.data?.status).toBe("fulfilled");
  });

  it("is idempotent when the same payload is replayed", async () => {
    const teacher = await createTeacher();
    const fixture = await seedPendingOrder(teacher, "topup_500");
    const ipn = buildSignedIpn(fixture);

    const first = await invoke(ipn);
    expect(((await first.json()) as { status: string }).status).toBe("fulfilled");
    const second = await invoke(ipn);
    expect(second.status).toBe(200);
    expect(((await second.json()) as { status: string }).status).toBe("already_fulfilled");

    expect(await countFulfillments(fixture.orderId)).toBe(1);
    const lots = await service.from("credit_lots").select("id").eq("teacher_id", teacher.teacherId);
    expect(lots.data?.length).toBe(1);
  });

  it("is idempotent across a different tran_id for the same order", async () => {
    const teacher = await createTeacher();
    const fixture = await seedPendingOrder(teacher, "topup_500");

    const first = await invoke(buildSignedIpn(fixture));
    expect(((await first.json()) as { status: string }).status).toBe("fulfilled");

    // Provider retry with a fresh tran_id + val_id but the same order (value_a).
    const retry = buildSignedIpn(fixture, { tranId: randomUUID(), valId: randomUUID() });
    const second = await invoke(retry);
    expect(second.status).toBe(200);
    expect(((await second.json()) as { status: string }).status).toBe("already_fulfilled");

    expect(await countFulfillments(fixture.orderId)).toBe(1);
  });

  it("rejects an invalid signature with no DB changes", async () => {
    const teacher = await createTeacher();
    const fixture = await seedPendingOrder(teacher, "topup_500");
    const ipn = buildSignedIpn(fixture);
    ipn.verify_sign = "0".repeat(32); // tamper

    const response = await invoke(ipn);
    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      "WEBHOOK_SIGNATURE_INVALID",
    );

    const order = await service.from("purchase_orders").select("status").eq("id", fixture.orderId).single();
    expect(order.data?.status).toBe("pending");
    expect(await countFulfillments(fixture.orderId)).toBe(0);
  });

  it("returns 404 for a webhook referencing an unknown order", async () => {
    const teacher = await createTeacher();
    const fixture = await seedPendingOrder(teacher, "topup_500");
    const ipn = buildSignedIpn({ ...fixture, orderId: randomUUID() });

    const response = await invoke(ipn);
    expect(response.status).toBe(404);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      "WEBHOOK_ORDER_NOT_FOUND",
    );

    // The real order is untouched.
    const order = await service.from("purchase_orders").select("status").eq("id", fixture.orderId).single();
    expect(order.data?.status).toBe("pending");
  });

  it("rejects an amount that does not match the order", async () => {
    const teacher = await createTeacher();
    const fixture = await seedPendingOrder(teacher, "topup_1500");
    const ipn = buildSignedIpn(fixture, { amountTaka: "1.00" });

    const response = await invoke(ipn);
    expect(response.status).toBe(422);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      "WEBHOOK_AMOUNT_MISMATCH",
    );

    const order = await service.from("purchase_orders").select("status").eq("id", fixture.orderId).single();
    expect(order.data?.status).toBe("pending");
    expect(await countFulfillments(fixture.orderId)).toBe(0);
  });

  it("rejects a signed success IPN with a missing amount", async () => {
    const teacher = await createTeacher();
    const fixture = await seedPendingOrder(teacher, "topup_1500");
    const ipn = buildSignedIpn(fixture);
    delete ipn.amount;
    const signed = signSslcommerzIpnPayload(ipn, STORE_PASSWD);
    ipn.verify_key = signed.verify_key;
    ipn.verify_sign = signed.verify_sign;

    const response = await invoke(ipn);
    expect(response.status).toBe(422);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      "WEBHOOK_AMOUNT_MISMATCH",
    );
    const order = await service.from("purchase_orders").select("status").eq("id", fixture.orderId).single();
    expect(order.data?.status).toBe("pending");
    expect(await countFulfillments(fixture.orderId)).toBe(0);
  });

  it("rejects a signed success IPN with an invalid payment attempt id", async () => {
    const teacher = await createTeacher();
    const fixture = await seedPendingOrder(teacher, "topup_1500");
    const ipn = buildSignedIpn(fixture);
    ipn.value_b = "not-a-uuid";
    ipn.tran_id = "not-a-uuid";
    const signed = signSslcommerzIpnPayload(ipn, STORE_PASSWD);
    ipn.verify_key = signed.verify_key;
    ipn.verify_sign = signed.verify_sign;

    const response = await invoke(ipn);
    expect(response.status).toBe(422);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      "WEBHOOK_ATTEMPT_MISMATCH",
    );
    expect(await countFulfillments(fixture.orderId)).toBe(0);
  });

  it("refuses to fulfill a cancelled order", async () => {
    const teacher = await createTeacher();
    const fixture = await seedPendingOrder(teacher, "topup_500");
    await service.from("purchase_orders").update({ status: "cancelled" }).eq("id", fixture.orderId);

    const response = await invoke(buildSignedIpn(fixture));
    expect(response.status).toBe(409);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      "WEBHOOK_ORDER_NOT_FULFILLABLE",
    );
    expect(await countFulfillments(fixture.orderId)).toBe(0);
    const order = await service.from("purchase_orders").select("status").eq("id", fixture.orderId).single();
    expect(order.data?.status).toBe("cancelled");
  });

  it("rejects an IPN whose payment attempt belongs to a different order", async () => {
    // value_a swap defense: a signed IPN that points value_a at order B but carries
    // order A's payment attempt (value_b) must not fulfill order B.
    const teacher = await createTeacher();
    const orderA = await seedPendingOrder(teacher, "topup_1500");
    const orderB = await seedPendingOrder(teacher, "topup_1500");

    // Sign a payload for order B's amount but with order A's attempt as value_b.
    const forged = buildSignedIpn({
      orderId: orderB.orderId,
      paymentAttemptId: orderA.paymentAttemptId,
      amountPaisa: orderB.amountPaisa,
    });

    const response = await invoke(forged);
    expect(response.status).toBe(422);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      "WEBHOOK_ATTEMPT_MISMATCH",
    );
    expect(await countFulfillments(orderB.orderId)).toBe(0);
    const order = await service.from("purchase_orders").select("status").eq("id", orderB.orderId).single();
    expect(order.data?.status).toBe("pending");
  });

  it("returns 500 on a mid-transaction DB error, then succeeds on retry", async () => {
    const teacher = await createTeacher();
    const fixture = await seedPendingOrder(teacher, "topup_500");
    const ipn = buildSignedIpn(fixture);

    // A service client whose RPC throws — simulates a DB error after verification.
    const throwingService = {
      rpc: async () => {
        throw new Error("simulated db failure");
      },
    } as unknown as Client;

    const failed = await handleSslcommerzWebhook(webhookRequest(ipn), {
      service: throwingService,
      storePasswd: STORE_PASSWD,
    });
    expect(failed.status).toBe(500);
    // No partial state: order still pending, nothing fulfilled.
    const mid = await service.from("purchase_orders").select("status").eq("id", fixture.orderId).single();
    expect(mid.data?.status).toBe("pending");
    expect(await countFulfillments(fixture.orderId)).toBe(0);

    // Retry with the real client succeeds, exactly once.
    const ok = await invoke(ipn);
    expect(((await ok.json()) as { status: string }).status).toBe("fulfilled");
    expect(await countFulfillments(fixture.orderId)).toBe(1);
  });

  it("acknowledges a non-success status without fulfilling", async () => {
    const teacher = await createTeacher();
    const fixture = await seedPendingOrder(teacher, "topup_500");
    const ipn = buildSignedIpn(fixture, { status: "FAILED" });

    const response = await invoke(ipn);
    expect(response.status).toBe(200);
    expect(((await response.json()) as { status: string }).status).toBe("ignored");

    const order = await service.from("purchase_orders").select("status").eq("id", fixture.orderId).single();
    expect(order.data?.status).toBe("pending");
    const attempt = await service
      .from("payment_attempts")
      .select("status")
      .eq("id", fixture.paymentAttemptId)
      .single();
    expect(attempt.data?.status).toBe("failed");
    expect(await countFulfillments(fixture.orderId)).toBe(0);
  });
});
