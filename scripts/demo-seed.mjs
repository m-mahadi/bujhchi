// Demo data seeder — creates a fake batch with students, a graded delivery, and
// a class-diagnosis snapshot so the teacher web UI can be explored end-to-end
// without the mobile app or grading worker. Run against the cloud project:
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/demo-seed.mjs [teacher_email]
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const teacherEmail = process.argv[2];
if (!url || !key) {
  console.error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}
if (!teacherEmail) {
  console.error("Pass the teacher email as the first argument");
  process.exit(1);
}
const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });

const ALPHABET = "BCDFGHJKMNPQRSTVWXYZ23456789";
const joinCode = Array.from({ length: 10 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join("");
const stamp = Date.now();

const STUDENTS = [
  { name: "Aisha Rahman", skill: 0.92 },
  { name: "Nadia Hossain", skill: 0.74 },
  { name: "Tanvir Ahmed", skill: 0.58 },
  { name: "Sara Iqbal", skill: 0.38 },
  { name: "Rafiq Islam", skill: 0.66 },
  { name: "Imran Khan", skill: null }, // did not submit
];

const QUESTIONS = [
  { n: "1", text: "State Newton's first law and give one everyday example.", max: 8, rubric: "1 mark law, examples..." },
  { n: "2", text: "A 2 kg block on a frictionless surface...", max: 8, rubric: "F=ma working..." },
  { n: "3", text: "Resolve the 50 N force into components.", max: 8, rubric: "sin/cos resolution..." },
  { n: "4", text: "Explain momentum conservation in the collision.", max: 8, rubric: "p before = p after..." },
  { n: "5", text: "Calculate the work done lifting the mass 3 m.", max: 8, rubric: "W = mgh, units..." },
];
const TOTAL = QUESTIONS.reduce((s, q) => s + q.max, 0);

function fail(step, error) {
  console.error(`FAILED at ${step}:`, error?.message ?? error);
  process.exit(1);
}

async function main() {
  // Teacher
  const t = await db.from("teachers").select("id, full_name").eq("email", teacherEmail).maybeSingle();
  if (t.error || !t.data) fail("teacher lookup", t.error ?? "teacher not found: " + teacherEmail);
  const teacherId = t.data.id;
  console.log("teacher:", t.data.full_name, teacherId);

  // Students (auth user + profile + active enrollment later)
  const students = [];
  for (let i = 0; i < STUDENTS.length; i++) {
    const s = STUDENTS[i];
    const email = `demo.${stamp}.${i}@bujhchi.demo`;
    const created = await db.auth.admin.createUser({ email, password: `Demo-${randomUUID()}`, email_confirm: true });
    if (created.error || !created.data.user) fail("createUser " + email, created.error);
    const authId = created.data.user.id;
    const prof = await db.rpc("create_signup_identity", {
      p_auth_user_id: authId,
      p_role: "student",
      p_full_name: s.name,
      p_email: email,
    });
    if (prof.error || !prof.data?.[0]?.profile_id) fail("create_signup_identity " + s.name, prof.error);
    students.push({ id: prof.data[0].profile_id, name: s.name, skill: s.skill });
  }
  console.log("students:", students.length);

  // Batch
  const batch = await db
    .from("batches")
    .insert({ teacher_id: teacherId, name: "Demo · AS Physics (Sat 4 PM)", subject: "Physics", join_code: joinCode, status: "active" })
    .select("id")
    .single();
  if (batch.error) fail("batch insert", batch.error);
  const batchId = batch.data.id;

  // Enrollments (all active)
  const now = new Date().toISOString();
  const enr = await db.from("enrollments").insert(
    students.map((s) => ({
      student_id: s.id, batch_id: batchId, status: "active",
      requested_at: now, responded_at: now, joined_at: now, last_activated_at: now,
    })),
  );
  if (enr.error) fail("enrollments insert", enr.error);

  // Assignment (ready + confirmed). qp/ms paths are NOT NULL — use demo placeholders.
  const asg = await db
    .from("assignments")
    .insert({
      teacher_id: teacherId, title: "Mechanics — Forces & Motion", subject: "Physics",
      qp_storage_path: "demo/question-paper.pdf", ms_storage_path: "demo/mark-scheme.pdf",
      status: "ready", extraction_status: "confirmed", total_max_marks: TOTAL,
    })
    .select("id")
    .single();
  if (asg.error) fail("assignment insert", asg.error);
  const assignmentId = asg.data.id;

  // Questions (must be inserted BEFORE the delivery exists — freeze trigger)
  const qIns = await db
    .from("assignment_questions")
    .insert(
      QUESTIONS.map((q, i) => ({
        assignment_id: assignmentId, question_number: q.n, display_order: i + 1,
        question_text: q.text, rubric_notes: q.rubric, max_marks: q.max, is_selected: true,
      })),
    )
    .select("id, question_number, max_marks, display_order");
  if (qIns.error) fail("questions insert", qIns.error);
  const questions = [...qIns.data].sort((a, b) => a.display_order - b.display_order);

  // Per-student per-question awarded marks
  const graded = students.filter((s) => s.skill !== null);
  const scoreOf = (skill, max, qi) => {
    const jitter = [0.0, 0.12, -0.1, 0.06, -0.08][qi % 5];
    return Math.max(0, Math.min(max, Math.round(max * (skill + jitter))));
  };

  const deliveryId = randomUUID();

  // Diagnosis snapshot (references deliveryId + students)
  const totals = graded.map((s) => ({
    s, total: questions.reduce((sum, q, qi) => sum + scoreOf(s.skill, q.max_marks, qi), 0),
  }));
  totals.sort((a, b) => a.total - b.total);
  const pct = (x) => Math.round((x / TOTAL) * 100);
  const top = totals[totals.length - 1];
  const low = totals[0];
  const missedStudent = students.find((s) => s.skill === null);
  const diagnosis = {
    delivery_id: deliveryId,
    generated_at: now,
    eligible_student_count: graded.length,
    excluded_student_count: 0,
    top_weak_points: [
      { tag: "units missing in final answer", affected_students: 3, average_marks_lost: 2.4 },
      { tag: "vector resolution", affected_students: 2, average_marks_lost: 1.9 },
      { tag: "momentum sign errors", affected_students: 2, average_marks_lost: 1.3 },
    ],
    students_to_check_in: [
      { student_id: missedStudent.id, student_name: missedStudent.name, reason: "Did not submit" },
      { student_id: low.s.id, student_name: low.s.name, reason: `Scored ${pct(low.total)}%` },
    ],
    notable_performance: [
      { student_id: top.s.id, student_name: top.s.name, note: `Scored ${pct(top.total)}%` },
    ],
    summary_sentence:
      "The class is solid on Newton's laws, but units in final answers and vector resolution are the two weak spots — and Imran Khan didn't submit.",
  };

  // Delivery (completed, deadline in the past), with diagnosis baked in
  const questionsSnapshot = {
    schema_version: 1,
    questions: questions.map((q) => ({
      display_order: q.display_order, question_number: q.question_number,
      question_text: QUESTIONS[q.display_order - 1].text, max_marks: q.max_marks,
    })),
    total_max_marks: TOTAL,
  };
  const del = await db.from("assignment_deliveries").insert({
    id: deliveryId, assignment_id: assignmentId, batch_id: batchId, teacher_id: teacherId,
    published_by_teacher_id: teacherId,
    deadline: new Date(stamp - 2 * 86400000).toISOString(),
    published_at: new Date(stamp - 4 * 86400000).toISOString(),
    status: "completed", questions_snapshot: questionsSnapshot,
    class_diagnosis_snapshot: diagnosis, class_diagnosis_generated_at: now,
  });
  if (del.error) fail("delivery insert", del.error);

  // Submissions + answers
  for (const s of students) {
    const missed = s.skill === null;
    const sub = await db
      .from("submissions")
      .insert({
        student_id: s.id, assignment_delivery_id: deliveryId, teacher_id: teacherId, batch_id: batchId,
        status: missed ? "missed_not_submitted" : "results_ready",
        ...(missed ? {} : { results_ready_at: now }),
      })
      .select("id")
      .single();
    if (sub.error) fail("submission insert " + s.name, sub.error);
    if (missed) continue;

    const answers = questions.map((q, qi) => {
      const awarded = scoreOf(s.skill, q.max_marks, qi);
      return {
        submission_id: sub.data.id, assignment_question_id: q.id,
        teacher_id: teacherId, batch_id: batchId, student_id: s.id,
        status: "graded", awarded_marks: awarded, max_marks: q.max_marks, resolved_at: now,
      };
    });
    const aIns = await db.from("submission_answers").insert(answers);
    if (aIns.error) fail("answers insert " + s.name, aIns.error);
  }

  console.log("\nDONE.");
  console.log("Batch:", batchId, "join code:", joinCode);
  console.log("Delivery (results/diagnosis):", deliveryId);
  console.log(`Open: /teacher/batches/${batchId}  and  /teacher/deliveries/${deliveryId}/results`);
}

main().catch((e) => fail("unexpected", e));
