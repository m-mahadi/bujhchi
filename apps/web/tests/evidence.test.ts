import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

import type { Database } from "@bujhchi/db";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { handleAnswerImageEvidence } from "../src/lib/evidence/handler";
import { loadAnswerEvidence } from "../src/lib/evidence/answer-evidence";

type Client = SupabaseClient<Database>;

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const password = "test-password-123";
const joinCodeAlphabet = "BCDFGHJKMNPQRSTVWXYZ23456789";
const ANSWER_IMAGES_BUCKET = "answer-images";

const createdEmails = new Set<string>();
const createdAssignmentIds = new Set<string>();
const createdBatchIds = new Set<string>();
const createdStoragePaths = new Set<string>();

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

function randomJoinCode(): string {
  const seed = randomUUID().replace(/-/g, "");
  let code = "";
  for (let index = 0; index < 10; index += 1) {
    const byte = Number.parseInt(seed.slice(index * 2, index * 2 + 2), 16);
    code += joinCodeAlphabet[byte % joinCodeAlphabet.length];
  }
  return code;
}

async function signIn(email: string): Promise<string> {
  const result = await anonClient().auth.signInWithPassword({ email, password });
  if (result.error || !result.data.session?.access_token) {
    throw new Error(result.error?.message ?? "failed to sign in");
  }
  return result.data.session.access_token;
}

async function createTeacher(): Promise<{ teacherId: string; accessToken: string }> {
  const email = `block31-teacher-${randomUUID().slice(0, 8)}@example.com`;
  createdEmails.add(email);
  const authUser = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (authUser.error || !authUser.data.user) {
    throw new Error(authUser.error?.message ?? "failed to create teacher auth user");
  }
  const rpc = await service.rpc("create_signup_identity", {
    p_auth_user_id: authUser.data.user.id,
    p_role: "teacher",
    p_full_name: "Block 31 Teacher",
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

async function createStudent(): Promise<{ studentId: string; accessToken: string }> {
  const email = `block31-student-${randomUUID().slice(0, 8)}@example.com`;
  createdEmails.add(email);
  const authUser = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (authUser.error || !authUser.data.user) {
    throw new Error(authUser.error?.message ?? "failed to create student auth user");
  }
  const rpc = await service.rpc("create_signup_identity", {
    p_auth_user_id: authUser.data.user.id,
    p_role: "student",
    p_full_name: "Block 31 Student",
    p_email: email,
  });
  if (rpc.error || !rpc.data?.[0]) {
    throw new Error(rpc.error?.message ?? "failed to create student profile");
  }
  return { studentId: rpc.data[0].profile_id, accessToken: await signIn(email) };
}

/** Seeds a delivery, then attaches a real uploaded answer image to the student's first answer. */
async function seedAnswerImage(
  teacher: { teacherId: string; accessToken: string },
  student: { studentId: string },
): Promise<{ imageId: string; storagePath: string; answerId: string }> {
  const assignmentInsert = await service
    .from("assignments")
    .insert({
      teacher_id: teacher.teacherId,
      title: `Evidence ${randomUUID().slice(0, 6)}`,
      subject: "Physics",
      status: "ready",
      extraction_status: "confirmed",
      total_max_marks: 5,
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
      question_text: "Q1",
      rubric_notes: "scheme-1",
      is_selected: true,
    },
  ]);
  if (questions.error) {
    throw questions.error;
  }

  const batchInsert = await service
    .from("batches")
    .insert({
      teacher_id: teacher.teacherId,
      name: `AS Physics ${randomUUID().slice(0, 6)}`,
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
    p_deadline: new Date(Date.now() + 120 * 60_000).toISOString(),
  });
  if (deliver.error || !deliver.data?.[0]?.delivery_id) {
    throw deliver.error ?? new Error("failed to deliver assignment");
  }
  const deliveryId = deliver.data[0].delivery_id;

  const submission = await service
    .from("submissions")
    .select("id")
    .eq("assignment_delivery_id", deliveryId)
    .eq("student_id", student.studentId)
    .single();
  if (submission.error || !submission.data) {
    throw submission.error ?? new Error("submission not found");
  }
  const answer = await service
    .from("submission_answers")
    .select("id")
    .eq("submission_id", submission.data.id)
    .limit(1)
    .single();
  if (answer.error || !answer.data) {
    throw answer.error ?? new Error("submission answer not found");
  }

  const upload = await service
    .from("answer_uploads")
    .insert({
      submission_answer_id: answer.data.id,
      student_id: student.studentId,
      teacher_id: teacher.teacherId,
      batch_id: batchId,
      is_current: true,
      uploaded_at: now,
    })
    .select("id")
    .single();
  if (upload.error || !upload.data) {
    throw upload.error ?? new Error("failed to insert answer upload");
  }

  const storagePath = `${batchId}/${student.studentId}/${randomUUID()}.jpg`;
  const uploadResult = await service.storage
    .from(ANSWER_IMAGES_BUCKET)
    .upload(storagePath, new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), { contentType: "image/jpeg" });
  if (uploadResult.error) {
    throw uploadResult.error;
  }
  createdStoragePaths.add(storagePath);

  const image = await service
    .from("answer_upload_images")
    .insert({
      answer_upload_id: upload.data.id,
      student_id: student.studentId,
      teacher_id: teacher.teacherId,
      batch_id: batchId,
      storage_path: storagePath,
      page_order: 1,
    })
    .select("id")
    .single();
  if (image.error || !image.data) {
    throw image.error ?? new Error("failed to insert answer upload image");
  }

  return { imageId: image.data.id, storagePath, answerId: answer.data.id };
}

function evidenceRequest(imageId: string, token?: string): Request {
  return new Request(`http://localhost/api/v1/evidence/answer-images/${imageId}`, {
    method: "GET",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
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
  if (createdStoragePaths.size > 0) {
    await service.storage.from(ANSWER_IMAGES_BUCKET).remove([...createdStoragePaths]);
    createdStoragePaths.clear();
  }
  for (const assignmentId of createdAssignmentIds) {
    const deliveries =
      (await service.from("assignment_deliveries").select("id").eq("assignment_id", assignmentId)).data ?? [];
    const deliveryIds = deliveries.map((row) => row.id);
    if (deliveryIds.length > 0) {
      const submissions =
        (await service.from("submissions").select("id").in("assignment_delivery_id", deliveryIds)).data ?? [];
      const submissionIds = submissions.map((row) => row.id);
      if (submissionIds.length > 0) {
        const answers =
          (await service.from("submission_answers").select("id").in("submission_id", submissionIds)).data ?? [];
        const answerIds = answers.map((row) => row.id);
        if (answerIds.length > 0) {
          const uploads =
            (await service.from("answer_uploads").select("id").in("submission_answer_id", answerIds)).data ?? [];
          const uploadIds = uploads.map((row) => row.id);
          if (uploadIds.length > 0) {
            await service.from("answer_upload_images").delete().in("answer_upload_id", uploadIds);
            await service.from("answer_uploads").delete().in("id", uploadIds);
          }
          await service.from("submission_answers").delete().in("id", answerIds);
        }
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

describe("Block 31 answer evidence API", () => {
  it("mints a signed URL for the owning teacher and the uploading student", async () => {
    const teacher = await createTeacher();
    const student = await createStudent();
    const { imageId } = await seedAnswerImage(teacher, student);

    const teacherResponse = await handleAnswerImageEvidence(
      evidenceRequest(imageId, teacher.accessToken),
      imageId,
    );
    expect(teacherResponse.status).toBe(200);
    const teacherBody = (await teacherResponse.json()) as { signed_url: string; page_order: number };
    expect(teacherBody.page_order).toBe(1);
    expect(teacherBody.signed_url).toContain("/storage/v1/");

    const studentResponse = await handleAnswerImageEvidence(
      evidenceRequest(imageId, student.accessToken),
      imageId,
    );
    expect(studentResponse.status).toBe(200);
    expect(((await studentResponse.json()) as { signed_url: string }).signed_url.length).toBeGreaterThan(0);
  });

  it("returns 403 for a different teacher and a different student", async () => {
    const teacher = await createTeacher();
    const student = await createStudent();
    const { imageId } = await seedAnswerImage(teacher, student);

    const otherTeacher = await createTeacher();
    const otherStudent = await createStudent();

    const teacherForbidden = await handleAnswerImageEvidence(
      evidenceRequest(imageId, otherTeacher.accessToken),
      imageId,
    );
    expect(teacherForbidden.status).toBe(403);
    expect(((await teacherForbidden.json()) as { error: { code: string } }).error.code).toBe("FORBIDDEN");

    const studentForbidden = await handleAnswerImageEvidence(
      evidenceRequest(imageId, otherStudent.accessToken),
      imageId,
    );
    expect(studentForbidden.status).toBe(403);
  });

  it("blocks an owning teacher without an active plan but still allows the uploading student", async () => {
    const teacher = await createTeacher();
    const student = await createStudent();
    const { imageId } = await seedAnswerImage(teacher, student);

    const deletePlan = await service.from("teacher_plan_periods").delete().eq("teacher_id", teacher.teacherId);
    expect(deletePlan.error).toBeNull();

    const teacherForbidden = await handleAnswerImageEvidence(
      evidenceRequest(imageId, teacher.accessToken),
      imageId,
    );
    expect(teacherForbidden.status).toBe(403);

    const studentOk = await handleAnswerImageEvidence(evidenceRequest(imageId, student.accessToken), imageId);
    expect(studentOk.status).toBe(200);
  });


  it("returns 401 unauthenticated and 404 for unknown/malformed ids", async () => {
    const teacher = await createTeacher();

    const anon = await handleAnswerImageEvidence(evidenceRequest(randomUUID()), randomUUID());
    expect(anon.status).toBe(401);
    expect(((await anon.json()) as { error: { code: string } }).error.code).toBe("UNAUTHORIZED");

    const unknownId = randomUUID();
    const unknown = await handleAnswerImageEvidence(
      evidenceRequest(unknownId, teacher.accessToken),
      unknownId,
    );
    expect(unknown.status).toBe(404);
    expect(((await unknown.json()) as { error: { code: string } }).error.code).toBe("EVIDENCE_NOT_FOUND");

    const malformed = await handleAnswerImageEvidence(
      evidenceRequest("not-a-uuid", teacher.accessToken),
      "not-a-uuid",
    );
    expect(malformed.status).toBe(404);
  });
});

describe("Block 31 answer evidence viewer loader", () => {
  it("returns the answer images for the owning teacher and forbids others", async () => {
    const teacher = await createTeacher();
    const student = await createStudent();
    const { answerId } = await seedAnswerImage(teacher, student);

    const ok = await loadAnswerEvidence(teacher.teacherId, answerId);
    expect(ok.status).toBe("ok");
    if (ok.status !== "ok") return;
    expect(ok.data.answer_id).toBe(answerId);
    expect(ok.data.images).toHaveLength(1);
    expect(ok.data.images[0]!.page_order).toBe(1);
    expect(ok.data.images[0]!.signed_url).toContain("/storage/v1/");
    expect(ok.data.student_name).toBe("Block 31 Student");

    const otherTeacher = await createTeacher();
    const forbiddenResult = await loadAnswerEvidence(otherTeacher.teacherId, answerId);
    expect(forbiddenResult.status).toBe("forbidden");

    const notFoundResult = await loadAnswerEvidence(teacher.teacherId, randomUUID());
    expect(notFoundResult.status).toBe("not_found");
  });

  it("returns forbidden for the owning teacher when the plan is inactive", async () => {
    const teacher = await createTeacher();
    const student = await createStudent();
    const { answerId } = await seedAnswerImage(teacher, student);

    const deletePlan = await service.from("teacher_plan_periods").delete().eq("teacher_id", teacher.teacherId);
    expect(deletePlan.error).toBeNull();

    const result = await loadAnswerEvidence(teacher.teacherId, answerId);
    expect(result.status).toBe("forbidden");
  });
});
