import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

import type { OrderItemSnapshot } from "@bujhchi/contracts";
import { resolvePriceBookEntry } from "@bujhchi/contracts";
import type { Database, Json } from "@bujhchi/db";
import {
  getHostedCheckoutProvider,
  type HostedCheckoutRequest,
  UnsupportedPaymentProviderError,
} from "@bujhchi/integrations";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

type Client = SupabaseClient<Database>;

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const password = "test-password-123";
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
      : execFileSync("pnpm", ["exec", "supabase", "status", "-o", "json"], {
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
  const email = `provider-seam-teacher-${randomUUID().slice(0, 8)}@example.com`;
  createdEmails.add(email);
  const authUser = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (authUser.error || !authUser.data.user) {
    throw new Error(authUser.error?.message ?? "failed to create teacher auth user");
  }
  const rpc = await service.rpc("create_signup_identity", {
    p_auth_user_id: authUser.data.user.id,
    p_role: "teacher",
    p_full_name: "Provider Seam Teacher",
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
      provider: "bkash_pgw",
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

function neutralCheckoutRequest(): HostedCheckoutRequest {
  return {
    amount_paisa: 270_000,
    currency: "BDT",
    purchase_order_id: randomUUID(),
    payment_attempt_id: randomUUID(),
    product_name: "Bujhchi top-up",
    product_category: "credits",
    customer: {
      name: "Provider Test",
      email: "provider-test@example.com",
      phone: "01700000000",
      address: "N/A",
      city: "Dhaka",
      postcode: "1000",
      country: "Bangladesh",
    },
    urls: {
      success: "http://localhost/checkout/success",
      fail: "http://localhost/checkout/fail",
      cancel: "http://localhost/checkout/cancel",
      ipn: "http://localhost/api/v1/webhooks/sslcommerz",
    },
  };
}

async function fulfillViaRpc(fixture: OrderFixture, idempotencyKey: string): Promise<string> {
  const rpc = await service.rpc("fulfill_verified_payment", {
    p_provider: "bkash_pgw",
    p_order_id: fixture.orderId,
    p_payment_attempt_id: fixture.paymentAttemptId,
    p_provider_transaction_id: `BKASH-${idempotencyKey.slice(0, 8)}`,
    p_idempotency_key: idempotencyKey,
    p_amount_paisa: fixture.amountPaisa,
    p_payload: { provider: "bkash_pgw", idempotency_key: idempotencyKey } as unknown as Json,
  } as unknown as Database["public"]["Functions"]["fulfill_verified_payment"]["Args"]);
  if (rpc.error) {
    throw rpc.error;
  }
  return ((rpc.data?.[0] ?? null) as { result_code?: string } | null)?.result_code ?? "missing";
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
      await service
        .from("purchase_orders")
        .update({ status: "pending", paid_at: null, paid_payment_attempt_id: null })
        .in("id", orderIds);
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

describe("payments provider seam", () => {
  it("defaults hosted checkout to sslcommerz and uses the deterministic fake", async () => {
    const oldStoreId = process.env.SSLCZ_STORE_ID;
    const oldStorePasswd = process.env.SSLCZ_STORE_PASSWD;
    delete process.env.SSLCZ_STORE_ID;
    delete process.env.SSLCZ_STORE_PASSWD;
    try {
      const provider = getHostedCheckoutProvider();
      const session = await provider.createHostedCheckout(neutralCheckoutRequest());
      expect(provider.provider).toBe("sslcommerz");
      expect(session.provider).toBe("sslcommerz");
      expect(session.redirect_url).toContain("EasyCheckOut");
      expect(session.provider_session_id).toContain("FAKE-");
    } finally {
      if (oldStoreId === undefined) delete process.env.SSLCZ_STORE_ID;
      else process.env.SSLCZ_STORE_ID = oldStoreId;
      if (oldStorePasswd === undefined) delete process.env.SSLCZ_STORE_PASSWD;
      else process.env.SSLCZ_STORE_PASSWD = oldStorePasswd;
    }
  });

  it("rejects unregistered hosted checkout providers", () => {
    expect(() => getHostedCheckoutProvider("bkash_pgw")).toThrow(UnsupportedPaymentProviderError);
  });

  it("fulfills a verified non-sslcommerz provider payment exactly once", async () => {
    const teacher = await createTeacher();
    const fixture = await seedPendingOrder(teacher, "topup_500");
    const idempotencyKey = randomUUID();

    await expect(fulfillViaRpc(fixture, idempotencyKey)).resolves.toBe("fulfilled");

    const order = await service
      .from("purchase_orders")
      .select("status, paid_payment_attempt_id")
      .eq("id", fixture.orderId)
      .single();
    expect(order.data?.status).toBe("paid");
    expect(order.data?.paid_payment_attempt_id).toBe(fixture.paymentAttemptId);

    const attempt = await service
      .from("payment_attempts")
      .select("provider, status")
      .eq("id", fixture.paymentAttemptId)
      .single();
    expect(attempt.data?.provider).toBe("bkash_pgw");
    expect(attempt.data?.status).toBe("succeeded");

    expect(await countFulfillments(fixture.orderId)).toBe(1);
    await expect(fulfillViaRpc(fixture, idempotencyKey)).resolves.toBe("already_fulfilled");
    expect(await countFulfillments(fixture.orderId)).toBe(1);
  });
});
