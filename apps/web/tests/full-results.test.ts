import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

import type { Database } from "@bujhchi/db";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { loadDeliveryFullResults } from "../src/lib/teacher/full-results";

type Client = SupabaseClient<Database>;

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const password = "test-password-123";
const joinCodeAlphabet = "BCDFGHJKMNPQRSTVWXYZ23456789";

const createdEmails = new Set<string>();
const createdAssignmentIds = new Set<string>();
const createdBatchIds = new Set<string>();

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
  const status = JSON.parse(rawStatus) as {
    API_URL: string;
    ANON_KEY: string;
    SERVICE_ROLE_KEY: string;
  };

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

function randomJoinCode(): string {
  const seed = randomUUID().replace(/-/g, "");
  let code = "";
  for (let index = 0; index < 10; index += 1) {
    const byte = Number.parseInt(seed.slice(index * 2, index * 2 + 2), 16);
    code += joinCodeAlphabet[byte % joinCodeAlphabet.length];
  }
  return code;
}

function futureDeadline(minutes = 120): string {
  return new Date(Date.now() + minutes * 60_000).toISOString();
}

async function signIn(email: string): Promise<string> {
  const result = await anonClient().auth.signInWithPassword({ email, password });
  if (result.error || !result.data.session?.access_token) {
    throw new Error(result.error?.message ?? "failed to sign in");
  }
  return result.data.session.access_token;
}

async function createTeacher(): Promise<{ teacherId: string; accessToken: string }> {
  const email = `block29-teacher-${randomUUID().slice(0, 8)}@example.com`;
  createdEmails.add(email);

  const authUser = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (authUser.error || !authUser.data.user) {
    throw new Error(authUser.error?.message ?? "failed to create teacher auth user");
  }

  const rpc = await service.rpc("create_signup_identity", {
    p_auth_user_id: authUser.data.user.id,
    p_role: "teacher",
    p_full_name: "Block 29 Teacher",
    p_email: email,
  });
  if (rpc.error || !rpc.data?.[0]) {
    throw new Error(rpc.error?.message ?? "failed to create teacher profile");
  }
  const teacherId = rpc.data[0].profile_id;

  const plan = await service.from("teacher_plan_periods").insert({
    teacher_id: teacherId,
    status: "active",
    started_at: new Date(Date.now() - 60_000).toISOString(),
    expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    included_credits_granted: 500,
  });
  if (plan.error) {
    throw plan.error;
  }

  return { teacherId, accessToken: await signIn(email) };
}

async function createStudent(fullName: string): Promise<{ studentId: string; accessToken: string }> {
  const email = `block29-student-${randomUUID().slice(0, 8)}@example.com`;
  createdEmails.add(email);

  const authUser = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (authUser.error || !authUser.data.user) {
    throw new Error(authUser.error?.message ?? "failed to create student auth user");
  }

  const rpc = await service.rpc("create_signup_identity", {
    p_auth_user_id: authUser.data.user.id,
    p_role: "student",
    p_full_name: fullName,
    p_email: email,
  });
  if (rpc.error || !rpc.data?.[0]) {
    throw new Error(rpc.error?.message ?? "failed to create student profile");
  }

  return { studentId: rpc.data[0].profile_id, accessToken: await signIn(email) };
}

const MARK_SCHEME_SECRET = `TOP-SECRET-MARKSCHEME-${randomUUID()}`;

type SeededDelivery = {
  assignmentId: string;
  batchId: string;
  deliveryId: string;
  title: string;
  batchName: string;
};

async function seedDeliveredAssignment(
  teacher: { teacherId: string; accessToken: string },
  student: { studentId: string },
): Promise<SeededDelivery> {
  const title = `Mechanics ${randomUUID().slice(0, 6)}`;
  const assignmentInsert = await service
    .from("assignments")
    .insert({
      teacher_id: teacher.teacherId,
      title,
      subject: "Physics",
      status: "ready",
      extraction_status: "confirmed",
      total_max_marks: 8,
    })
    .select("id")
    .single();
  if (assignmentInsert.error || !assignmentInsert.data) {
    throw assignmentInsert.error ?? new Error("failed to insert assignment");
  }
  const assignmentId = assignmentInsert.data.id;
  createdAssignmentIds.add(assignmentId);

  const questions = await service.from("assignment_questions").insert([
    {
      assignment_id: assignmentId,
      question_number: "1",
      display_order: 1,
      max_marks: 5,
      question_text: "Describe the force diagram for the beam.",
      rubric_notes: MARK_SCHEME_SECRET,
      is_selected: true,
    },
    {
      assignment_id: assignmentId,
      question_number: "2",
      display_order: 2,
      max_marks: 3,
      question_text: "Calculate the moment about pivot A.",
      rubric_notes: `${MARK_SCHEME_SECRET}-two`,
      is_selected: true,
    },
  ]);
  if (questions.error) {
    throw questions.error;
  }

  const batchName = `AS Physics ${randomUUID().slice(0, 6)}`;
  const batchInsert = await service
    .from("batches")
    .insert({
      teacher_id: teacher.teacherId,
      name: batchName,
      subject: "Physics",
      join_code: randomJoinCode(),
      status: "active",
    })
    .select("id")
    .single();
  if (batchInsert.error || !batchInsert.data) {
    throw batchInsert.error ?? new Error("failed to insert batch");
  }
  const batchId = batchInsert.data.id;
  createdBatchIds.add(batchId);

  const now = new Date().toISOString();
  const enrollment = await service.from("enrollments").insert({
    student_id: student.studentId,
    batch_id: batchId,
    status: "active",
    requested_at: now,
    responded_at: now,
    joined_at: now,
    last_activated_at: now,
  });
  if (enrollment.error) {
    throw enrollment.error;
  }

  const teacherClient = createClient<Database>(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${teacher.accessToken}` } },
  });
  const deliver = await teacherClient.rpc("teacher_deliver_assignment", {
    p_assignment_id: assignmentId,
    p_batch_id: batchId,
    p_deadline: futureDeadline(),
  });
  if (deliver.error || !deliver.data?.[0]?.delivery_id) {
    throw deliver.error ?? new Error("failed to deliver assignment");
  }

  return {
    assignmentId,
    batchId,
    deliveryId: deliver.data[0].delivery_id,
    title,
    batchName,
  };
}

/** Marks the student's submission as fully graded with the given per-question marks. */
async function gradeSubmission(
  deliveryId: string,
  studentId: string,
  marksByQuestionNumber: Record<string, number>,
): Promise<void> {
  const submission = await service
    .from("submissions")
    .select("id")
    .eq("assignment_delivery_id", deliveryId)
    .eq("student_id", studentId)
    .single();
  if (submission.error || !submission.data) {
    throw submission.error ?? new Error("submission not found");
  }

  const answers = await service
    .from("submission_answers")
    .select("id, assignment_question_id")
    .eq("submission_id", submission.data.id);
  if (answers.error) {
    throw answers.error;
  }

  const questionById = new Map<string, string>();
  const questionRows = await service
    .from("assignment_questions")
    .select("id, question_number")
    .in("id", (answers.data ?? []).map((row) => row.assignment_question_id));
  if (questionRows.error) {
    throw questionRows.error;
  }
  for (const q of questionRows.data ?? []) {
    questionById.set(q.id, String(q.question_number));
  }

  const now = new Date().toISOString();
  for (const answer of answers.data ?? []) {
    const questionNumber = questionById.get(answer.assignment_question_id) ?? "";
    const awarded = marksByQuestionNumber[questionNumber] ?? 0;
    const update = await service
      .from("submission_answers")
      .update({ status: "graded", awarded_marks: awarded, resolved_at: now })
      .eq("id", answer.id);
    if (update.error) {
      throw update.error;
    }
  }

  const submissionUpdate = await service
    .from("submissions")
    .update({ status: "results_ready", results_ready_at: now })
    .eq("id", submission.data.id);
  if (submissionUpdate.error) {
    throw submissionUpdate.error;
  }
}

async function cleanupEmail(email: string): Promise<void> {
  const users = await service.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const match = users.data.users.find((user) => user.email?.toLowerCase() === email.toLowerCase());
  if (!match) return;

  const teacher = await service.from("teachers").select("id").eq("auth_user_id", match.id).maybeSingle();
  if (teacher.data?.id) {
    await service.from("teacher_plan_periods").delete().eq("teacher_id", teacher.data.id);
  }
  await service.from("teachers").delete().eq("auth_user_id", match.id);
  await service.from("students").delete().eq("auth_user_id", match.id);
  await service.from("auth_user_roles").delete().eq("auth_user_id", match.id);
  await service.auth.admin.deleteUser(match.id);
}

beforeAll(() => {
  ensureSupabaseEnv();
  service = serviceClient();
});

afterEach(async () => {
  for (const assignmentId of createdAssignmentIds) {
    const deliveries =
      (await service.from("assignment_deliveries").select("id").eq("assignment_id", assignmentId))
        .data ?? [];
    const deliveryIds = deliveries.map((row) => row.id);
    if (deliveryIds.length > 0) {
      const submissions =
        (await service.from("submissions").select("id").in("assignment_delivery_id", deliveryIds))
          .data ?? [];
      const submissionIds = submissions.map((row) => row.id);
      if (submissionIds.length > 0) {
        await service.from("submission_answers").delete().in("submission_id", submissionIds);
        await service.from("submissions").delete().in("id", submissionIds);
      }
      await service.from("delivery_grading_snapshot").delete().in("assignment_delivery_id", deliveryIds);
      await service.from("assignment_deliveries").delete().in("id", deliveryIds);
    }
    await service.from("assignment_questions").delete().eq("assignment_id", assignmentId);
    await service.from("assignments").delete().eq("id", assignmentId);
  }
  createdAssignmentIds.clear();

  for (const batchId of createdBatchIds) {
    await service.from("enrollments").delete().eq("batch_id", batchId);
    await service.from("batches").delete().eq("id", batchId);
  }
  createdBatchIds.clear();

  for (const email of createdEmails) {
    await cleanupEmail(email);
  }
  createdEmails.clear();
});

describe("Block 29 full results loader", () => {
  it("builds the per-student-per-question grid for the owning teacher", async () => {
    const teacher = await createTeacher();
    const student = await createStudent("Ayesha Rahman");
    const seeded = await seedDeliveredAssignment(teacher, student);
    await gradeSubmission(seeded.deliveryId, student.studentId, { "1": 4, "2": 2 });

    const result = await loadDeliveryFullResults(seeded.deliveryId, teacher.teacherId);
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;

    // Never leaks the mark scheme — this path doesn't read grade_results or rubric_notes.
    expect(JSON.stringify(result.data)).not.toContain(MARK_SCHEME_SECRET);

    expect(result.data.assignment_title).toBe(seeded.title);
    expect(result.data.batch_name).toBe(seeded.batchName);
    expect(result.data.total_max_marks).toBe(8);
    expect(result.data.columns.map((column) => column.question_number)).toEqual(["1", "2"]);
    expect(result.data.columns.map((column) => column.max_marks)).toEqual([5, 3]);

    expect(result.data.rows).toHaveLength(1);
    const row = result.data.rows[0]!;
    expect(row.student_name).toBe("Ayesha Rahman");
    expect(row.row_status).toBe("graded");
    expect(row.total_awarded).toBe(6);
    expect(row.percent).toBe(75);
    // Cells carry the submission_answer id (Block 31 links each to the evidence viewer).
    expect(row.cells).toEqual([
      { kind: "graded", awarded: 4, max: 5, answer_id: expect.any(String) },
      { kind: "graded", awarded: 2, max: 3, answer_id: expect.any(String) },
    ]);
    expect(result.data.submitted_count).toBe(1);
    expect(result.data.graded_average).toBe(6);
  });

  it("returns forbidden when a different teacher loads the delivery", async () => {
    const owner = await createTeacher();
    const stranger = await createTeacher();
    const student = await createStudent("Tahsin Karim");
    const seeded = await seedDeliveredAssignment(owner, student);

    const result = await loadDeliveryFullResults(seeded.deliveryId, stranger.teacherId);
    expect(result.status).toBe("forbidden");
  });

  it("returns forbidden when the owning teacher has no active plan", async () => {
    const teacher = await createTeacher();
    const student = await createStudent("Nadia Islam");
    const seeded = await seedDeliveredAssignment(teacher, student);

    const deletePlan = await service.from("teacher_plan_periods").delete().eq("teacher_id", teacher.teacherId);
    expect(deletePlan.error).toBeNull();

    const result = await loadDeliveryFullResults(seeded.deliveryId, teacher.teacherId);
    expect(result.status).toBe("forbidden");
  });

  it("returns not_found for an unknown delivery id", async () => {
    const teacher = await createTeacher();
    const result = await loadDeliveryFullResults(randomUUID(), teacher.teacherId);
    expect(result.status).toBe("not_found");
  });
});
