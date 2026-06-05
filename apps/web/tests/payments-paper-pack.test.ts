import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

import type { Database, Json } from "@bujhchi/db";
import type { OrderItemSnapshot } from "@bujhchi/contracts";
import { resolvePriceBookEntry } from "@bujhchi/contracts";
import { signSslcommerzIpnPayload } from "@bujhchi/integrations";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { handleCreateOrder } from "../src/lib/payments/create-order";
import { handleCreateCheckoutSession, initiateCheckoutSession } from "../src/lib/payments/checkout";
import { handleSslcommerzWebhook } from "../src/lib/payments/webhook";

type Client = SupabaseClient<Database>;

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const password = "test-password-123";
const STORE_PASSWD = "block41-test-store-passwd";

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
  const email = `block41-teacher-${randomUUID().slice(0, 8)}@example.com`;
  createdEmails.add(email);
  const authUser = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (authUser.error || !authUser.data.user) {
    throw new Error(authUser.error?.message ?? "failed to create teacher auth user");
  }
  const rpc = await service.rpc("create_signup_identity", {
    p_auth_user_id: authUser.data.user.id,
    p_role: "teacher",
    p_full_name: "Block 41 Teacher",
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

interface Student {
  studentId: string;
  userId: string;
  accessToken: string;
}

async function createStudent(): Promise<Student> {
  const email = `block41-student-${randomUUID().slice(0, 8)}@example.com`;
  createdEmails.add(email);
  const authUser = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (authUser.error || !authUser.data.user) {
    throw new Error(authUser.error?.message ?? "failed to create student auth user");
  }
  const rpc = await service.rpc("create_signup_identity", {
    p_auth_user_id: authUser.data.user.id,
    p_role: "student",
    p_full_name: "Block 41 Student",
    p_email: email,
  });
  if (rpc.error || !rpc.data?.[0]) {
    throw new Error(rpc.error?.message ?? "failed to create student profile");
  }
  return {
    studentId: rpc.data[0].profile_id,
    userId: authUser.data.user.id,
    accessToken: await signIn(email),
  };
}

function buildSnapshot(productType: string): OrderItemSnapshot {
  const resolved = resolvePriceBookEntry(productType);
  if (!resolved) throw new Error(`unknown product_type ${productType}`);
  const { entry, version } = resolved;
  // papers_total and payer_type will be added to OrderItemSnapshot by the
  // Block 41 implementation. Until then, the cast is intentional.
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
    papers_total: (entry as unknown as { papers_total?: number }).papers_total ?? null,
    payer_type: "self",
  } as OrderItemSnapshot;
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

interface IpnOptions {
  status?: string;
  amountTaka?: string;
  tranId?: string;
  valId?: string;
}

interface OrderFixture {
  orderId: string;
  paymentAttemptId: string;
  amountPaisa: number;
}

async function seedStudentPendingOrder(student: Student, productType: string): Promise<OrderFixture> {
  const snapshot = buildSnapshot(productType);
  const order = await service
    .from("purchase_orders")
    .insert({
      beneficiary_auth_user_id: student.userId,
      beneficiary_type: "student",
      student_id: student.studentId,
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

async function getPaperPackCountForOrder(orderId: string): Promise<number> {
  const rows = await service.from("paper_packs").select("id").eq("purchase_order_id", orderId);
  return rows.data?.length ?? 0;
}

async function getPaperPackForStudent(studentId: string): Promise<{ papers_remaining: number } | null> {
  const rows = await service
    .from("paper_packs")
    .select("papers_remaining")
    .eq("student_id", studentId);
  return rows.data?.[0] ?? null;
}

async function getPaperPacksForStudent(studentId: string): Promise<{ papers_remaining: number }[]> {
  const rows = await service
    .from("paper_packs")
    .select("papers_remaining")
    .eq("student_id", studentId);
  return rows.data ?? [];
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
  const student = await service.from("students").select("id").eq("auth_user_id", match.id).maybeSingle();
  if (student.data?.id) {
    const orders =
      (await service.from("purchase_orders").select("id").eq("student_id", student.data.id)).data ?? [];
    const orderIds = orders.map((row) => row.id);
    if (orderIds.length > 0) {
      await service.from("fulfillments").delete().in("purchase_order_id", orderIds);
      await service.from("paper_packs").delete().in("purchase_order_id", orderIds);
      await service.from("payment_attempts").delete().in("purchase_order_id", orderIds);
      await service.from("purchase_orders").delete().in("id", orderIds);
    }
  }
  await service.from("students").delete().eq("auth_user_id", match.id);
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
  await service.from("idempotency_keys").delete().like("scope", "payments.orders.create%");
  for (const email of createdEmails) {
    await cleanupEmail(email);
  }
  createdEmails.clear();
});

describe("Block 41: Paper pack purchase + fulfillment behavioral chains", () => {
  it("chain 1: student buys paper_pack_3 → order → checkout → webhook fulfillment → one pack row", async () => {
    const student = await createStudent();
    const key = randomUUID();

    const orderRes = await handleCreateOrder(
      orderRequest({ product_type: "paper_pack_3" }, { token: student.accessToken, idempotencyKey: key }),
    );
    expect(orderRes.status).toBe(201);
    const orderBody = (await orderRes.json()) as Record<string, unknown>;
    expect(orderBody.product_type).toBe("paper_pack_3");
    expect(orderBody.papers_total).toBe(3);
    expect(orderBody.amount_paisa).toBe(39_900);
    expect(orderBody.status).toBe("pending");
    const orderId = orderBody.order_id as string;

    const checkoutRes = await handleCreateCheckoutSession(checkoutRequest(student.accessToken), orderId);
    expect(checkoutRes.status).toBe(201);
    const checkoutBody = (await checkoutRes.json()) as { payment_attempt_id: string; redirect_url: string };
    expect(checkoutBody.redirect_url).toContain("EasyCheckOut");
    expect(typeof checkoutBody.payment_attempt_id).toBe("string");

    const fixture: OrderFixture = {
      orderId,
      paymentAttemptId: checkoutBody.payment_attempt_id,
      amountPaisa: 39_900,
    };
    const ipn = buildSignedIpn(fixture);
    const webhookRes = await invoke(ipn);
    expect(webhookRes.status).toBe(200);
    expect(((await webhookRes.json()) as { status: string }).status).toBe("fulfilled");

    const packs = await getPaperPacksForStudent(student.studentId);
    expect(packs).toHaveLength(1);
    expect(packs[0]?.papers_remaining).toBe(3);

    const orderRow = await service
      .from("purchase_orders")
      .select("status")
      .eq("id", orderId)
      .single();
    expect(orderRow.data?.status).toBe("paid");

    // Finding 2: verify exactly one fulfillments row with paper_pack type and non-null paper_pack_id
    const fulfillments = await service
      .from("fulfillments")
      .select("fulfillment_type, paper_pack_id, status")
      .eq("purchase_order_id", orderId);
    expect(fulfillments.data?.length).toBe(1);
    expect(fulfillments.data?.[0]?.fulfillment_type).toBe("paper_pack");
    expect(fulfillments.data?.[0]?.paper_pack_id).not.toBeNull();
    expect(fulfillments.data?.[0]?.status).toBe("fulfilled");

    // Finding 3: no credit leakage — student order must not produce credit rows
    const creditLots = await service
      .from("credit_lots")
      .select("id")
      .eq("purchase_order_id", orderId);
    expect(creditLots.data?.length ?? 0).toBe(0);

    const teacherPlanPeriods = await service
      .from("teacher_plan_periods")
      .select("id")
      .eq("teacher_id", student.studentId);
    expect(teacherPlanPeriods.data?.length ?? 0).toBe(0);

    const lotsForStudent = await service
      .from("credit_lots")
      .select("id")
      .eq("teacher_id", student.studentId);
    const lotIds = (lotsForStudent.data ?? []).map((r) => r.id);
    if (lotIds.length > 0) {
      const txns = await service
        .from("credit_transactions")
        .select("id")
        .in("credit_lot_id", lotIds);
      expect(txns.data?.length ?? 0).toBe(0);
    }

    // Finding 5: DB item_snapshot must carry papers_total and payer_type
    const snapshotRow = await service
      .from("purchase_orders")
      .select("item_snapshot")
      .eq("id", orderId)
      .single();
    const snapshot = snapshotRow.data?.item_snapshot as Record<string, unknown> | null;
    expect(snapshot).not.toBeNull();
    expect(snapshot!.papers_total).toBe(3);
    expect(snapshot!.payer_type).toBe("self");
  });

  it("chain 2: webhook replay (same IPN + different tran_id) → still exactly one paper_packs row", async () => {
    const student = await createStudent();
    const fixture = await seedStudentPendingOrder(student, "paper_pack_3");
    const ipn = buildSignedIpn(fixture);

    const first = await invoke(ipn);
    expect(first.status).toBe(200);
    expect(((await first.json()) as { status: string }).status).toBe("fulfilled");

    const replay = await invoke(ipn);
    expect(replay.status).toBe(200);
    expect(((await replay.json()) as { status: string }).status).toBe("already_fulfilled");

    const retry = buildSignedIpn(fixture, { tranId: randomUUID(), valId: randomUUID() });
    const second = await invoke(retry);
    expect(second.status).toBe(200);
    expect(((await second.json()) as { status: string }).status).toBe("already_fulfilled");

    const count = await getPaperPackCountForOrder(fixture.orderId);
    expect(count).toBe(1);
  });

  it("chain 3: order create idempotent — same Idempotency-Key returns identical order_id", async () => {
    const student = await createStudent();
    const key = randomUUID();

    const first = await handleCreateOrder(
      orderRequest({ product_type: "paper_pack_5" }, { token: student.accessToken, idempotencyKey: key }),
    );
    expect(first.status).toBe(201);
    const firstBody = (await first.json()) as { order_id: string; papers_total: number };
    expect(firstBody.papers_total).toBe(5);

    const second = await handleCreateOrder(
      orderRequest({ product_type: "paper_pack_5" }, { token: student.accessToken, idempotencyKey: key }),
    );
    expect(second.status).toBe(201);
    const secondBody = (await second.json()) as { order_id: string };
    expect(secondBody.order_id).toBe(firstBody.order_id);

    const orderCount = await service
      .from("purchase_orders")
      .select("id")
      .eq("id", firstBody.order_id);
    expect(orderCount.data?.length).toBe(1);
  });

  it("chain 4: teacher cannot buy paper_pack_3 (403); control: teacher topup_500 → 201", async () => {
    const teacher = await createTeacher();

    const forbiddenRes = await handleCreateOrder(
      orderRequest({ product_type: "paper_pack_3" }, { token: teacher.accessToken, idempotencyKey: randomUUID() }),
    );
    expect(forbiddenRes.status).toBe(403);
    const forbiddenBody = (await forbiddenRes.json()) as { error: { code: string } };
    expect(forbiddenBody.error.code).toBe("PRODUCT_ROLE_FORBIDDEN");

    const controlRes = await handleCreateOrder(
      orderRequest({ product_type: "topup_500" }, { token: teacher.accessToken, idempotencyKey: randomUUID() }),
    );
    expect(controlRes.status).toBe(201);
  });

  it("chain 5: student cannot buy topup_500 (403); control: student paper_pack_10 → 201", async () => {
    const student = await createStudent();

    const forbiddenRes = await handleCreateOrder(
      orderRequest({ product_type: "topup_500" }, { token: student.accessToken, idempotencyKey: randomUUID() }),
    );
    expect(forbiddenRes.status).toBe(403);
    const forbiddenBody = (await forbiddenRes.json()) as { error: { code: string } };
    expect(forbiddenBody.error.code).toBe("PRODUCT_ROLE_FORBIDDEN");

    const controlRes = await handleCreateOrder(
      orderRequest({ product_type: "paper_pack_10" }, { token: student.accessToken, idempotencyKey: randomUUID() }),
    );
    expect(controlRes.status).toBe(201);
    const controlBody = (await controlRes.json()) as Record<string, unknown>;
    expect(controlBody.papers_total).toBe(10);
    expect(controlBody.amount_paisa).toBe(99_900);
  });

  it("chain 6: unknown product_type 'paper_pack_7' → 400 INVALID_PRODUCT_TYPE; control paper_pack_5 → 201", async () => {
    const student = await createStudent();

    const badRes = await handleCreateOrder(
      orderRequest({ product_type: "paper_pack_7" }, { token: student.accessToken, idempotencyKey: randomUUID() }),
    );
    expect(badRes.status).toBe(400);
    const badBody = (await badRes.json()) as { error: { code: string } };
    expect(badBody.error.code).toBe("INVALID_PRODUCT_TYPE");

    const goodRes = await handleCreateOrder(
      orderRequest({ product_type: "paper_pack_5" }, { token: student.accessToken, idempotencyKey: randomUUID() }),
    );
    expect(goodRes.status).toBe(201);
  });

  it("chain 7: external payer does not change beneficiary — pack belongs to the student", async () => {
    const student = await createStudent();

    const orderRes = await handleCreateOrder(
      orderRequest(
        { product_type: "paper_pack_3", payer_type: "external" },
        { token: student.accessToken, idempotencyKey: randomUUID() },
      ),
    );
    expect(orderRes.status).toBe(201);
    const orderBody = (await orderRes.json()) as Record<string, unknown>;
    expect(orderBody.papers_total).toBe(3);
    expect(orderBody.status).toBe("pending");
    const orderId = orderBody.order_id as string;

    const checkoutRes = await handleCreateCheckoutSession(checkoutRequest(student.accessToken), orderId);
    expect(checkoutRes.status).toBe(201);
    const checkoutBody = (await checkoutRes.json()) as { payment_attempt_id: string; redirect_url: string };

    const fixture: OrderFixture = {
      orderId,
      paymentAttemptId: checkoutBody.payment_attempt_id,
      amountPaisa: 39_900,
    };
    const ipn = buildSignedIpn(fixture);
    const webhookRes = await invoke(ipn);
    expect(webhookRes.status).toBe(200);

    const packs = await getPaperPacksForStudent(student.studentId);
    expect(packs).toHaveLength(1);
    expect(packs[0]?.papers_remaining).toBe(3);
  });

  it("chain 8: student cannot check out a teacher's order (403); control: student checks out own order", async () => {
    const teacher = await createTeacher();
    const student = await createStudent();

    const teacherOrderRes = await handleCreateOrder(
      orderRequest({ product_type: "topup_500" }, { token: teacher.accessToken, idempotencyKey: randomUUID() }),
    );
    expect(teacherOrderRes.status).toBe(201);
    const teacherOrderId = ((await teacherOrderRes.json()) as { order_id: string }).order_id;

    const crossRoleRes = await handleCreateCheckoutSession(
      checkoutRequest(student.accessToken),
      teacherOrderId,
    );
    expect(crossRoleRes.status).toBe(403);
    const crossRoleBody = (await crossRoleRes.json()) as { error: { code: string } };
    expect(crossRoleBody.error.code).toBe("ORDER_FORBIDDEN");

    const studentOrderRes = await handleCreateOrder(
      orderRequest({ product_type: "paper_pack_3" }, { token: student.accessToken, idempotencyKey: randomUUID() }),
    );
    expect(studentOrderRes.status).toBe(201);
    const studentOrderId = ((await studentOrderRes.json()) as { order_id: string }).order_id;

    const controlRes = await handleCreateCheckoutSession(
      checkoutRequest(student.accessToken),
      studentOrderId,
    );
    expect(controlRes.status).toBe(201);
    const controlBody = (await controlRes.json()) as { payment_attempt_id: string; redirect_url: string };
    expect(typeof controlBody.payment_attempt_id).toBe("string");
    expect(controlBody.redirect_url).toContain("EasyCheckOut");
  });
});