import { createServiceSupabaseClient } from "../api/supabase";

// Block 39 — admin support read views.
//
// These loaders back the admin dashboard's read-only pages. Page-level access
// is already gated to active admins by the /admin layout (cookie session), so
// the loaders use the service-role client directly — most of these tables are
// admin-only or service-only under RLS. No mutation happens here.

export type TeacherSupportView = {
  teacher: {
    id: string;
    full_name: string;
    email: string;
    account_status: string;
    created_at: string;
  };
  spendable_balance: number;
  admin_credit_balance: number;
  plan_periods: {
    id: string;
    status: string;
    started_at: string;
    expires_at: string;
    included_credits_granted: number;
    revoked_at: string | null;
  }[];
  credit_lots: {
    id: string;
    origin: string;
    granted_amount: number;
    remaining_amount: number;
    status: string;
    expires_at: string;
  }[];
  orders: {
    id: string;
    purchase_type: string;
    amount_paisa: number;
    status: string;
    created_at: string;
    paid_at: string | null;
    has_fulfillment: boolean;
  }[];
  deliveries: {
    id: string;
    status: string;
    deadline: string | null;
    created_at: string;
  }[];
  feature_flags: { flag_key: string; enabled: boolean }[];
};

export type StudentSupportView = {
  student: {
    id: string;
    full_name: string;
    email: string;
    account_status: string;
    created_at: string;
    has_used_trial: boolean;
  };
  enrollments: {
    id: string;
    batch_id: string;
    batch_name: string;
    status: string;
    joined_at: string | null;
  }[];
  submissions: {
    id: string;
    assignment_delivery_id: string;
    status: string;
    created_at: string;
  }[];
  paper_packs: {
    id: string;
    papers_purchased: number;
    papers_remaining: number;
    status: string;
    purchase_order_id: string | null;
    purchased_at: string;
    expires_at: string;
  }[];
  active_papers_remaining: number;
  self_practice_sessions: {
    id: string;
    funding_type: string;
    setup_status: string;
    status: string;
    created_at: string;
  }[];
  failed_self_practice_count: number;
};

export type LookupResult<T> = { status: "ok"; data: T } | { status: "not_found" };

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function loadTeacherSupportView(
  email: string,
): Promise<LookupResult<TeacherSupportView>> {
  const service = createServiceSupabaseClient();

  const teacher = await service
    .from("teachers")
    .select("id, full_name, email, account_status, created_at")
    .ilike("email", normalizeEmail(email))
    .maybeSingle();
  if (teacher.error) throw teacher.error;
  if (!teacher.data) return { status: "not_found" };

  const teacherId = teacher.data.id;

  const [plans, lots, clawbacks, orders, deliveries, flags] = await Promise.all([
    service
      .from("teacher_plan_periods")
      .select("id, status, started_at, expires_at, included_credits_granted, revoked_at")
      .eq("teacher_id", teacherId)
      .order("started_at", { ascending: false }),
    service
      .from("credit_lots")
      .select("id, origin, granted_amount, remaining_amount, status, expires_at")
      .eq("teacher_id", teacherId)
      .order("expires_at", { ascending: true }),
    service
      .from("credit_transactions")
      .select("delta_amount")
      .eq("teacher_id", teacherId)
      .eq("transaction_type", "clawback"),
    service
      .from("purchase_orders")
      .select("id, purchase_type, amount_paisa, status, created_at, paid_at")
      .eq("teacher_id", teacherId)
      .order("created_at", { ascending: false })
      .limit(20),
    service
      .from("assignment_deliveries")
      .select("id, status, deadline, created_at")
      .eq("teacher_id", teacherId)
      .order("created_at", { ascending: false })
      .limit(10),
    service
      .from("teacher_feature_flags")
      .select("flag_key, enabled")
      .eq("teacher_id", teacherId),
  ]);
  if (plans.error) throw plans.error;
  if (lots.error) throw lots.error;
  if (clawbacks.error) throw clawbacks.error;
  if (orders.error) throw orders.error;
  if (deliveries.error) throw deliveries.error;
  if (flags.error) throw flags.error;

  const orderIds = (orders.data ?? []).map((o) => o.id);
  const fulfilledOrderIds = new Set<string>();
  if (orderIds.length > 0) {
    const fulfillments = await service
      .from("fulfillments")
      .select("purchase_order_id")
      .in("purchase_order_id", orderIds);
    if (fulfillments.error) throw fulfillments.error;
    for (const row of fulfillments.data ?? []) {
      fulfilledOrderIds.add(row.purchase_order_id);
    }
  }

  const spendable = (lots.data ?? [])
    .filter((lot) => lot.status === "active")
    .reduce((sum, lot) => sum + lot.remaining_amount, 0);
  const adminCreditBalance =
    (lots.data ?? []).reduce((sum, lot) => sum + lot.remaining_amount, 0) +
    (clawbacks.data ?? []).reduce((sum, tx) => sum + tx.delta_amount, 0);

  return {
    status: "ok",
    data: {
      teacher: teacher.data,
      spendable_balance: spendable,
      admin_credit_balance: adminCreditBalance,
      plan_periods: plans.data ?? [],
      credit_lots: lots.data ?? [],
      orders: (orders.data ?? []).map((o) => ({
        ...o,
        has_fulfillment: fulfilledOrderIds.has(o.id),
      })),
      deliveries: deliveries.data ?? [],
      feature_flags: flags.data ?? [],
    },
  };
}

export async function loadStudentSupportView(
  email: string,
): Promise<LookupResult<StudentSupportView>> {
  const service = createServiceSupabaseClient();

  const student = await service
    .from("students")
    .select("id, full_name, email, account_status, created_at, has_used_trial")
    .ilike("email", normalizeEmail(email))
    .maybeSingle();
  if (student.error) throw student.error;
  if (!student.data) return { status: "not_found" };

  const studentId = student.data.id;

  const [enrollments, submissions, paperPacks, selfPractice] = await Promise.all([
    service
      .from("enrollments")
      .select("id, batch_id, status, joined_at")
      .eq("student_id", studentId)
      .order("created_at", { ascending: false }),
    service
      .from("submissions")
      .select("id, assignment_delivery_id, status, created_at")
      .eq("student_id", studentId)
      .order("created_at", { ascending: false })
      .limit(20),
    service
      .from("paper_packs")
      .select("id, papers_purchased, papers_remaining, status, purchase_order_id, purchased_at, expires_at")
      .eq("student_id", studentId)
      .order("purchased_at", { ascending: false }),
    service
      .from("self_practice_sessions")
      .select("id, funding_type, setup_status, status, created_at")
      .eq("student_id", studentId)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);
  if (enrollments.error) throw enrollments.error;
  if (submissions.error) throw submissions.error;
  if (paperPacks.error) throw paperPacks.error;
  if (selfPractice.error) throw selfPractice.error;

  const nowMs = Date.now();
  const activePapersRemaining = (paperPacks.data ?? [])
    .filter((pack) => pack.status === "active" && new Date(pack.expires_at).getTime() > nowMs)
    .reduce((sum, pack) => sum + pack.papers_remaining, 0);
  const failedSelfPracticeCount = (selfPractice.data ?? []).filter(
    (s) => s.setup_status === "setup_failed",
  ).length;

  const batchIds = [...new Set((enrollments.data ?? []).map((e) => e.batch_id))];
  const batchNameById = new Map<string, string>();
  if (batchIds.length > 0) {
    const batches = await service.from("batches").select("id, name").in("id", batchIds);
    if (batches.error) throw batches.error;
    for (const b of batches.data ?? []) batchNameById.set(b.id, b.name);
  }

  return {
    status: "ok",
    data: {
      student: student.data,
      enrollments: (enrollments.data ?? []).map((e) => ({
        ...e,
        batch_name: batchNameById.get(e.batch_id) ?? "Unknown batch",
      })),
      submissions: submissions.data ?? [],
      paper_packs: paperPacks.data ?? [],
      active_papers_remaining: activePapersRemaining,
      self_practice_sessions: selfPractice.data ?? [],
      failed_self_practice_count: failedSelfPracticeCount,
    },
  };
}

export type FulfillmentAttentionView = {
  failed_fulfillments: {
    id: string;
    purchase_order_id: string;
    status: string;
    fulfillment_type: string;
    created_at: string;
  }[];
  paid_orders_without_fulfillment: {
    id: string;
    teacher_id: string | null;
    teacher_full_name: string | null;
    teacher_email: string | null;
    purchase_type: string;
    amount_paisa: number;
    paid_at: string | null;
  }[];
};

export async function loadFulfillmentsNeedingAttention(): Promise<FulfillmentAttentionView> {
  const service = createServiceSupabaseClient();

  const [failed, paidOrders, allFulfillments] = await Promise.all([
    service
      .from("fulfillments")
      .select("id, purchase_order_id, status, fulfillment_type, created_at")
      .in("status", ["pending_fulfillment", "failed_needs_admin"])
      .order("created_at", { ascending: false })
      .limit(50),
    service
      .from("purchase_orders")
      .select("id, teacher_id, purchase_type, amount_paisa, paid_at")
      .eq("status", "paid")
      .order("paid_at", { ascending: false })
      .limit(100),
    service.from("fulfillments").select("purchase_order_id"),
  ]);
  if (failed.error) throw failed.error;
  if (paidOrders.error) throw paidOrders.error;
  if (allFulfillments.error) throw allFulfillments.error;

  const fulfilled = new Set((allFulfillments.data ?? []).map((f) => f.purchase_order_id));
  const missingOrders = (paidOrders.data ?? []).filter((o) => !fulfilled.has(o.id));
  const teacherIds = [...new Set(missingOrders.map((o) => o.teacher_id).filter((id): id is string => Boolean(id)))];
  const teachersById = new Map<string, { full_name: string; email: string }>();

  if (teacherIds.length > 0) {
    const teachers = await service
      .from("teachers")
      .select("id, full_name, email")
      .in("id", teacherIds);
    if (teachers.error) throw teachers.error;
    for (const teacher of teachers.data ?? []) {
      teachersById.set(teacher.id, { full_name: teacher.full_name, email: teacher.email });
    }
  }

  return {
    failed_fulfillments: failed.data ?? [],
    paid_orders_without_fulfillment: missingOrders.map((o) => {
      const teacher = o.teacher_id ? teachersById.get(o.teacher_id) : null;
      return {
        ...o,
        teacher_full_name: teacher?.full_name ?? null,
        teacher_email: teacher?.email ?? null,
      };
    }),
  };
}

export type AuditLogEntry = {
  id: string;
  admin_user_id: string | null;
  action_type: string;
  target_entity_type: string | null;
  target_entity_id: string | null;
  notes: string | null;
  created_at: string;
  admin_email?: string | null;
  admin_full_name?: string | null;
  target_email?: string | null;
  target_full_name?: string | null;
};

/** Audit rows touching a given entity OR written by a given admin (whichever filter is set). */
export async function loadAuditLog(filter: {
  targetId?: string;
  adminId?: string;
  limit?: number;
  offset?: number;
}): Promise<AuditLogEntry[]> {
  const service = createServiceSupabaseClient();
  const limit = Math.min(filter.limit ?? 50, 200);
  const offset = Math.max(filter.offset ?? 0, 0);
  let query = service
    .from("admin_audit_logs")
    .select("id, admin_user_id, action_type, target_entity_type, target_entity_id, notes, created_at")
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (filter.targetId) {
    query = query.eq("target_entity_id", filter.targetId);
  } else if (filter.adminId) {
    query = query.eq("admin_user_id", filter.adminId);
  }

  const rows = await query;
  if (rows.error) throw rows.error;
  const entries = rows.data ?? [];

  const adminIds = [
    ...new Set(entries.map((entry) => entry.admin_user_id).filter((id): id is string => Boolean(id))),
  ];
  const adminById = new Map<string, { full_name: string; email: string }>();
  if (adminIds.length > 0) {
    const admins = await service
      .from("admin_users")
      .select("id, full_name, email")
      .in("id", adminIds);
    if (admins.error) throw admins.error;
    for (const admin of admins.data ?? []) {
      adminById.set(admin.id, { full_name: admin.full_name, email: admin.email });
    }
  }

  const targetById = new Map<string, { full_name: string; email: string }>();
  const teacherTargetIds = entries
    .filter((entry) => entry.target_entity_type === "teacher" && entry.target_entity_id)
    .map((entry) => entry.target_entity_id as string);
  if (teacherTargetIds.length > 0) {
    const teachers = await service
      .from("teachers")
      .select("id, full_name, email")
      .in("id", [...new Set(teacherTargetIds)]);
    if (teachers.error) throw teachers.error;
    for (const teacher of teachers.data ?? []) {
      targetById.set(teacher.id, { full_name: teacher.full_name, email: teacher.email });
    }
  }

  const studentTargetIds = entries
    .filter((entry) => entry.target_entity_type === "student" && entry.target_entity_id)
    .map((entry) => entry.target_entity_id as string);
  if (studentTargetIds.length > 0) {
    const students = await service
      .from("students")
      .select("id, full_name, email")
      .in("id", [...new Set(studentTargetIds)]);
    if (students.error) throw students.error;
    for (const student of students.data ?? []) {
      targetById.set(student.id, { full_name: student.full_name, email: student.email });
    }
  }

  const adminTargetIds = entries
    .filter((entry) => ["admin", "admin_user"].includes(entry.target_entity_type ?? "") && entry.target_entity_id)
    .map((entry) => entry.target_entity_id as string);
  if (adminTargetIds.length > 0) {
    const admins = await service
      .from("admin_users")
      .select("id, full_name, email")
      .in("id", [...new Set(adminTargetIds)]);
    if (admins.error) throw admins.error;
    for (const admin of admins.data ?? []) {
      targetById.set(admin.id, { full_name: admin.full_name, email: admin.email });
    }
  }

  return entries.map((entry) => {
    const admin = entry.admin_user_id ? adminById.get(entry.admin_user_id) : null;
    const target = entry.target_entity_id ? targetById.get(entry.target_entity_id) : null;
    return {
      ...entry,
      admin_email: admin?.email ?? null,
      admin_full_name: admin?.full_name ?? null,
      target_email: target?.email ?? null,
      target_full_name: target?.full_name ?? null,
    };
  });
}

export type AdminUserRow = {
  id: string;
  full_name: string;
  email: string;
  status: string;
  created_at: string;
};

export async function loadAdminUsers(): Promise<AdminUserRow[]> {
  const service = createServiceSupabaseClient();
  const rows = await service
    .from("admin_users")
    .select("id, full_name, email, status, created_at")
    .order("created_at", { ascending: false });
  if (rows.error) throw rows.error;
  return rows.data ?? [];
}

export type DeadLetterJob = {
  msg_id: number;
  enqueued_at: string;
  read_ct: number;
  code: string | null;
  run_id: string | null;
  answer_upload_id: string | null;
  correlation_id: string | null;
};

export async function loadDeadLetterJobs(limit = 50): Promise<DeadLetterJob[]> {
  const service = createServiceSupabaseClient();
  const rows = await service.rpc("admin_list_dead_letter_grading_jobs", { p_limit: limit });
  if (rows.error) throw rows.error;
  return (rows.data ?? []).map((r) => ({
    msg_id: Number(r.msg_id),
    enqueued_at: r.enqueued_at,
    read_ct: r.read_ct,
    code: r.code,
    run_id: r.run_id,
    answer_upload_id: r.answer_upload_id,
    correlation_id: r.correlation_id,
  }));
}
