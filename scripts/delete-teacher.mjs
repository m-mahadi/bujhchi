// Deletes a teacher account and ALL of its data (batches, assignments,
// deliveries, submissions, answers, demo students, plan periods, auth users).
// FK-ordered. Destructive — run intentionally:
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/delete-teacher.mjs <teacher_email>
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const email = process.argv[2];
if (!url || !key || !email) {
  console.error("usage: node scripts/delete-teacher.mjs <teacher_email>");
  process.exit(1);
}
const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });

const ids = (rows, k = "id") => (rows ?? []).map((r) => r[k]);
async function del(label, q) {
  const { error } = await q;
  console.log(error ? `  x ${label}: ${error.message}` : `  - ${label}`);
}

async function main() {
  const t = await db.from("teachers").select("id, auth_user_id, full_name").eq("email", email).maybeSingle();
  if (t.error || !t.data) {
    console.error("teacher not found:", email, t.error?.message ?? "");
    process.exit(1);
  }
  const teacherId = t.data.id;
  console.log(`Deleting teacher ${t.data.full_name} <${email}> (${teacherId})`);

  const batches = await db.from("batches").select("id").eq("teacher_id", teacherId);
  const assignments = await db.from("assignments").select("id").eq("teacher_id", teacherId);
  const deliveries = await db.from("assignment_deliveries").select("id").eq("teacher_id", teacherId);
  const batchIds = ids(batches.data);
  const assignmentIds = ids(assignments.data);
  const deliveryIds = ids(deliveries.data);

  // Demo students enrolled in this teacher's batches (clean them up too).
  let studentIds = [];
  if (batchIds.length) {
    const enr = await db.from("enrollments").select("student_id").in("batch_id", batchIds);
    studentIds = [...new Set(ids(enr.data, "student_id"))];
  }

  // 1. grading-side rows
  await del("submission_answers", db.from("submission_answers").delete().eq("teacher_id", teacherId));
  await del("submissions", db.from("submissions").delete().eq("teacher_id", teacherId));
  if (deliveryIds.length)
    await del("delivery_grading_snapshot", db.from("delivery_grading_snapshot").delete().in("assignment_delivery_id", deliveryIds));
  await del("assignment_deliveries", db.from("assignment_deliveries").delete().eq("teacher_id", teacherId));
  if (assignmentIds.length)
    await del("assignment_questions", db.from("assignment_questions").delete().in("assignment_id", assignmentIds));
  await del("assignments", db.from("assignments").delete().eq("teacher_id", teacherId));

  // 2. classroom rows
  if (batchIds.length) await del("enrollments", db.from("enrollments").delete().in("batch_id", batchIds));
  await del("batches", db.from("batches").delete().eq("teacher_id", teacherId));
  await del("teacher_plan_periods", db.from("teacher_plan_periods").delete().eq("teacher_id", teacherId));

  // 3. demo students (rows + auth users)
  for (const sid of studentIds) {
    const s = await db.from("students").select("auth_user_id, email").eq("id", sid).maybeSingle();
    if (!s.data) continue;
    if (!/@bujhchi\.demo$/.test(s.data.email ?? "")) {
      console.log(`  ! skipping non-demo student ${s.data.email}`);
      continue;
    }
    await db.from("auth_user_roles").delete().eq("auth_user_id", s.data.auth_user_id);
    await db.from("students").delete().eq("id", sid);
    await db.auth.admin.deleteUser(s.data.auth_user_id).catch(() => {});
  }
  console.log(`  - cleaned ${studentIds.length} demo students`);

  // 4. teacher row + auth
  await del("teachers", db.from("teachers").delete().eq("id", teacherId));
  await del("auth_user_roles", db.from("auth_user_roles").delete().eq("auth_user_id", t.data.auth_user_id));
  const au = await db.auth.admin.deleteUser(t.data.auth_user_id).catch((e) => ({ error: e }));
  console.log(au?.error ? `  x auth user: ${au.error.message}` : "  - auth user");

  console.log("DONE.");
}

main().catch((e) => {
  console.error("unexpected:", e.message ?? e);
  process.exit(1);
});
