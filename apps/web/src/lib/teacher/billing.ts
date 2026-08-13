import { createServiceSupabaseClient } from "../api/supabase";

// Block 35 — Teacher billing view (light, web only; not behavior-tested).
//
// Shows the teacher's spendable credit balance + active plan status. Payment
// tables are select-only under RLS, so this loader uses the service-role client
// and enforces teacher_id ownership explicitly (same pattern as Full Results).
//
// "Spendable" here matches the Block 34 spend filter: only active, non-expired
// lots count (a revoked/refunded lot is excluded). The admin accounting balance
// (which may go negative) is an operator concern and is not shown here.

export type TeacherBillingData = {
  teacher_id: string;
  spendable_balance: number;
  active_plan_expires_at: string | null;
};

export type TeacherBillingResult =
  | { status: "ok"; data: TeacherBillingData }
  | { status: "not_found" };

export async function loadTeacherBilling(teacherId: string): Promise<TeacherBillingResult> {
  const service = createServiceSupabaseClient();
  const nowIso = new Date().toISOString();

  const teacher = await service.from("teachers").select("id").eq("id", teacherId).maybeSingle();
  if (teacher.error) {
    throw teacher.error;
  }
  if (!teacher.data?.id) {
    return { status: "not_found" };
  }

  const [lots, plan] = await Promise.all([
    service
      .from("credit_lots")
      .select("remaining_amount")
      .eq("teacher_id", teacherId)
      .eq("status", "active")
      .gt("expires_at", nowIso),
    service
      .from("teacher_plan_periods")
      .select("expires_at")
      .eq("teacher_id", teacherId)
      .eq("status", "active")
      .gt("expires_at", nowIso)
      .order("expires_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (lots.error) {
    throw lots.error;
  }
  if (plan.error) {
    throw plan.error;
  }

  const spendableBalance = (lots.data ?? []).reduce(
    (sum, lot) => sum + (lot.remaining_amount ?? 0),
    0,
  );

  return {
    status: "ok",
    data: {
      teacher_id: teacherId,
      spendable_balance: spendableBalance,
      active_plan_expires_at: plan.data?.expires_at ?? null,
    },
  };
}

export type TeacherReceipt = {
  id: string;
  product_name: string;
  amount_paisa: number;
  status: string;
  paid_at: string | null;
  created_at: string;
};

/** The teacher's paid/refunded orders, newest first (service client + scope —
 * purchase_orders is admin-only under RLS). */
export async function listTeacherReceipts(teacherId: string): Promise<TeacherReceipt[]> {
  const service = createServiceSupabaseClient();
  const orders = await service
    .from("purchase_orders")
    .select("id, purchase_type, item_snapshot, amount_paisa, status, paid_at, created_at")
    .eq("teacher_id", teacherId)
    .in("status", ["paid", "refunded"])
    .order("created_at", { ascending: false })
    .limit(24);
  if (orders.error) {
    throw orders.error;
  }
  return (orders.data ?? []).map((o) => {
    const snapshot = (o.item_snapshot ?? {}) as { product_type?: string };
    const productName =
      typeof snapshot.product_type === "string"
        ? snapshot.product_type.replace(/_/g, " ")
        : o.purchase_type.replace(/_/g, " ");
    return {
      id: o.id,
      product_name: productName,
      amount_paisa: o.amount_paisa,
      status: o.status,
      paid_at: o.paid_at,
      created_at: o.created_at,
    };
  });
}
