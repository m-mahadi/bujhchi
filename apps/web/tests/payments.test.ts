import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

import type { Database, Json } from "@bujhchi/db";
import type { OrderItemSnapshot } from "@bujhchi/contracts";
import { resolvePriceBookEntry } from "@bujhchi/contracts";
import type { HostedCheckoutProvider } from "@bujhchi/integrations";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { handleCreateOrder } from "../src/lib/payments/create-order";
import { handleCreateCheckoutSession, initiateCheckoutSession } from "../src/lib/payments/checkout";

type Client = SupabaseClient<Database>;

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const password = "test-password-123";

const createdEmails = new Set<string>();
const createdOrderIds = new Set<string>();

let service: Client;
let anonKey: string;
let supabaseUrl: string;

function ensureSupabaseEnv(): void {
  if (
    process.env.SUPABASE_SERVICE_ROLE_KEY &&
    (process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
  ) {
    supabaseUrl =
      process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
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
  const status = JSON.parse(rawStatus) as { API_URL: string; ANON_KEY: string; SERVICE_ROLE_KEY: string };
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

async function signIn(email: string): Promise<string> {
  const result = await anonClient().auth.signInWithPassword({ email, password });
  if (result.error || !result.data.session?.access_token) {
    throw new Error(result.error?.message ?? "failed to sign in");
  }
  return result.data.session.access_token;
}

interface Teacher {
  teacherId: string;
  userId: string;
  accessToken: string;
}

async function createTeacher(): Promise<Teacher> {
  const email = `block32-teacher-${randomUUID().slice(0, 8)}@example.com`;
  createdEmails.add(email);
  const authUser = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (authUser.error || !authUser.data.user) {
    throw new Error(authUser.error?.message ?? "failed to create teacher auth user");
  }
  const rpc = await service.rpc("create_signup_identity", {
    p_auth_user_id: authUser.data.user.id,
    p_role: "teacher",
    p_full_name: "Block 32 Teacher",
    p_email: email,
  });
  if (rpc.error || !rpc.data?.[0]) {
    throw new Error(rpc.error?.message ?? "failed to create teacher profile");
  }
  return {
    teacherId: rpc.data[0].profile_id,
    userId: authUser.data.user.id,
    accessToken: await signIn(email),
  };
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

/** Inserts a pending order directly (used for checkout-path tests that need control over expiry). */
async function insertPendingOrder(
  teacher: Teacher,
  productType: string,
  expiresAt: string,
): Promise<string> {
  const snapshot = buildSnapshot(productType);
  const inserted = await service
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
      expires_at: expiresAt,
    })
    .select("id")
    .single();
  if (inserted.error || !inserted.data) {
    throw inserted.error ?? new Error("failed to insert order");
  }
  createdOrderIds.add(inserted.data.id);
  return inserted.data.id;
}

function orderRequest(body: unknown, opts: { token?: string; idempotencyKey?: string } = {}): Request {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.idempotencyKey) headers["Idempotency-Key"] = opts.idempotencyKey;
  return new Request("http://localhost/api/v1/payments/orders", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

function checkoutRequest(token?: string): Request {
  return new Request("http://localhost/api/v1/payments/orders/x/checkout-sessions", {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

async function cleanupEmail(email: string): Promise<void> {
  const users = await service.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const match = users.data.users.find((user) => user.email?.toLowerCase() === email.toLowerCase());
  if (!match) return;
  const teacher = await service.from("teachers").select("id").eq("auth_user_id", match.id).maybeSingle();
  if (teacher.data?.id) {
    const orders =
      (await service.from("purchase_orders").select("id").eq("teacher_id", teacher.data.id)).data ?? [];
    const orderIds = orders.map((row) => row.id);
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
  // Idempotency rows are scoped per teacher (payments.orders.create:<teacherId>); clear by prefix.
  await service.from("idempotency_keys").delete().like("scope", "payments.orders.create%");
  for (const email of createdEmails) {
    await cleanupEmail(email);
  }
  createdEmails.clear();
  createdOrderIds.clear();
});

describe("POST /api/v1/payments/orders", () => {
  it("creates a top-up order at the price-book price", async () => {
    const teacher = await createTeacher();
    const response = await handleCreateOrder(
      orderRequest({ product_type: "topup_1500" }, { token: teacher.accessToken, idempotencyKey: randomUUID() }),
    );
    expect(response.status).toBe(201);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.amount_paisa).toBe(270_000);
    expect(body.price_book_version).toBe("v1");
    expect(body.granted_credits).toBe(1_500);
    expect(body.validity_days).toBe(90);
    expect(body.validity_window_days).toBe(90);
    expect(body.discount_code).toBeNull();
    expect(body.discount_amount_paisa).toBe(0);
    expect(body.channel).toBe("web");
    expect(body.status).toBe("pending");
    expect(typeof body.expires_at).toBe("string");
    createdOrderIds.add(body.order_id as string);

    const row = await service
      .from("purchase_orders")
      .select("amount_paisa, purchase_type, item_snapshot")
      .eq("id", body.order_id as string)
      .single();
    expect(row.data?.amount_paisa).toBe(270_000);
    expect(row.data?.purchase_type).toBe("teacher_topup");
    const snapshot = row.data?.item_snapshot as unknown as OrderItemSnapshot;
    expect(snapshot.price_book_version).toBe("v1");
    expect(snapshot.granted_credits).toBe(1_500);
  });

  it("ignores a tampered amount in the request body", async () => {
    const teacher = await createTeacher();
    const response = await handleCreateOrder(
      orderRequest(
        { product_type: "topup_500", amount_paisa: 1, total_amount: "0.01" },
        { token: teacher.accessToken, idempotencyKey: randomUUID() },
      ),
    );
    expect(response.status).toBe(201);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.amount_paisa).toBe(100_000); // price-book value, not the tampered 1
    createdOrderIds.add(body.order_id as string);
  });

  it("rejects an unknown product_type with INVALID_PRODUCT_TYPE", async () => {
    const teacher = await createTeacher();
    const response = await handleCreateOrder(
      orderRequest({ product_type: "topup_999" }, { token: teacher.accessToken, idempotencyKey: randomUUID() }),
    );
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("INVALID_PRODUCT_TYPE");
  });

  it("requires an Idempotency-Key", async () => {
    const teacher = await createTeacher();
    const response = await handleCreateOrder(
      orderRequest({ product_type: "topup_500" }, { token: teacher.accessToken }),
    );
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("IDEMPOTENCY_KEY_REQUIRED");
  });

  it("is idempotent on repeated key", async () => {
    const teacher = await createTeacher();
    const key = randomUUID();
    const first = await handleCreateOrder(
      orderRequest({ product_type: "topup_3000" }, { token: teacher.accessToken, idempotencyKey: key }),
    );
    const second = await handleCreateOrder(
      orderRequest({ product_type: "topup_3000" }, { token: teacher.accessToken, idempotencyKey: key }),
    );
    const firstBody = (await first.json()) as { order_id: string };
    const secondBody = (await second.json()) as { order_id: string };
    expect(secondBody.order_id).toBe(firstBody.order_id);
    createdOrderIds.add(firstBody.order_id);
  });

  it("rejects unauthenticated requests", async () => {
    const response = await handleCreateOrder(
      orderRequest({ product_type: "topup_500" }, { idempotencyKey: randomUUID() }),
    );
    expect(response.status).toBe(401);
  });

  it("does not leak one teacher's order to another reusing the same idempotency key", async () => {
    // C1 regression: idempotency must be scoped per teacher. Two teachers using the
    // SAME key + SAME product_type must each get their OWN distinct order, never a
    // replay of the other's order_id.
    const teacherA = await createTeacher();
    const teacherB = await createTeacher();
    const sharedKey = "shared-collision-key-123";

    const a = await handleCreateOrder(
      orderRequest({ product_type: "topup_500" }, { token: teacherA.accessToken, idempotencyKey: sharedKey }),
    );
    const b = await handleCreateOrder(
      orderRequest({ product_type: "topup_500" }, { token: teacherB.accessToken, idempotencyKey: sharedKey }),
    );
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    const aBody = (await a.json()) as { order_id: string };
    const bBody = (await b.json()) as { order_id: string };
    expect(bBody.order_id).not.toBe(aBody.order_id);
    createdOrderIds.add(aBody.order_id);
    createdOrderIds.add(bBody.order_id);

    // Each order belongs to the teacher who created it.
    const aRow = await service.from("purchase_orders").select("teacher_id").eq("id", aBody.order_id).single();
    const bRow = await service.from("purchase_orders").select("teacher_id").eq("id", bBody.order_id).single();
    expect(aRow.data?.teacher_id).toBe(teacherA.teacherId);
    expect(bRow.data?.teacher_id).toBe(teacherB.teacherId);
  });
});

describe("POST /api/v1/payments/orders/:order_id/checkout-sessions", () => {
  it("initiates a checkout session and returns a redirect URL", async () => {
    const teacher = await createTeacher();
    const orderId = await insertPendingOrder(
      teacher,
      "topup_1500",
      new Date(Date.now() + 30 * 60_000).toISOString(),
    );
    const response = await handleCreateCheckoutSession(checkoutRequest(teacher.accessToken), orderId);
    expect(response.status).toBe(201);
    const body = (await response.json()) as { payment_attempt_id: string; redirect_url: string };
    expect(body.redirect_url).toContain("EasyCheckOut");
    expect(typeof body.payment_attempt_id).toBe("string");

    const attempt = await service
      .from("payment_attempts")
      .select("status, provider")
      .eq("id", body.payment_attempt_id)
      .single();
    expect(attempt.data?.status).toBe("pending_gateway");
    expect(attempt.data?.provider).toBe("sslcommerz");
  });

  it("reuses an existing pending gateway attempt for repeated checkout calls", async () => {
    const teacher = await createTeacher();
    const orderId = await insertPendingOrder(
      teacher,
      "topup_1500",
      new Date(Date.now() + 30 * 60_000).toISOString(),
    );

    const first = await handleCreateCheckoutSession(checkoutRequest(teacher.accessToken), orderId);
    const second = await handleCreateCheckoutSession(checkoutRequest(teacher.accessToken), orderId);
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    const firstBody = (await first.json()) as { payment_attempt_id: string; redirect_url: string };
    const secondBody = (await second.json()) as { payment_attempt_id: string; redirect_url: string };
    expect(secondBody.payment_attempt_id).toBe(firstBody.payment_attempt_id);
    expect(secondBody.redirect_url).toBe(firstBody.redirect_url);

    const attempts = await service
      .from("payment_attempts")
      .select("id")
      .eq("purchase_order_id", orderId);
    expect(attempts.data?.length).toBe(1);
  });

  it("rejects checkout on an expired order with no attempt created", async () => {
    const teacher = await createTeacher();
    const orderId = await insertPendingOrder(
      teacher,
      "topup_500",
      new Date(Date.now() - 60_000).toISOString(),
    );
    const response = await handleCreateCheckoutSession(checkoutRequest(teacher.accessToken), orderId);
    expect(response.status).toBe(409);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("ORDER_NOT_CHECKOUTABLE");

    const attempts = await service
      .from("payment_attempts")
      .select("id")
      .eq("purchase_order_id", orderId);
    expect(attempts.data?.length ?? 0).toBe(0);
  });

  it("forbids checkout of another teacher's order", async () => {
    const owner = await createTeacher();
    const other = await createTeacher();
    const orderId = await insertPendingOrder(
      owner,
      "topup_500",
      new Date(Date.now() + 30 * 60_000).toISOString(),
    );
    const response = await handleCreateCheckoutSession(checkoutRequest(other.accessToken), orderId);
    expect(response.status).toBe(403);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("ORDER_FORBIDDEN");
  });

  it("returns 404 for a missing order", async () => {
    const teacher = await createTeacher();
    const response = await handleCreateCheckoutSession(checkoutRequest(teacher.accessToken), randomUUID());
    expect(response.status).toBe(404);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("ORDER_NOT_FOUND");
  });

  it("marks the attempt failed when the gateway returns FAILED", async () => {
    const teacher = await createTeacher();
    const orderId = await insertPendingOrder(
      teacher,
      "topup_500",
      new Date(Date.now() + 30 * 60_000).toISOString(),
    );
    const failingProvider: HostedCheckoutProvider = {
      provider: "sslcommerz",
      async createHostedCheckout() {
        throw new Error("test_forced_failure");
      },
    };
    const result = await initiateCheckoutSession({
      service,
      provider: failingProvider,
      order: { id: orderId, amount_paisa: 100_000, item_snapshot: buildSnapshot("topup_500") },
      teacher: { name: "T", email: "t@example.com", phone: "01700000000" },
      baseUrl: "http://localhost:3000",
    });
    expect(result.ok).toBe(false);

    const attempts = await service
      .from("payment_attempts")
      .select("status")
      .eq("purchase_order_id", orderId);
    expect(attempts.data?.length).toBe(1);
    expect(attempts.data?.[0]?.status).toBe("failed");
  });
});
