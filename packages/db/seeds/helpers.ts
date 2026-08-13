import { createHash, randomInt, randomUUID } from "node:crypto";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "../src/types";

type Client = SupabaseClient<Database>;
type TableRow<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Row"];
type SupabaseError = {
  code?: string;
  message: string;
};

export type TeacherRow = TableRow<"teachers">;
export type StudentRow = TableRow<"students">;
export type BatchRow = TableRow<"batches">;
export type EnrollmentRow = TableRow<"enrollments">;
export type AssignmentRow = TableRow<"assignments">;
export type DeliveryRow = TableRow<"assignment_deliveries">;
export type SubmissionRow = TableRow<"submissions">;
export type TeacherPlanPeriodRow = TableRow<"teacher_plan_periods">;

const SUPABASE_URL = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ANON_KEY = process.env.SUPABASE_ANON_KEY;
const PASSWORD = "test-password-123";
const JOIN_CODE_ALPHABET = "BCDFGHJKMNPQRSTVWXYZ23456789";

function requireEnv(value: string | undefined, name: string): string {
  if (!value) {
    throw new Error(`${name} is required for database seeds`);
  }

  return value;
}

function serviceClient(): Client {
  return createClient<Database>(
    SUPABASE_URL,
    requireEnv(SERVICE_ROLE_KEY, "SUPABASE_SERVICE_ROLE_KEY"),
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}

function anonClient(): Client {
  return createClient<Database>(
    SUPABASE_URL,
    requireEnv(ANON_KEY, "SUPABASE_ANON_KEY"),
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}

function suffix(): string {
  return randomUUID().replace(/-/g, "").slice(0, 12).toLowerCase();
}

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function joinCode(): string {
  let code = "";

  while (code.length < 10) {
    code += JOIN_CODE_ALPHABET.charAt(randomInt(0, JOIN_CODE_ALPHABET.length));
  }

  return code;
}

function expectData<T>(data: T | null, error: SupabaseError | null, label: string): T {
  if (error) {
    throw new Error(`${label}: ${error.message}`);
  }

  if (!data) {
    throw new Error(`${label}: no data returned`);
  }

  return data;
}

async function createAuthUser(client: Client, email: string): Promise<string> {
  const { data, error } = await client.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
  });

  return expectData(data.user, error, `create auth user ${email}`).id;
}

async function signIn(email: string): Promise<string> {
  const { data, error } = await anonClient().auth.signInWithPassword({
    email,
    password: PASSWORD,
  });

  return expectData(data.session, error, `sign in ${email}`).access_token;
}

async function compensateSeedUser(
  client: Client,
  authUserId: string | undefined,
  profile: { table: "teachers" | "students"; id: string | undefined },
): Promise<void> {
  if (!authUserId) {
    return;
  }

  const failures: string[] = [];

  if (profile.id) {
    const profileDelete = await client.from(profile.table).delete().eq("id", profile.id);
    if (profileDelete.error) {
      failures.push(`${profile.table}: ${profileDelete.error.message}`);
    }
  }

  const roleDelete = await client
    .from("auth_user_roles")
    .delete()
    .eq("auth_user_id", authUserId);
  if (roleDelete.error) {
    failures.push(`auth_user_roles: ${roleDelete.error.message}`);
  }

  const authDelete = await client.auth.admin.deleteUser(authUserId);
  if (authDelete.error) {
    failures.push(`auth.users: ${authDelete.error.message}`);
  }

  if (failures.length > 0) {
    throw new Error(`seed compensation failed: ${failures.join("; ")}`);
  }
}

async function rethrowWithCompensation(
  error: unknown,
  compensation: () => Promise<void>,
): Promise<never> {
  try {
    await compensation();
  } catch (compensationError) {
    const originalMessage = error instanceof Error ? error.message : String(error);
    const compensationMessage =
      compensationError instanceof Error
        ? compensationError.message
        : String(compensationError);
    throw new Error(`${originalMessage}; ${compensationMessage}`);
  }

  throw error;
}

export async function seedTeacher(): Promise<{ teacher: TeacherRow; authToken: string }> {
  const client = serviceClient();
  const id = suffix();
  const email = `teacher-${id}@seed.test`;
  let authUserId: string | undefined;
  let teacherId: string | undefined;

  try {
    authUserId = await createAuthUser(client, email);

    const role = await client
      .from("auth_user_roles")
      .insert({ auth_user_id: authUserId, role: "teacher" });
    if (role.error) throw new Error(`seedTeacher role: ${role.error.message}`);

    const { data, error } = await client
      .from("teachers")
      .insert({
        auth_user_id: authUserId,
        full_name: `Seed Teacher ${id}`,
        email,
        account_status: "active",
      })
      .select("*")
      .single();
    const teacher = expectData(data, error, "seedTeacher profile");
    teacherId = teacher.id;

    return {
      teacher,
      authToken: await signIn(email),
    };
  } catch (error) {
    return rethrowWithCompensation(error, () =>
      compensateSeedUser(client, authUserId, { table: "teachers", id: teacherId }),
    );
  }
}

export async function seedStudent(): Promise<{ student: StudentRow; authToken: string }> {
  const client = serviceClient();
  const id = suffix();
  const email = `student-${id}@seed.test`;
  let authUserId: string | undefined;
  let studentId: string | undefined;

  try {
    authUserId = await createAuthUser(client, email);

    const role = await client
      .from("auth_user_roles")
      .insert({ auth_user_id: authUserId, role: "student" });
    if (role.error) throw new Error(`seedStudent role: ${role.error.message}`);

    const { data, error } = await client
      .from("students")
      .insert({
        auth_user_id: authUserId,
        full_name: `Seed Student ${id}`,
        email,
        account_status: "active",
        has_used_trial: false,
      })
      .select("*")
      .single();
    const student = expectData(data, error, "seedStudent profile");
    studentId = student.id;

    return {
      student,
      authToken: await signIn(email),
    };
  } catch (error) {
    return rethrowWithCompensation(error, () =>
      compensateSeedUser(client, authUserId, { table: "students", id: studentId }),
    );
  }
}

export async function seedTeacherPlanPeriod(
  teacherId: string,
): Promise<TeacherPlanPeriodRow> {
  const client = serviceClient();
  const now = Date.now();
  const startedAt = new Date(now - 60 * 1000).toISOString();
  const expiresAt = new Date(now + 30 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await client
    .from("teacher_plan_periods")
    .insert({
      teacher_id: teacherId,
      started_at: startedAt,
      expires_at: expiresAt,
      status: "active",
      included_credits_granted: 500,
    })
    .select("*")
    .single();

  const plan = expectData(data, error, "seedTeacherPlanPeriod");
  const creditLot = await client.from("credit_lots").insert({
    teacher_id: teacherId,
    origin: "included",
    granted_amount: plan.included_credits_granted,
    remaining_amount: plan.included_credits_granted,
    expires_at: plan.expires_at,
    teacher_plan_period_id: plan.id,
    status: "active",
  });

  if (creditLot.error) {
    const cleanup = await client.from("teacher_plan_periods").delete().eq("id", plan.id);
    const cleanupMessage = cleanup.error
      ? `; seedTeacherPlanPeriod cleanup: ${cleanup.error.message}`
      : "";
    throw new Error(`seedTeacherPlanPeriod credit lot: ${creditLot.error.message}${cleanupMessage}`);
  }

  return plan;
}

export async function seedBatch(teacherId: string): Promise<BatchRow> {
  const client = serviceClient();
  const id = suffix();

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const { data, error } = await client
      .from("batches")
      .insert({
        teacher_id: teacherId,
        name: `Seed Batch ${id}`,
        subject: "Physics",
        description: "Seed fixture batch",
        join_code: joinCode(),
        status: "active",
      })
      .select("*")
      .single();

    if (!error) {
      return expectData(data, null, "seedBatch");
    }

    if (error.code !== "23505" && !error.message.includes("duplicate key")) {
      throw new Error(`seedBatch: ${error.message}`);
    }
  }

  throw new Error("seedBatch: could not generate a unique join code");
}

export async function seedEnrollment(
  batchId: string,
  studentId: string,
): Promise<EnrollmentRow> {
  const client = serviceClient();
  const now = new Date().toISOString();
  const { data, error } = await client
    .from("enrollments")
    .insert({
      batch_id: batchId,
      student_id: studentId,
      status: "active",
      requested_at: now,
      responded_at: now,
      joined_at: now,
      last_activated_at: now,
    })
    .select("*")
    .single();

  return expectData(data, error, "seedEnrollment");
}

export async function seedAssignment(teacherId: string): Promise<AssignmentRow> {
  const client = serviceClient();
  const id = suffix();
  const basePath = `teachers/${teacherId}/seed/${id}`;

  const { data, error } = await client
    .from("assignments")
    .insert({
      teacher_id: teacherId,
      title: `Seed Assignment ${id}`,
      subject: "Physics",
      description: "Seed fixture assignment",
      qp_storage_path: `${basePath}/question-paper.pdf`,
      ms_storage_path: `${basePath}/mark-scheme.pdf`,
      qp_file_size_bytes: 1024,
      ms_file_size_bytes: 1024,
      qp_sha256: hash(`${basePath}:qp`),
      ms_sha256: hash(`${basePath}:ms`),
      extraction_status: "confirmed",
      total_max_marks: 10,
      status: "ready",
    })
    .select("*")
    .single();

  const assignment = expectData(data, error, "seedAssignment");
  const question = await client.from("assignment_questions").insert({
    assignment_id: assignment.id,
    question_number: "1",
    display_order: 1,
    max_marks: 10,
    topic: "Forces",
    subtopic: "Resultant force",
    subpart_structure: [],
    rubric_notes: "Award up to 10 marks for a coherent method.",
    is_selected: true,
  });

  if (question.error) {
    throw new Error(`seedAssignment question: ${question.error.message}`);
  }

  return assignment;
}

export async function seedDelivery(
  assignmentId: string,
  batchId: string,
): Promise<DeliveryRow> {
  const client = serviceClient();
  const assignmentResult = await client
    .from("assignments")
    .select("id, teacher_id")
    .eq("id", assignmentId)
    .single();
  const assignment = expectData(assignmentResult.data, assignmentResult.error, "seedDelivery assignment");

  const questionsResult = await client
    .from("assignment_questions")
    .select("id, question_number, display_order, max_marks, rubric_notes")
    .eq("assignment_id", assignmentId)
    .eq("is_selected", true)
    .order("display_order");
  const questions = expectData(questionsResult.data, questionsResult.error, "seedDelivery questions");

  if (questions.length === 0) {
    throw new Error("seedDelivery: assignment has no selected questions");
  }

  const now = Date.now();
  const { data, error } = await client
    .from("assignment_deliveries")
    .insert({
      assignment_id: assignmentId,
      batch_id: batchId,
      teacher_id: assignment.teacher_id,
      published_by_teacher_id: assignment.teacher_id,
      deadline: new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString(),
      published_at: new Date(now).toISOString(),
      status: "published",
      estimated_credit_usage: questions.length,
      questions_snapshot: questions.map((question) => ({
        display_order: question.display_order,
        question_number: question.question_number,
        max_marks: question.max_marks,
      })),
    })
    .select("*")
    .single();

  const delivery = expectData(data, error, "seedDelivery");
  const snapshot = await client.from("delivery_grading_snapshot").insert({
    assignment_delivery_id: delivery.id,
    schema_version: 1,
    per_question: questions.map((question) => ({
      question_number: question.question_number,
      mark_scheme_text:
        question.rubric_notes ?? "Seed mark scheme: award marks for a coherent method.",
    })),
  });

  if (snapshot.error) {
    const cleanup = await client.from("assignment_deliveries").delete().eq("id", delivery.id);
    const cleanupMessage = cleanup.error
      ? `; seedDelivery cleanup: ${cleanup.error.message}`
      : "";
    throw new Error(`seedDelivery grading snapshot: ${snapshot.error.message}${cleanupMessage}`);
  }

  return delivery;
}

export async function seedSubmission(
  deliveryId: string,
  studentId: string,
): Promise<SubmissionRow> {
  const client = serviceClient();
  const deliveryResult = await client
    .from("assignment_deliveries")
    .select("id, assignment_id, teacher_id, batch_id")
    .eq("id", deliveryId)
    .single();
  const delivery = expectData(deliveryResult.data, deliveryResult.error, "seedSubmission delivery");

  const questionsResult = await client
    .from("assignment_questions")
    .select("id, max_marks, display_order")
    .eq("assignment_id", delivery.assignment_id)
    .eq("is_selected", true)
    .order("display_order");
  const questions = expectData(questionsResult.data, questionsResult.error, "seedSubmission questions");

  if (questions.length === 0) {
    throw new Error("seedSubmission: delivery assignment has no selected questions");
  }

  const now = new Date().toISOString();
  const submissionResult = await client
    .from("submissions")
    .insert({
      assignment_delivery_id: deliveryId,
      student_id: studentId,
      teacher_id: delivery.teacher_id,
      batch_id: delivery.batch_id,
      status: "submitted",
      submitted_at: now,
    })
    .select("*")
    .single();
  const submission = expectData(submissionResult.data, submissionResult.error, "seedSubmission");

  for (const question of questions) {
    const answerResult = await client
      .from("submission_answers")
      .insert({
        submission_id: submission.id,
        assignment_question_id: question.id,
        teacher_id: submission.teacher_id,
        batch_id: submission.batch_id,
        student_id: submission.student_id,
        status: "uploaded",
        max_marks: question.max_marks,
      })
      .select("id")
      .single();
    const answer = expectData(answerResult.data, answerResult.error, "seedSubmission answer");

    const uploadResult = await client
      .from("answer_uploads")
      .insert({
        submission_answer_id: answer.id,
        student_id: submission.student_id,
        teacher_id: submission.teacher_id,
        batch_id: submission.batch_id,
        is_current: true,
        uploaded_at: now,
      })
      .select("id")
      .single();
    const upload = expectData(uploadResult.data, uploadResult.error, "seedSubmission upload");

    const path = `students/${submission.student_id}/assignments/${deliveryId}/answers/${answer.id}/1.png`;
    const image = await client.from("answer_upload_images").insert({
      answer_upload_id: upload.id,
      student_id: submission.student_id,
      teacher_id: submission.teacher_id,
      batch_id: submission.batch_id,
      storage_path: path,
      mime_type: "image/png",
      file_size_bytes: 1024,
      sha256: hash(path),
      width_px: 1000,
      height_px: 1400,
      page_order: 1,
    });

    if (image.error) {
      throw new Error(`seedSubmission image: ${image.error.message}`);
    }
  }

  return submission;
}
