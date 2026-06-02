import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { POST as finalizeUpload } from "../src/app/api/v1/uploads/[id]/finalize/route";
import { POST as initiateUpload } from "../src/app/api/v1/uploads/initiate/route";

type Actor = {
  userId: string;
  authUserId: string;
  email: string;
  token: string;
};

type InitiateUploadUrl = {
  answer_upload_image_id: string;
  page_index: number;
  signed_upload_url: string;
};

type InitiateUploadResponse = {
  answer_upload_id: string;
  upload_urls: InitiateUploadUrl[];
};

type DeliveredAnswerFixture = {
  teacher: Actor;
  student: Actor;
  outsider: Actor;
  assignmentId: string;
  batchId: string;
  submissionAnswerId: string;
};

type CleanupState = {
  authUserIds: Set<string>;
  assignmentIds: Set<string>;
  batchIds: Set<string>;
  submissionIds: Set<string>;
  submissionAnswerIds: Set<string>;
  answerUploadIds: Set<string>;
  idempotencyKeys: Set<string>;
  genericRows: Array<{ table: string; id: string }>;
};

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const answerImagesBucket = "answer-images";
const maxUploadBytes = 2 * 1024 * 1024;

let service: SupabaseClient;
let anon: SupabaseClient;
let cleanupState = freshCleanupState();
let ipCounter = 10;

beforeAll(() => {
  ensureSupabaseEnv();
  service = serviceClient();
  anon = anonClient();
});

afterEach(async () => {
  const state = cleanupState;
  cleanupState = freshCleanupState();
  await cleanupCreatedRows(state);
});

describe("answer upload signed URL API", () => {
  it("initiates a current upload with one signed URL per page", async () => {
    const fixture = await createDeliveredAnswerFixture();
    const response = await postInitiate(fixture.student.token, {
      submission_answer_id: fixture.submissionAnswerId,
      page_count: 2,
    });
    const body = await expectInitiateOk(response);

    expect(body.upload_urls).toHaveLength(2);
    expect(body.upload_urls.map((url) => url.page_index)).toEqual([0, 1]);
    for (const uploadUrl of body.upload_urls) {
      expect(Object.keys(uploadUrl).sort()).toEqual([
        "answer_upload_image_id",
        "page_index",
        "signed_upload_url",
      ]);
      expect(uploadUrl.answer_upload_image_id).toEqual(expect.any(String));
      expect(uploadUrl.signed_upload_url).toMatch(/^https?:\/\//);
      expect(uploadUrl).not.toHaveProperty("storage_path");
      expect(uploadUrl).not.toHaveProperty("token");
    }

    const { data: upload, error: uploadError } = await service
      .from("answer_uploads")
      .select("id, submission_answer_id, is_current")
      .eq("id", body.answer_upload_id)
      .single();
    expect(uploadError).toBeNull();
    expect(upload).toMatchObject({
      id: body.answer_upload_id,
      submission_answer_id: fixture.submissionAnswerId,
      is_current: true,
    });

    const { data: images, error: imagesError } = await service
      .from("answer_upload_images")
      .select("id, answer_upload_id, page_order, storage_path")
      .eq("answer_upload_id", body.answer_upload_id)
      .order("page_order", { ascending: true });
    expect(imagesError).toBeNull();
    expect(images).toHaveLength(2);
    expect(images?.map((image) => image.page_order)).toEqual([1, 2]);
    expect(images?.every((image) => image.storage_path)).toBe(true);
  });

  it("rejects initiate by a different student", async () => {
    const fixture = await createDeliveredAnswerFixture();
    const response = await postInitiate(fixture.outsider.token, {
      submission_answer_id: fixture.submissionAnswerId,
      page_count: 1,
    });

    await expectApiError(response, 403, "FORBIDDEN");
  });

  it("rejects initiate by a teacher", async () => {
    const fixture = await createDeliveredAnswerFixture();
    const response = await postInitiate(fixture.teacher.token, {
      submission_answer_id: fixture.submissionAnswerId,
      page_count: 1,
    });

    await expectApiError(response, 403, "FORBIDDEN");
  });

  it("rejects UNAUTHORIZED initiate", async () => {
    const fixture = await createDeliveredAnswerFixture();
    const response = await postInitiate(null, {
      submission_answer_id: fixture.submissionAnswerId,
      page_count: 1,
    });

    await expectApiError(response, 401, "UNAUTHORIZED");
  });

  it("requires an Idempotency-Key on initiate", async () => {
    const fixture = await createDeliveredAnswerFixture();
    const request = jsonRequest("/api/v1/uploads/initiate", {
      token: fixture.student.token,
      idempotencyKey: null,
      body: {
        submission_answer_id: fixture.submissionAnswerId,
        page_count: 1,
      },
    });

    const response = await initiateUpload(request);

    await expectApiError(response, 400, "IDEMPOTENCY_KEY_REQUIRED");
  });

  it("replays the same initiate response for the same idempotency key and body", async () => {
    const fixture = await createDeliveredAnswerFixture();
    const idempotencyKey = nextIdempotencyKey("initiate-replay");
    const requestBody = {
      submission_answer_id: fixture.submissionAnswerId,
      page_count: 2,
    };

    const first = await initiateUpload(
      jsonRequest("/api/v1/uploads/initiate", {
        token: fixture.student.token,
        idempotencyKey,
        body: requestBody,
      }),
    );
    const firstBody = await expectInitiateOk(first);

    const second = await initiateUpload(
      jsonRequest("/api/v1/uploads/initiate", {
        token: fixture.student.token,
        idempotencyKey,
        body: requestBody,
      }),
    );
    const secondBody = await expectInitiateOk(second);

    expect(secondBody).toEqual(firstBody);
  });

  it("rejects idempotency key reuse with a different initiate body", async () => {
    const fixture = await createDeliveredAnswerFixture();
    const idempotencyKey = nextIdempotencyKey("initiate-reuse");

    const first = await initiateUpload(
      jsonRequest("/api/v1/uploads/initiate", {
        token: fixture.student.token,
        idempotencyKey,
        body: {
          submission_answer_id: fixture.submissionAnswerId,
          page_count: 1,
        },
      }),
    );
    await expectInitiateOk(first);

    const second = await initiateUpload(
      jsonRequest("/api/v1/uploads/initiate", {
        token: fixture.student.token,
        idempotencyKey,
        body: {
          submission_answer_id: fixture.submissionAnswerId,
          page_count: 2,
        },
      }),
    );

    await expectApiError(second, 422, "IDEMPOTENCY_KEY_REUSED");
  });

  it("rejects page_count 1000 without creating an answer_uploads row", async () => {
    const fixture = await createDeliveredAnswerFixture();
    const before = await countAnswerUploads(fixture.submissionAnswerId);

    const response = await postInitiate(fixture.student.token, {
      submission_answer_id: fixture.submissionAnswerId,
      page_count: 1000,
    });

    await expectApiError(response, 400, "VALIDATION_FAILED");
    await expect(countAnswerUploads(fixture.submissionAnswerId)).resolves.toBe(
      before,
    );
  });

  it.each([0, -1, 1.5])("rejects invalid page_count %s", async (pageCount) => {
    const fixture = await createDeliveredAnswerFixture();
    const response = await postInitiate(fixture.student.token, {
      submission_answer_id: fixture.submissionAnswerId,
      page_count: pageCount,
    });

    await expectApiError(response, 400, "VALIDATION_FAILED");
  });

  it("finalizes an uploaded answer and marks the submission answer uploaded", async () => {
    const fixture = await createDeliveredAnswerFixture();
    const initiateBody = await expectInitiateOk(
      await postInitiate(fixture.student.token, {
        submission_answer_id: fixture.submissionAnswerId,
        page_count: 2,
      }),
    );
    await uploadSmallImages(initiateBody.upload_urls);

    const response = await postFinalize(fixture.student.token, initiateBody.answer_upload_id, {
      answer_upload_id: initiateBody.answer_upload_id,
      pages_uploaded: 2,
    });

    expect(response.status).toBe(200);
    await expect(readJson(response)).resolves.toEqual({
      answer_upload_id: initiateBody.answer_upload_id,
      status: "uploaded",
    });

    const { data: answer, error: answerError } = await service
      .from("submission_answers")
      .select("status")
      .eq("id", fixture.submissionAnswerId)
      .single();
    expect(answerError).toBeNull();
    expect(answer?.status).toBe("uploaded");

    const { data: upload, error: uploadError } = await service
      .from("answer_uploads")
      .select("uploaded_at")
      .eq("id", initiateBody.answer_upload_id)
      .single();
    expect(uploadError).toBeNull();
    expect(upload?.uploaded_at).toEqual(expect.any(String));
  });

  it("rejects finalize by a different student", async () => {
    const fixture = await createDeliveredAnswerFixture();
    const initiateBody = await expectInitiateOk(
      await postInitiate(fixture.student.token, {
        submission_answer_id: fixture.submissionAnswerId,
        page_count: 1,
      }),
    );
    await uploadSmallImages(initiateBody.upload_urls);

    const response = await postFinalize(fixture.outsider.token, initiateBody.answer_upload_id, {
      answer_upload_id: initiateBody.answer_upload_id,
      pages_uploaded: 1,
    });

    await expectApiError(response, 403, "FORBIDDEN");
  });

  it("rejects finalize when the path id and body id do not match", async () => {
    const fixture = await createDeliveredAnswerFixture();
    const initiateBody = await expectInitiateOk(
      await postInitiate(fixture.student.token, {
        submission_answer_id: fixture.submissionAnswerId,
        page_count: 1,
      }),
    );

    const response = await postFinalize(fixture.student.token, initiateBody.answer_upload_id, {
      answer_upload_id: randomUUID(),
      pages_uploaded: 1,
    });

    await expectApiError(response, 400, "VALIDATION_FAILED");
  });

  it("rejects finalize when pages_uploaded contains an out-of-range page", async () => {
    const fixture = await createDeliveredAnswerFixture();
    const initiateBody = await expectInitiateOk(
      await postInitiate(fixture.student.token, {
        submission_answer_id: fixture.submissionAnswerId,
        page_count: 1,
      }),
    );

    const response = await postFinalize(fixture.student.token, initiateBody.answer_upload_id, {
      answer_upload_id: initiateBody.answer_upload_id,
      pages_uploaded: 2,
    });

    await expectApiError(response, 400, "VALIDATION_FAILED");
  });

  it("marks only the latest initiated upload current", async () => {
    const fixture = await createDeliveredAnswerFixture();
    const first = await expectInitiateOk(
      await postInitiate(fixture.student.token, {
        submission_answer_id: fixture.submissionAnswerId,
        page_count: 1,
      }),
    );
    const second = await expectInitiateOk(
      await postInitiate(fixture.student.token, {
        submission_answer_id: fixture.submissionAnswerId,
        page_count: 1,
      }),
    );

    const { data: uploads, error } = await service
      .from("answer_uploads")
      .select("id, is_current")
      .eq("submission_answer_id", fixture.submissionAnswerId)
      .order("created_at", { ascending: true });
    expect(error).toBeNull();
    expect(uploads).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: first.answer_upload_id, is_current: false }),
        expect.objectContaining({ id: second.answer_upload_id, is_current: true }),
      ]),
    );
    expect(uploads?.filter((upload) => upload.is_current)).toHaveLength(1);
  });

  it("rejects finalize for a superseded upload", async () => {
    const fixture = await createDeliveredAnswerFixture();
    const first = await expectInitiateOk(
      await postInitiate(fixture.student.token, {
        submission_answer_id: fixture.submissionAnswerId,
        page_count: 1,
      }),
    );
    await expectInitiateOk(
      await postInitiate(fixture.student.token, {
        submission_answer_id: fixture.submissionAnswerId,
        page_count: 1,
      }),
    );

    const response = await postFinalize(fixture.student.token, first.answer_upload_id, {
      answer_upload_id: first.answer_upload_id,
      pages_uploaded: 1,
    });

    await expectApiError(response, 403, "FORBIDDEN");
    await expect(getSubmissionAnswerStatus(fixture.submissionAnswerId)).resolves.toBe(
      "not_started",
    );
  });

  it("resets uploaded answer status when a replacement upload is initiated", async () => {
    const fixture = await createDeliveredAnswerFixture();
    const first = await expectInitiateOk(
      await postInitiate(fixture.student.token, {
        submission_answer_id: fixture.submissionAnswerId,
        page_count: 1,
      }),
    );

    await expectApiOk(
      await postFinalize(fixture.student.token, first.answer_upload_id, {
        answer_upload_id: first.answer_upload_id,
        pages_uploaded: 1,
      }),
    );
    await expect(getSubmissionAnswerStatus(fixture.submissionAnswerId)).resolves.toBe("uploaded");

    const second = await expectInitiateOk(
      await postInitiate(fixture.student.token, {
        submission_answer_id: fixture.submissionAnswerId,
        page_count: 1,
      }),
    );
    await expect(getSubmissionAnswerStatus(fixture.submissionAnswerId)).resolves.toBe(
      "not_started",
    );

    await expectApiError(
      await postFinalize(fixture.student.token, first.answer_upload_id, {
        answer_upload_id: first.answer_upload_id,
        pages_uploaded: 1,
      }),
      403,
      "FORBIDDEN",
    );
    await expectApiOk(
      await postFinalize(fixture.student.token, second.answer_upload_id, {
        answer_upload_id: second.answer_upload_id,
        pages_uploaded: 1,
      }),
    );
    await expect(getSubmissionAnswerStatus(fixture.submissionAnswerId)).resolves.toBe("uploaded");
  });

  it("enforces storage size limits, accepts a small image, and keeps objects private", async () => {
    const fixture = await createDeliveredAnswerFixture();
    const initiateBody = await expectInitiateOk(
      await postInitiate(fixture.student.token, {
        submission_answer_id: fixture.submissionAnswerId,
        page_count: 2,
      }),
    );

    const oversizedUrl = initiateBody.upload_urls[0];
    expect(oversizedUrl).toBeTruthy();
    const oversized = await getStorageTarget(oversizedUrl!);
    const oversizedUpload = await anon.storage
      .from(answerImagesBucket)
      .uploadToSignedUrl(oversized.path, oversized.token, Buffer.alloc(maxUploadBytes + 1), {
        contentType: "image/jpeg",
      });
    expect(oversizedUpload.error).toBeTruthy();

    const smallUrl = initiateBody.upload_urls[1];
    expect(smallUrl).toBeTruthy();
    const small = await getStorageTarget(smallUrl!);
    const smallUpload = await anon.storage
      .from(answerImagesBucket)
      .uploadToSignedUrl(small.path, small.token, smallPng(), {
        contentType: "image/png",
      });
    expect(smallUpload.error).toBeNull();

    const unauthenticatedRead = await fetch(
      `${supabaseUrl()}/storage/v1/object/${answerImagesBucket}/${encodeURIComponent(small.path)}`,
    );
    expect([400, 401, 403, 404]).toContain(unauthenticatedRead.status);
    expect(unauthenticatedRead.ok).toBe(false);
  });
});

function ensureSupabaseEnv() {
  if (
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
    process.env.SUPABASE_SERVICE_ROLE_KEY
  ) {
    return;
  }

  // Node 20+ on Windows rejects execFileSync("pnpm.cmd", ...) with EINVAL
  // (CVE-2024-27980). Wrap via cmd.exe like the other suites do so this runs.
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
  const status = JSON.parse(rawStatus) as {
    API_URL: string;
    ANON_KEY: string;
    SERVICE_ROLE_KEY: string;
  };

  process.env.NEXT_PUBLIC_SUPABASE_URL ??= status.API_URL;
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= status.ANON_KEY;
  process.env.SUPABASE_URL ??= status.API_URL;
  process.env.SUPABASE_ANON_KEY ??= status.ANON_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY ??= status.SERVICE_ROLE_KEY;
}

function supabaseUrl() {
  const value = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
  if (!value) {
    throw new Error("Supabase URL is not configured");
  }
  return value;
}

function supabaseAnonKey() {
  const value =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;
  if (!value) {
    throw new Error("Supabase anon key is not configured");
  }
  return value;
}

function serviceClient() {
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceRoleKey) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured");
  }
  return createClient(supabaseUrl(), serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function anonClient() {
  return createClient(supabaseUrl(), supabaseAnonKey(), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function authedClient(token: string) {
  return createClient(supabaseUrl(), supabaseAnonKey(), {
    auth: { autoRefreshToken: false, persistSession: false },
    global: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });
}

async function createTeacher() {
  const teacher = await createActor("teacher");
  await bestEffortCreateActiveTeacherPlan(teacher.userId);
  return teacher;
}

async function createStudent() {
  return createActor("student");
}

async function createActor(role: "teacher" | "student"): Promise<Actor> {
  const email = `${role}-${randomUUID()}@uploads.test`;
  const password = `Upload-test-${randomUUID()}!`;
  const fullName = `${role} Upload Test`;

  const authUser = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (authUser.error || !authUser.data.user) {
    throw new Error(authUser.error?.message ?? "failed to create auth user");
  }

  const rpc = await service.rpc("create_signup_identity", {
    p_auth_user_id: authUser.data.user.id,
    p_role: role,
    p_full_name: fullName,
    p_email: email,
  });
  if (rpc.error || !rpc.data?.[0]) {
    throw new Error(rpc.error?.message ?? `failed to create ${role} profile`);
  }

  const profileId = rpc.data[0].profile_id;
  const authUserId = authUser.data.user.id;

  const signIn = await anon.auth.signInWithPassword({ email, password });
  if (signIn.error) {
    throw signIn.error;
  }
  const token = signIn.data.session?.access_token;
  if (!token) {
    throw new Error(`Failed to sign in created ${role}`);
  }

  cleanupState.authUserIds.add(authUserId);
  return { userId: profileId, authUserId, email, token };
}

async function bestEffortCreateActiveTeacherPlan(teacherId: string) {
  const planStart = new Date(Date.now() - 60_000).toISOString();
  const planEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await service
    .from("teacher_plan_periods")
    .insert({
      teacher_id: teacherId,
      status: "active",
      started_at: planStart,
      expires_at: planEnd,
      included_credits_granted: 500,
    })
    .select("id")
    .single();
  if (!error && data?.id) {
    cleanupState.genericRows.push({ table: "teacher_plan_periods", id: data.id });
  }
}

async function createDeliveredAnswerFixture(): Promise<DeliveredAnswerFixture> {
  const teacher = await createTeacher();
  const student = await createStudent();
  const outsider = await createStudent();
  const batchId = await createBatch(teacher.userId);
  const assignmentId = await createReadyAssignment(teacher.userId);

  await createSelectedQuestion(assignmentId);
  await createEnrollment(batchId, student.userId);
  await deliverAssignment(teacher.token, assignmentId, batchId);

  const { data: delivery, error: deliveryError } = await service
    .from("assignment_deliveries")
    .select("id")
    .eq("assignment_id", assignmentId)
    .eq("batch_id", batchId)
    .single();
  expect(deliveryError).toBeNull();
  expect(delivery).toBeTruthy();

  const { data: submissions, error: submissionsError } = await service
    .from("submissions")
    .select("id")
    .eq("assignment_delivery_id", delivery!.id)
    .eq("student_id", student.userId);
  expect(submissionsError).toBeNull();
  for (const submission of submissions ?? []) {
    cleanupState.submissionIds.add(submission.id);
  }

  const { data: answer, error: answerError } = await service
    .from("submission_answers")
    .select("id, submission_id")
    .eq("student_id", student.userId)
    .single();
  expect(answerError).toBeNull();
  expect(answer).toBeTruthy();
  expect(answer!.id).toEqual(expect.any(String));
  cleanupState.submissionAnswerIds.add(answer!.id);
  if (answer!.submission_id) {
    cleanupState.submissionIds.add(answer!.submission_id);
  }

  return {
    teacher,
    student,
    outsider,
    assignmentId,
    batchId,
    submissionAnswerId: answer!.id,
  };
}

function randomJoinCode(): string {
  const alphabet = "BCDFGHJKMNPQRSTVWXYZ23456789";
  const seed = randomUUID().replace(/-/g, "");
  let code = "";
  for (let i = 0; i < 10; i++) {
    const byte = Number.parseInt(seed.slice(i * 2, i * 2 + 2), 16);
    code += alphabet[byte % alphabet.length];
  }
  return code;
}

async function createBatch(teacherId: string) {
  const { data, error } = await service
    .from("batches")
    .insert({
      teacher_id: teacherId,
      name: `Upload Test Batch ${randomUUID()}`,
      subject: "Mathematics",
      join_code: randomJoinCode(),
      status: "active",
    })
    .select("id")
    .single();

  expect(error).toBeNull();
  expect(data).toBeTruthy();
  expect(data!.id).toEqual(expect.any(String));
  cleanupState.batchIds.add(data!.id);
  return data!.id;
}

async function createReadyAssignment(teacherId: string) {
  const { data, error } = await service
    .from("assignments")
    .insert({
      teacher_id: teacherId,
      title: `Upload Test Assignment ${randomUUID()}`,
      subject: "Mathematics",
      status: "ready",
      extraction_status: "confirmed",
    })
    .select("id")
    .single();

  expect(error).toBeNull();
  expect(data).toBeTruthy();
  expect(data!.id).toEqual(expect.any(String));
  cleanupState.assignmentIds.add(data!.id);
  return data!.id;
}

async function createSelectedQuestion(assignmentId: string) {
  const { data, error } = await service
    .from("assignment_questions")
    .insert({
      assignment_id: assignmentId,
      question_text: "Find the value of x when 2x + 4 = 10.",
      rubric_notes: "Award full marks for x = 3 with clear working.",
      max_marks: 4,
      display_order: 1,
      question_number: "1",
      is_selected: true,
    })
    .select("id")
    .single();

  expect(error).toBeNull();
  expect(data).toBeTruthy();
  expect(data!.id).toEqual(expect.any(String));
}

async function createEnrollment(batchId: string, studentId: string) {
  const now = new Date().toISOString();
  const { error } = await service.from("enrollments").insert({
    batch_id: batchId,
    student_id: studentId,
    status: "active",
    requested_at: now,
    responded_at: now,
    joined_at: now,
    last_activated_at: now,
  });

  expect(error).toBeNull();
}

async function deliverAssignment(
  teacherToken: string,
  assignmentId: string,
  batchId: string,
) {
  const teacherClient = authedClient(teacherToken);
  const deadline = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  const { error } = await teacherClient.rpc("teacher_deliver_assignment", {
    p_assignment_id: assignmentId,
    p_batch_id: batchId,
    p_deadline: deadline,
  });
  if (error) {
    throw error;
  }
}

async function postInitiate(
  token: string | null,
  body: { submission_answer_id: string; page_count: number },
) {
  return initiateUpload(
    jsonRequest("/api/v1/uploads/initiate", {
      token,
      idempotencyKey: nextIdempotencyKey("initiate"),
      body,
    }),
  );
}

async function postFinalize(
  token: string | null,
  id: string,
  body: { answer_upload_id: string; pages_uploaded: number },
) {
  return finalizeUpload(
    jsonRequest(`/api/v1/uploads/${id}/finalize`, {
      token,
      idempotencyKey: nextIdempotencyKey("finalize"),
      body,
    }),
    { params: Promise.resolve({ id }) },
  );
}

function jsonRequest(
  path: string,
  options: {
    token: string | null;
    idempotencyKey: string | null;
    body: unknown;
  },
) {
  const headers = new Headers({
    "content-type": "application/json",
    "x-forwarded-for": nextForwardedFor(),
  });
  if (options.token) {
    headers.set("authorization", `Bearer ${options.token}`);
  }
  if (options.idempotencyKey) {
    headers.set("idempotency-key", options.idempotencyKey);
  }

  return new Request(`http://localhost:3000${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(options.body),
  });
}

function nextForwardedFor() {
  ipCounter += 1;
  return `203.0.113.${ipCounter}`;
}

function nextIdempotencyKey(prefix: string) {
  const key = `${prefix}-${randomUUID()}`;
  cleanupState.idempotencyKeys.add(key);
  return key;
}

async function expectInitiateOk(response: Response) {
  expect(response.status).toBe(200);
  const body = (await readJson(response)) as InitiateUploadResponse;
  expect(body).toEqual({
    answer_upload_id: expect.any(String),
    upload_urls: expect.any(Array),
  });
  cleanupState.answerUploadIds.add(body.answer_upload_id);
  return body;
}

async function expectApiError(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  const body = await readJson(response);
  expect(body).toMatchObject({
    error: {
      code,
    },
  });
}

async function expectApiOk(response: Response) {
  expect(response.status).toBe(200);
  return readJson(response);
}

async function readJson(response: Response) {
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

async function countAnswerUploads(submissionAnswerId: string) {
  const { count, error } = await service
    .from("answer_uploads")
    .select("id", { count: "exact", head: true })
    .eq("submission_answer_id", submissionAnswerId);
  expect(error).toBeNull();
  return count ?? 0;
}

async function getSubmissionAnswerStatus(submissionAnswerId: string) {
  const { data, error } = await service
    .from("submission_answers")
    .select("status")
    .eq("id", submissionAnswerId)
    .single();
  expect(error).toBeNull();
  return data?.status ?? null;
}

async function uploadSmallImages(uploadUrls: InitiateUploadUrl[]) {
  for (const uploadUrl of uploadUrls) {
    const target = await getStorageTarget(uploadUrl);
    const { error } = await anon.storage
      .from(answerImagesBucket)
      .uploadToSignedUrl(target.path, target.token, smallPng(), {
        contentType: "image/png",
      });
    expect(error).toBeNull();
  }
}

async function getStorageTarget(uploadUrl: InitiateUploadUrl) {
  const parsed = parseSignedUploadUrl(uploadUrl.signed_upload_url);
  const { data, error } = await service
    .from("answer_upload_images")
    .select("storage_path")
    .eq("id", uploadUrl.answer_upload_image_id)
    .single();

  expect(error).toBeNull();
  const storagePath = data?.storage_path as string | undefined;
  expect(storagePath).toEqual(expect.any(String));
  expect(parsed.path).toBe(storagePath);

  return {
    path: storagePath as string,
    token: parsed.token,
  };
}

function parseSignedUploadUrl(signedUploadUrl: string) {
  const url = new URL(signedUploadUrl);
  const token = url.searchParams.get("token");
  expect(token).toEqual(expect.any(String));

  const marker = `/storage/v1/object/upload/sign/${answerImagesBucket}/`;
  const markerIndex = url.pathname.indexOf(marker);
  expect(markerIndex).toBeGreaterThanOrEqual(0);

  return {
    path: decodeURIComponent(url.pathname.slice(markerIndex + marker.length)),
    token: token as string,
  };
}

function smallPng() {
  return Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=",
    "base64",
  );
}

function freshCleanupState(): CleanupState {
  return {
    authUserIds: new Set(),
    assignmentIds: new Set(),
    batchIds: new Set(),
    submissionIds: new Set(),
    submissionAnswerIds: new Set(),
    answerUploadIds: new Set(),
    idempotencyKeys: new Set(),
    genericRows: [],
  };
}

async function cleanupCreatedRows(state: CleanupState) {
  await cleanupStorageObjects(state);

  const uploadIds = [...state.answerUploadIds];
  if (uploadIds.length > 0) {
    await deleteIn("answer_upload_images", "answer_upload_id", uploadIds);
    await deleteIn("answer_uploads", "id", uploadIds);
  }
  if (state.submissionAnswerIds.size > 0) {
    await deleteIn("answer_uploads", "submission_answer_id", [
      ...state.submissionAnswerIds,
    ]);
    await deleteIn("submission_answers", "id", [...state.submissionAnswerIds]);
  }
  if (state.submissionIds.size > 0) {
    await deleteIn("submission_answers", "submission_id", [...state.submissionIds]);
    await deleteIn("submissions", "id", [...state.submissionIds]);
  }
  if (state.assignmentIds.size > 0) {
    await deleteIn("assignment_questions", "assignment_id", [
      ...state.assignmentIds,
    ]);
    await deleteIn("assignments", "id", [...state.assignmentIds]);
  }
  if (state.batchIds.size > 0) {
    await deleteIn("enrollments", "batch_id", [...state.batchIds]);
    await deleteIn("batches", "id", [...state.batchIds]);
  }
  if (state.idempotencyKeys.size > 0) {
    await deleteIn("idempotency_keys", "key", [...state.idempotencyKeys]);
    await deleteIn("idempotency_keys", "idempotency_key", [
      ...state.idempotencyKeys,
    ]);
  }

  for (const row of state.genericRows.reverse()) {
    await deleteIn(row.table, "id", [row.id]);
  }

  for (const authUserId of state.authUserIds) {
    await service.auth.admin.deleteUser(authUserId);
  }
}

async function cleanupStorageObjects(state: CleanupState) {
  const uploadIds = new Set(state.answerUploadIds);
  if (state.submissionAnswerIds.size > 0) {
    const { data } = await service
      .from("answer_uploads")
      .select("id")
      .in("submission_answer_id", [...state.submissionAnswerIds]);
    for (const upload of data ?? []) {
      uploadIds.add(upload.id);
    }
  }

  if (uploadIds.size === 0) {
    return;
  }

  const { data } = await service
    .from("answer_upload_images")
    .select("storage_path")
    .in("answer_upload_id", [...uploadIds]);
  const paths = (data ?? [])
    .map((image) => image.storage_path)
    .filter((path): path is string => Boolean(path));

  if (paths.length > 0) {
    await service.storage.from(answerImagesBucket).remove(paths);
  }
}

async function deleteIn(table: string, column: string, values: string[]) {
  if (values.length === 0) {
    return;
  }
  await service.from(table).delete().in(column, values);
}
