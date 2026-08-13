import { execSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { POST as submitSubmission } from "../src/app/api/v1/submissions/[id]/submit/route";
import { POST as reopenSubmission } from "../src/app/api/v1/submissions/[id]/reopen/route";
import { POST as initiateUpload } from "../src/app/api/v1/uploads/initiate/route";
import { POST as finalizeUpload } from "../src/app/api/v1/uploads/[id]/finalize/route";

type ErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "VALIDATION_FAILED"
  | "DELIVERY_CLOSED"
  | "REOPEN_NOT_ALLOWED"
  | "UPLOAD_WINDOW_CLOSED"
  | "IDEMPOTENCY_KEY_REQUIRED"
  | "IDEMPOTENCY_KEY_REUSED"
  | "IDEMPOTENCY_IN_PROGRESS"
  | "RATE_LIMIT_EXCEEDED"
  | "INTERNAL_ERROR";

type Actor = {
  id: string;
  authUserId: string;
  email: string;
  accessToken: string;
  role: "teacher" | "student";
};

type SubmissionSeed = {
  submissionId: string;
  submissionAnswerId: string;
  student: Actor;
};

type DeliveredSeed = {
  teacher: Actor;
  students: Actor[];
  batchId: string;
  assignmentId: string;
  questionIds: string[];
  deliveryId: string;
  submissions: SubmissionSeed[];
};

type PendingUpload = {
  uploadId: string;
  imageIds: string[];
};

type CleanupState = {
  authUserIds: string[];
  teacherIds: string[];
  studentIds: string[];
  teacherPlanPeriodIds: string[];
  batchIds: string[];
  assignmentIds: string[];
  questionIds: string[];
  deliveryIds: string[];
  submissionIds: string[];
  submissionAnswerIds: string[];
  answerUploadIds: string[];
  answerUploadImageIds: string[];
};

type IdRouteHandler = (
  request: Request,
  context: { params: Promise<{ id: string }> },
) => Promise<Response>;

const PASSWORD = "Passw0rd!123";
const TEST_ORIGIN = "http://localhost";

let service: SupabaseClient;
let anon: SupabaseClient;
let cleanup: CleanupState = emptyCleanup();
let ipCounter = 10;

function emptyCleanup(): CleanupState {
  return {
    authUserIds: [],
    teacherIds: [],
    studentIds: [],
    teacherPlanPeriodIds: [],
    batchIds: [],
    assignmentIds: [],
    questionIds: [],
    deliveryIds: [],
    submissionIds: [],
    submissionAnswerIds: [],
    answerUploadIds: [],
    answerUploadImageIds: [],
  };
}

function ensureSupabaseEnv() {
  if (
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.SUPABASE_SERVICE_ROLE_KEY &&
    process.env.SUPABASE_ANON_KEY &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return;
  }

  const rawStatus = execSync("pnpm exec supabase status -o json", {
    encoding: "utf8",
  });
  const jsonStart = rawStatus.indexOf("{");
  if (jsonStart === -1) {
    throw new Error("Supabase status did not return JSON.");
  }

  const status = JSON.parse(rawStatus.slice(jsonStart)) as Record<
    string,
    string
  >;

  process.env.NEXT_PUBLIC_SUPABASE_URL =
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? status.API_URL;
  process.env.SUPABASE_SERVICE_ROLE_KEY =
    process.env.SUPABASE_SERVICE_ROLE_KEY ?? status.SERVICE_ROLE_KEY;
  process.env.SUPABASE_ANON_KEY =
    process.env.SUPABASE_ANON_KEY ?? status.ANON_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? status.ANON_KEY;
}

function supabaseClient(key: string) {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  });
}

beforeAll(() => {
  ensureSupabaseEnv();
  service = supabaseClient(process.env.SUPABASE_SERVICE_ROLE_KEY!);
  anon = supabaseClient(process.env.SUPABASE_ANON_KEY!);
});

beforeEach(() => {
  cleanup = emptyCleanup();
});

afterEach(async () => {
  await cleanupRows();
});

describe("submissions submit/reopen API", () => {
  it("submits an in-progress submission and persists the submitted timestamp", async () => {
    const seed = await createDeliveredAssignment();
    const submission = seed.submissions[0]!;
    await updateSubmission(submission.submissionId, { status: "in_progress" });

    const response = await postSubmit(
      submission.submissionId,
      submission.student,
    );

    await expectOk(response);
    const row = await getSubmission(submission.submissionId);
    expect(row.status).toBe("submitted");
    expect(row.submitted_at).toEqual(expect.any(String));
  });

  it("submits a not-started submission directly", async () => {
    const seed = await createDeliveredAssignment();
    const submission = seed.submissions[0]!;

    const response = await postSubmit(
      submission.submissionId,
      submission.student,
    );

    await expectOk(response);
    const row = await getSubmission(submission.submissionId);
    expect(row.status).toBe("submitted");
    expect(row.submitted_at).toEqual(expect.any(String));
  });

  it("replays submit with the same idempotency key without changing the final state", async () => {
    const seed = await createDeliveredAssignment();
    const submission = seed.submissions[0]!;
    await updateSubmission(submission.submissionId, { status: "in_progress" });
    const idempotencyKey = newIdempotencyKey();

    const first = await postSubmit(submission.submissionId, submission.student, {
      idempotencyKey,
    });
    await expectOk(first);

    const second = await postSubmit(submission.submissionId, submission.student, {
      idempotencyKey,
    });
    await expectOk(second);

    const row = await getSubmission(submission.submissionId);
    expect(row.status).toBe("submitted");
    expect(row.submitted_at).toEqual(expect.any(String));
  });

  it("scopes idempotency keys per endpoint (a key reused on a different command is independent)", async () => {
    const seed = await createDeliveredAssignment();
    const submission = seed.submissions[0]!;
    await updateSubmission(submission.submissionId, { status: "in_progress" });
    const idempotencyKey = newIdempotencyKey();

    const submitResponse = await postSubmit(
      submission.submissionId,
      submission.student,
      { idempotencyKey },
    );
    await expectOk(submitResponse);

    // Idempotency keys are scoped per endpoint+resource (see deliver.ts), so the
    // same key on a different command executes independently.
    const reopenResponse = await postReopen(
      submission.submissionId,
      submission.student,
      { idempotencyKey },
    );
    await expectOk(reopenResponse);
  });

  it("rejects submit after the delivery deadline has passed", async () => {
    const seed = await createDeliveredAssignment();
    const submission = seed.submissions[0]!;
    await updateSubmission(submission.submissionId, { status: "in_progress" });
    await makeDeliveryOverdue(seed.deliveryId);

    const response = await postSubmit(
      submission.submissionId,
      submission.student,
    );

    await expectError(response, 409, "DELIVERY_CLOSED");
  });

  it("reopens a manually submitted submission while the delivery is still open", async () => {
    const seed = await createDeliveredAssignment();
    const submission = seed.submissions[0]!;
    await updateSubmission(submission.submissionId, {
      status: "submitted",
      submitted_at: new Date().toISOString(),
      auto_submitted_at: null,
    });

    const response = await postReopen(
      submission.submissionId,
      submission.student,
    );

    const body = await expectOk(response);
    expect((body as { reopen_count?: number }).reopen_count).toBe(1);
    const row = await getSubmission(submission.submissionId);
    expect(row.status).toBe("in_progress");
    expect(row.reopen_count).toBe(1);

    const resubmit = await postSubmit(
      submission.submissionId,
      submission.student,
    );
    await expectOk(resubmit);
    const submittedAgain = await getSubmission(submission.submissionId);
    expect(submittedAgain.status).toBe("submitted");
    expect(submittedAgain.reopen_count).toBe(1);
  });

  it("rejects reopen when the submission is not in a reopenable state", async () => {
    const seed = await createDeliveredAssignment();
    const submission = seed.submissions[0]!;
    await updateSubmission(submission.submissionId, { status: "in_progress" });

    const response = await postReopen(
      submission.submissionId,
      submission.student,
    );

    await expectError(response, 409, "REOPEN_NOT_ALLOWED");
  });

  it("rejects reopen after the delivery has closed", async () => {
    const seed = await createDeliveredAssignment();
    const submission = seed.submissions[0]!;
    await updateSubmission(submission.submissionId, {
      status: "submitted",
      submitted_at: new Date().toISOString(),
    });
    await closeDelivery(seed.deliveryId);

    const response = await postReopen(
      submission.submissionId,
      submission.student,
    );

    await expectError(response, 409, "REOPEN_NOT_ALLOWED");
  });

  it("rejects submit by a different student", async () => {
    const seed = await createDeliveredAssignment({ studentCount: 2 });
    const submission = seed.submissions[0]!;
    const otherStudent = seed.students[1]!;
    await updateSubmission(submission.submissionId, { status: "in_progress" });

    const response = await postSubmit(submission.submissionId, otherStudent);

    await expectError(response, 403, "FORBIDDEN");
  });

  it("rejects reopen by a different student", async () => {
    const seed = await createDeliveredAssignment({ studentCount: 2 });
    const submission = seed.submissions[0]!;
    const otherStudent = seed.students[1]!;
    await updateSubmission(submission.submissionId, {
      status: "submitted",
      submitted_at: new Date().toISOString(),
    });

    const response = await postReopen(submission.submissionId, otherStudent);

    await expectError(response, 403, "FORBIDDEN");
  });

  it("rejects submit and reopen by a teacher", async () => {
    const seed = await createDeliveredAssignment();
    const submission = seed.submissions[0]!;
    await updateSubmission(submission.submissionId, { status: "in_progress" });

    const submitResponse = await postSubmit(
      submission.submissionId,
      seed.teacher,
    );
    await expectError(submitResponse, 403, "FORBIDDEN");

    await updateSubmission(submission.submissionId, {
      status: "submitted",
      submitted_at: new Date().toISOString(),
    });

    const reopenResponse = await postReopen(
      submission.submissionId,
      seed.teacher,
    );
    await expectError(reopenResponse, 403, "FORBIDDEN");
  });

  it("rejects unauthenticated submit and reopen requests", async () => {
    const seed = await createDeliveredAssignment();
    const submission = seed.submissions[0]!;

    const submitResponse = await postSubmit(submission.submissionId, null);
    await expectError(submitResponse, 401, "UNAUTHORIZED");

    const reopenResponse = await postReopen(submission.submissionId, null);
    await expectError(reopenResponse, 401, "UNAUTHORIZED");
  });

  it("requires an Idempotency-Key for submit and reopen", async () => {
    const seed = await createDeliveredAssignment();
    const submission = seed.submissions[0]!;

    const submitResponse = await postSubmit(
      submission.submissionId,
      submission.student,
      { idempotencyKey: null },
    );
    await expectError(submitResponse, 400, "IDEMPOTENCY_KEY_REQUIRED");

    const reopenResponse = await postReopen(
      submission.submissionId,
      submission.student,
      { idempotencyKey: null },
    );
    await expectError(reopenResponse, 400, "IDEMPOTENCY_KEY_REQUIRED");
  });

  it("rejects malformed submission ids for submit and reopen", async () => {
    const student = await createStudent("malformed-id-student");

    const submitResponse = await postSubmit("not-a-uuid", student);
    await expectError(submitResponse, 400, "VALIDATION_FAILED");

    const reopenResponse = await postReopen("not-a-uuid", student);
    await expectError(reopenResponse, 400, "VALIDATION_FAILED");
  });
});

describe("deadline auto-close and upload finalize grace", () => {
  it("closes overdue deliveries, auto-submits in-progress submissions, and enqueues a DeliveryClosedEvent", async () => {
    const seed = await createDeliveredAssignment({ studentCount: 2 });
    const inProgressSubmission = seed.submissions[0]!;
    const notStartedSubmission = seed.submissions[1]!;
    await updateSubmission(inProgressSubmission.submissionId, { status: "in_progress" });
    await makeDeliveryOverdue(seed.deliveryId);

    const { data: closedCount, error } = await service.rpc("auto_close_overdue_deliveries");
    expect(error).toBeNull();
    expect(closedCount).toBe(1);

    const delivery = await getDelivery(seed.deliveryId);
    expect(delivery.status).toBe("closed");
    expect(delivery.closed_at).toEqual(expect.any(String));

    const submittedRow = await getSubmission(inProgressSubmission.submissionId);
    expect(submittedRow.status).toBe("submitted");
    expect(submittedRow.auto_submitted_at).toEqual(expect.any(String));

    const missedRow = await getSubmission(notStartedSubmission.submissionId);
    expect(missedRow.status).toBe("missed_not_submitted");

    const { data: secondClosedCount, error: secondCloseError } =
      await service.rpc("auto_close_overdue_deliveries");
    expect(secondCloseError).toBeNull();
    expect(secondClosedCount).toBe(0);

    // The delivery_events queue is global and persists across runs; drain to
    // find this delivery's event rather than assuming it is the oldest.
    let event: unknown = null;
    for (let i = 0; i < 100; i += 1) {
      const { data } = await service.rpc("pop_queue_once", { p_queue_name: "delivery_events" });
      const next = Array.isArray(data) ? data[0] : data;
      if (!next) break;
      if (findNested(next, "delivery_id") === seed.deliveryId) {
        event = next;
        break;
      }
    }
    expect(event).toBeTruthy();
    expect(findNested(event, "teacher_id")).toBe(seed.teacher.id);
    expect(findNested(event, "closed_at")).toEqual(expect.any(String));
    const eventType =
      findNested(event, "event_type") ??
      findNested(event, "type") ??
      findNested(event, "name");
    expect(String(eventType)).toMatch(/DeliveryClosedEvent|delivery[._-]?closed/i);
  });

  it("finalizes an open-delivery upload, marks the submission in progress, and does not mark it late", async () => {
    const seed = await createDeliveredAssignment();
    const submission = seed.submissions[0]!;
    const pendingUpload = await initiateCurrentUpload(submission);

    const response = await postFinalizeUpload(pendingUpload, submission.student);

    await expectOk(response);
    const upload = await getAnswerUpload(pendingUpload.uploadId);
    expect(upload.late_arrival).toBe(false);
    const row = await getSubmission(submission.submissionId);
    expect(row.status).toBe("in_progress");
  });

  it("allows the current upload to finalize within the post-close grace window and marks it as a late arrival", async () => {
    const seed = await createDeliveredAssignment();
    const submission = seed.submissions[0]!;
    const pendingUpload = await initiateCurrentUpload(submission);
    await updateSubmission(submission.submissionId, { status: "in_progress" });
    await makeDeliveryOverdue(seed.deliveryId);

    const { error } = await service.rpc("auto_close_overdue_deliveries");
    expect(error).toBeNull();
    await popDeliveryEvent();

    const response = await postFinalizeUpload(pendingUpload, submission.student);

    await expectOk(response);
    const upload = await getAnswerUpload(pendingUpload.uploadId);
    expect(upload.late_arrival).toBe(true);
  });

  it("rejects upload finalize after the five-minute post-close upload window", async () => {
    const seed = await createDeliveredAssignment();
    const submission = seed.submissions[0]!;
    const pendingUpload = await initiateCurrentUpload(submission);
    await updateSubmission(submission.submissionId, { status: "in_progress" });
    await makeDeliveryOverdue(seed.deliveryId);

    const { error } = await service.rpc("auto_close_overdue_deliveries");
    expect(error).toBeNull();
    await popDeliveryEvent();
    await updateDelivery(seed.deliveryId, {
      closed_at: new Date(Date.now() - 6 * 60 * 1000).toISOString(),
    });

    const response = await postFinalizeUpload(pendingUpload, submission.student);

    await expectError(response, 409, "UPLOAD_WINDOW_CLOSED");
  });

  it("rejects finalize for a submission that was missed at auto-close", async () => {
    const seed = await createDeliveredAssignment();
    const submission = seed.submissions[0]!;
    const pendingUpload = await initiateCurrentUpload(submission);
    await makeDeliveryOverdue(seed.deliveryId);

    const { error } = await service.rpc("auto_close_overdue_deliveries");
    expect(error).toBeNull();
    await popDeliveryEvent();

    const missed = await getSubmission(submission.submissionId);
    expect(missed.status).toBe("missed_not_submitted");

    const response = await postFinalizeUpload(pendingUpload, submission.student);

    await expectError(response, 409, "UPLOAD_WINDOW_CLOSED");
  });

  it("rejects initiating a new upload after auto-close without creating upload rows", async () => {
    const seed = await createDeliveredAssignment();
    const submission = seed.submissions[0]!;
    await updateSubmission(submission.submissionId, { status: "in_progress" });
    await makeDeliveryOverdue(seed.deliveryId);

    const { error } = await service.rpc("auto_close_overdue_deliveries");
    expect(error).toBeNull();
    await popDeliveryEvent();

    const beforeCount = await countAnswerUploadsForAnswer(submission.submissionAnswerId);
    const response = await postInitiateUpload(submission.student, {
      submission_answer_id: submission.submissionAnswerId,
      page_count: 1,
    });

    await expectError(response, 409, "UPLOAD_WINDOW_CLOSED");
    const afterCount = await countAnswerUploadsForAnswer(submission.submissionAnswerId);
    expect(afterCount).toBe(beforeCount);
  });
});

async function createDeliveredAssignment(options: { studentCount?: number } = {}) {
  const studentCount = options.studentCount ?? 1;
  const teacher = await createTeacher("teacher");
  const students: Actor[] = [];
  for (let index = 0; index < studentCount; index += 1) {
    students.push(await createStudent(`student-${index + 1}`));
  }

  const batchId = await createBatch(teacher.id);
  for (const student of students) {
    await enrollStudent(batchId, student.id);
  }

  const assignmentId = await createAssignment(teacher.id, batchId);
  const questionIds = [await createAssignmentQuestion(assignmentId)];
  const deadline = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  const deliveryId = await deliverAssignment(
    teacher.accessToken,
    assignmentId,
    batchId,
    deadline,
  );

  const submissions: SubmissionSeed[] = [];
  for (const student of students) {
    const submissionId = await findSubmission(deliveryId, student.id);
    const submissionAnswerId = await findSubmissionAnswer(
      deliveryId,
      submissionId,
      student.id,
    );
    cleanup.submissionIds.push(submissionId);
    cleanup.submissionAnswerIds.push(submissionAnswerId);
    submissions.push({ submissionId, submissionAnswerId, student });
  }

  return {
    teacher,
    students,
    batchId,
    assignmentId,
    questionIds,
    deliveryId,
    submissions,
  } satisfies DeliveredSeed;
}

async function createTeacher(label: string): Promise<Actor> {
  const actor = await createSignedInActor(label, "teacher");
  const teacherId = await findProfileId("teachers", actor.authUserId, actor.email);
  cleanup.teacherIds.push(teacherId);

  const now = Date.now();
  const { data, error } = await service
    .from("teacher_plan_periods")
    .insert({
      teacher_id: teacherId,
      status: "active",
      started_at: new Date(now - 60 * 1000).toISOString(),
      expires_at: new Date(now + 30 * 24 * 60 * 60 * 1000).toISOString(),
      included_credits_granted: 10_000,
    })
    .select("id")
    .single();

  expect(error).toBeNull();
  if (typeof data?.id === "string") {
    cleanup.teacherPlanPeriodIds.push(data.id);
  }

  return { ...actor, id: teacherId };
}

async function createStudent(label: string): Promise<Actor> {
  const actor = await createSignedInActor(label, "student");
  const studentId = await findProfileId("students", actor.authUserId, actor.email);
  cleanup.studentIds.push(studentId);
  return { ...actor, id: studentId };
}

async function createSignedInActor(
  label: string,
  role: "teacher" | "student",
): Promise<Actor> {
  const email = `${label}-${randomUUID()}@example.test`;
  const { data: created, error: createError } =
    await service.auth.admin.createUser({
      email,
      password: PASSWORD,
      email_confirm: true,
    });
  expect(createError).toBeNull();
  const authUserId = created.user?.id;
  if (!authUserId) {
    throw new Error("Expected Supabase admin createUser to return a user id.");
  }
  cleanup.authUserIds.push(authUserId);

  const { error: identityError } = await service.rpc("create_signup_identity", {
    p_auth_user_id: authUserId,
    p_role: role,
    p_full_name: `${role} ${label}`,
    p_email: email,
  });
  expect(identityError).toBeNull();

  const { data: signedIn, error: signInError } =
    await anon.auth.signInWithPassword({
      email,
      password: PASSWORD,
    });
  expect(signInError).toBeNull();
  const accessToken = signedIn.session?.access_token;
  if (!accessToken) {
    throw new Error("Expected Supabase signInWithPassword to return a session.");
  }

  return {
    id: "",
    authUserId,
    email,
    accessToken,
    role,
  };
}

async function findProfileId(table: string, authUserId: string, email: string) {
  const attempts: Array<() => Promise<string | null>> = [
    async () => {
      const { data, error } = await service
        .from(table)
        .select("id")
        .eq("auth_user_id", authUserId)
        .maybeSingle();
      if (error) return null;
      return typeof data?.id === "string" ? data.id : null;
    },
    async () => {
      const { data, error } = await service
        .from(table)
        .select("id")
        .eq("user_id", authUserId)
        .maybeSingle();
      if (error) return null;
      return typeof data?.id === "string" ? data.id : null;
    },
    async () => {
      const { data, error } = await service
        .from(table)
        .select("id")
        .eq("email", email)
        .maybeSingle();
      if (error) return null;
      return typeof data?.id === "string" ? data.id : null;
    },
  ];

  for (const attempt of attempts) {
    const id = await attempt();
    if (id) return id;
  }

  throw new Error(`Could not find profile in ${table} for ${email}.`);
}

async function createBatch(teacherId: string) {
  const alphabet = "BCDFGHJKMNPQRSTVWXYZ23456789";
  let joinCode = "";
  for (let i = 0; i < 10; i += 1) joinCode += alphabet[Math.floor(Math.random() * alphabet.length)];
  const row = await insertFirst<{ id: string }>("batches", [
    {
      teacher_id: teacherId,
      name: `Batch ${randomUUID()}`,
      subject: "Physics",
      join_code: joinCode,
      status: "active",
    },
  ]);
  cleanup.batchIds.push(row.id);
  return row.id;
}

async function enrollStudent(batchId: string, studentId: string) {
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
  if (error) {
    throw new Error(`Could not enroll student: ${error.message}`);
  }
}

async function createAssignment(teacherId: string, _batchId: string) {
  const row = await insertFirst<{ id: string }>("assignments", [
    {
      teacher_id: teacherId,
      title: `Submission test ${randomUUID()}`,
      subject: "Physics",
      status: "ready",
      extraction_status: "confirmed",
      total_max_marks: 10,
    },
  ]);
  cleanup.assignmentIds.push(row.id);
  return row.id;
}

async function createAssignmentQuestion(assignmentId: string) {
  const row = await insertFirst<{ id: string }>("assignment_questions", [
    {
      assignment_id: assignmentId,
      question_number: "1",
      display_order: 1,
      max_marks: 10,
      question_text: "Answer the question shown.",
      rubric_notes: "Award up to ten marks for a complete answer.",
      is_selected: true,
    },
  ]);
  cleanup.questionIds.push(row.id);
  return row.id;
}

async function insertFirst<T extends { id: string }>(
  table: string,
  payloads: Array<Record<string, unknown>>,
) {
  let lastError: { message?: string } | null = null;
  for (const payload of payloads) {
    const { data, error } = await service
      .from(table)
      .insert(payload)
      .select("id")
      .single();

    if (!error && data?.id) {
      return data as T;
    }
    lastError = error;
  }

  throw new Error(`Could not insert ${table}: ${lastError?.message}`);
}

async function deliverAssignment(
  accessToken: string,
  assignmentId: string,
  batchId: string,
  deadline: string,
) {
  const authed = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_ANON_KEY!,
    {
      auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${accessToken}` } },
    },
  );
  const { data, error } = await authed.rpc("teacher_deliver_assignment", {
    p_assignment_id: assignmentId,
    p_batch_id: batchId,
    p_deadline: deadline,
  });
  if (error) {
    throw new Error(`Could not deliver assignment: ${error.message}`);
  }
  const rpcDeliveryId = firstString(data, ["delivery_id", "assignment_delivery_id", "id"]);
  const deliveryId = rpcDeliveryId ?? (await findDeliveryByAssignment(assignmentId));
  cleanup.deliveryIds.push(deliveryId);
  return deliveryId;
}

async function findDeliveryByAssignment(assignmentId: string) {
  const orderColumns = ["published_at", "created_at", "deadline", "id"];
  for (const column of orderColumns) {
    const { data, error } = await service
      .from("assignment_deliveries")
      .select("id")
      .eq("assignment_id", assignmentId)
      .order(column, { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!error && typeof data?.id === "string") {
      return data.id;
    }
  }

  throw new Error(`Could not find delivery for assignment ${assignmentId}.`);
}

async function findSubmission(deliveryId: string, studentId: string) {
  const { data, error } = await service
    .from("submissions")
    .select("id")
    .eq("assignment_delivery_id", deliveryId)
    .eq("student_id", studentId)
    .single();

  expect(error).toBeNull();
  if (!data?.id) {
    throw new Error(`Could not find submission for student ${studentId}.`);
  }
  return data.id as string;
}

async function findSubmissionAnswer(
  deliveryId: string,
  submissionId: string,
  studentId: string,
) {
  const attempts: Array<() => Promise<string | null>> = [
    async () => {
      const { data, error } = await service
        .from("submission_answers")
        .select("id")
        .eq("student_id", studentId)
        .eq("submission_id", submissionId)
        .limit(1)
        .maybeSingle();
      if (error) return null;
      return typeof data?.id === "string" ? data.id : null;
    },
    async () => {
      const { data, error } = await service
        .from("submission_answers")
        .select("id")
        .eq("student_id", studentId)
        .eq("delivery_id", deliveryId)
        .limit(1)
        .maybeSingle();
      if (error) return null;
      return typeof data?.id === "string" ? data.id : null;
    },
    async () => {
      const { data, error } = await service
        .from("submission_answers")
        .select("id")
        .eq("submission_id", submissionId)
        .limit(1)
        .maybeSingle();
      if (error) return null;
      return typeof data?.id === "string" ? data.id : null;
    },
  ];

  for (const attempt of attempts) {
    const id = await attempt();
    if (id) return id;
  }

  throw new Error(`Could not find answer slot for submission ${submissionId}.`);
}

async function initiateCurrentUpload(submission: SubmissionSeed) {
  const bytes = Buffer.from("bujhchi-submission-test-image");
  const digest = createHash("sha256").update(bytes).digest("hex");
  void digest;
  const response = await postInitiateUpload(submission.student, {
    submission_answer_id: submission.submissionAnswerId,
    page_count: 1,
  });
  const body = await expectOk(response);
  const uploadId =
    firstString(body, ["upload_id", "answer_upload_id"]) ??
    (await findLatestUploadForAnswer(submission.submissionAnswerId));
  cleanup.answerUploadIds.push(uploadId);

  const signedUrls = findSignedUploadUrls(body);
  expect(signedUrls.length).toBeGreaterThan(0);
  for (const signedUrl of signedUrls) {
    const uploadResponse = await fetch(signedUrl, {
      method: "PUT",
      headers: { "content-type": "image/jpeg" },
      body: bytes,
    });
    expect(uploadResponse.ok).toBe(true);
  }

  const imageIds = await findAnswerUploadImages(uploadId);
  cleanup.answerUploadImageIds.push(...imageIds);
  return { uploadId, imageIds } satisfies PendingUpload;
}

async function findLatestUploadForAnswer(submissionAnswerId: string) {
  const attempts: Array<() => Promise<string | null>> = [
    async () => {
      const { data, error } = await service
        .from("answer_uploads")
        .select("id")
        .eq("submission_answer_id", submissionAnswerId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) return null;
      return typeof data?.id === "string" ? data.id : null;
    },
    async () => {
      const { data, error } = await service
        .from("answer_uploads")
        .select("id")
        .eq("answer_id", submissionAnswerId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) return null;
      return typeof data?.id === "string" ? data.id : null;
    },
  ];

  for (const attempt of attempts) {
    const id = await attempt();
    if (id) return id;
  }

  throw new Error(`Could not find answer upload for ${submissionAnswerId}.`);
}

async function findAnswerUploadImages(uploadId: string) {
  const { data, error } = await service
    .from("answer_upload_images")
    .select("id")
    .eq("answer_upload_id", uploadId);

  expect(error).toBeNull();
  const ids = (data ?? [])
    .map((row) => row.id)
    .filter((id): id is string => typeof id === "string");
  expect(ids.length).toBeGreaterThan(0);
  return ids;
}

async function postSubmit(
  submissionId: string,
  actor: Actor | null,
  options: { idempotencyKey?: string | null } = {},
) {
  return callIdRoute(submitSubmission, "submit", submissionId, actor, options);
}

async function postReopen(
  submissionId: string,
  actor: Actor | null,
  options: { idempotencyKey?: string | null } = {},
) {
  return callIdRoute(reopenSubmission, "reopen", submissionId, actor, options);
}

async function postInitiateUpload(
  actor: Actor,
  body: Record<string, unknown>,
) {
  const request = jsonRequest("/api/v1/uploads/initiate", actor, body);
  return initiateUpload(request as never);
}

async function postFinalizeUpload(upload: PendingUpload, actor: Actor) {
  const request = jsonRequest(`/api/v1/uploads/${upload.uploadId}/finalize`, actor, {
    answer_upload_id: upload.uploadId,
    pages_uploaded: upload.imageIds.length,
  });
  return (finalizeUpload as IdRouteHandler)(request, {
    params: Promise.resolve({ id: upload.uploadId }),
  });
}

async function callIdRoute(
  handler: unknown,
  action: "submit" | "reopen",
  submissionId: string,
  actor: Actor | null,
  options: { idempotencyKey?: string | null },
) {
  const request = jsonRequest(
    `/api/v1/submissions/${submissionId}/${action}`,
    actor,
    {},
    options,
  );
  return (handler as IdRouteHandler)(request, {
    params: Promise.resolve({ id: submissionId }),
  });
}

function jsonRequest(
  path: string,
  actor: Actor | null,
  body: Record<string, unknown>,
  options: { idempotencyKey?: string | null } = {},
) {
  const headers = new Headers({
    "content-type": "application/json",
    "x-forwarded-for": nextForwardedFor(),
  });

  if (actor) {
    headers.set("authorization", `Bearer ${actor.accessToken}`);
  }

  const idempotencyKey =
    options.idempotencyKey === undefined
      ? newIdempotencyKey()
      : options.idempotencyKey;
  if (idempotencyKey !== null) {
    headers.set("Idempotency-Key", idempotencyKey);
  }

  return new Request(`${TEST_ORIGIN}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

function newIdempotencyKey() {
  return `submissions-test-${randomUUID()}`;
}

function nextForwardedFor() {
  ipCounter += 1;
  if (ipCounter > 250) ipCounter = 11;
  return `203.0.113.${ipCounter}`;
}

async function expectOk(response: Response) {
  expect(response.status).toBe(200);
  return responseJson(response);
}

async function expectError(
  response: Response,
  status: number,
  code: ErrorCode,
) {
  expect(response.status).toBe(status);
  const body = await responseJson(response);
  expect(errorCodeOf(body)).toBe(code);
}

async function responseJson(response: Response) {
  const text = await response.text();
  if (!text) return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { raw: text };
  }
}

function errorCodeOf(value: unknown): unknown {
  if (!value || typeof value !== "object") return undefined;
  const record = value as Record<string, unknown>;
  if (typeof record.code === "string") return record.code;
  if (record.error) return errorCodeOf(record.error);
  return undefined;
}

function firstString(value: unknown, keys: string[]): string | null {
  const queue = [value];
  const seen = new Set<unknown>();
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current || seen.has(current)) continue;
    seen.add(current);

    if (Array.isArray(current)) {
      queue.push(...current);
      continue;
    }

    if (typeof current === "object") {
      const record = current as Record<string, unknown>;
      for (const key of keys) {
        if (typeof record[key] === "string") return record[key] as string;
      }
      queue.push(...Object.values(record));
    }
  }

  return null;
}

function findSignedUploadUrls(value: unknown): string[] {
  const urls: string[] = [];
  const queue = [value];
  const seen = new Set<unknown>();
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current || seen.has(current)) continue;
    seen.add(current);

    if (typeof current === "string") {
      if (current.startsWith("http://") || current.startsWith("https://")) {
        if (current.includes("storage") || current.includes("upload")) {
          urls.push(current);
        }
      }
      continue;
    }

    if (Array.isArray(current)) {
      queue.push(...current);
      continue;
    }

    if (typeof current === "object") {
      queue.push(...Object.values(current as Record<string, unknown>));
    }
  }

  return urls;
}

function findNested(value: unknown, key: string): unknown {
  const queue = [value];
  const seen = new Set<unknown>();
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current || seen.has(current)) continue;
    seen.add(current);

    if (typeof current === "string") {
      const trimmed = current.trim();
      if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
        try {
          queue.push(JSON.parse(trimmed) as unknown);
        } catch {
          continue;
        }
      }
      continue;
    }

    if (Array.isArray(current)) {
      queue.push(...current);
      continue;
    }

    if (typeof current === "object") {
      const record = current as Record<string, unknown>;
      if (key in record) return record[key];
      queue.push(...Object.values(record));
    }
  }

  return undefined;
}

async function updateSubmission(
  submissionId: string,
  values: Record<string, unknown>,
) {
  const { error } = await service
    .from("submissions")
    .update(values)
    .eq("id", submissionId);
  expect(error).toBeNull();
}

async function updateDelivery(
  deliveryId: string,
  values: Record<string, unknown>,
) {
  const { error } = await service
    .from("assignment_deliveries")
    .update(values)
    .eq("id", deliveryId);
  expect(error).toBeNull();
}

async function makeDeliveryOverdue(deliveryId: string) {
  await updateDelivery(deliveryId, {
    status: "published",
    deadline: new Date(Date.now() - 60 * 1000).toISOString(),
    closed_at: null,
  });
}

async function closeDelivery(deliveryId: string) {
  await updateDelivery(deliveryId, {
    status: "closed",
    deadline: new Date(Date.now() - 60 * 1000).toISOString(),
    closed_at: new Date().toISOString(),
  });
}

async function getSubmission(submissionId: string) {
  const { data, error } = await service
    .from("submissions")
    .select("id,status,submitted_at,auto_submitted_at,reopen_count")
    .eq("id", submissionId)
    .single();

  expect(error).toBeNull();
  return data as {
    id: string;
    status: string;
    submitted_at: string | null;
    auto_submitted_at: string | null;
    reopen_count: number;
  };
}

async function getDelivery(deliveryId: string) {
  const { data, error } = await service
    .from("assignment_deliveries")
    .select("id,status,closed_at")
    .eq("id", deliveryId)
    .single();

  expect(error).toBeNull();
  return data as { id: string; status: string; closed_at: string | null };
}

async function getAnswerUpload(uploadId: string) {
  const { data, error } = await service
    .from("answer_uploads")
    .select("id,late_arrival")
    .eq("id", uploadId)
    .single();

  expect(error).toBeNull();
  return data as { id: string; late_arrival: boolean };
}

async function countAnswerUploadsForAnswer(submissionAnswerId: string) {
  const { count, error } = await service
    .from("answer_uploads")
    .select("id", { count: "exact", head: true })
    .eq("submission_answer_id", submissionAnswerId);

  expect(error).toBeNull();
  return count ?? 0;
}

async function popDeliveryEvent() {
  const { data, error } = await service.rpc("pop_queue_once", {
    p_queue_name: "delivery_events",
  });

  expect(error).toBeNull();
  const event = Array.isArray(data) ? data[0] : data;
  expect(event).toBeTruthy();
  return event;
}

async function cleanupRows() {
  await safeDelete("delivery_events", "delivery_id", cleanup.deliveryIds);
  await safeDelete(
    "answer_upload_images",
    "id",
    cleanup.answerUploadImageIds,
  );
  await safeDelete("answer_uploads", "id", cleanup.answerUploadIds);
  await safeDelete("submission_answers", "id", cleanup.submissionAnswerIds);
  await safeDelete("submissions", "id", cleanup.submissionIds);
  await safeDelete(
    "delivery_grading_snapshot",
    "assignment_delivery_id",
    cleanup.deliveryIds,
  );
  await safeDelete("assignment_deliveries", "id", cleanup.deliveryIds);
  await safeDelete("assignment_questions", "id", cleanup.questionIds);
  await safeDelete("assignments", "id", cleanup.assignmentIds);
  await safeDelete("batch_enrollments", "batch_id", cleanup.batchIds);
  await safeDelete("enrollments", "batch_id", cleanup.batchIds);
  await safeDelete("batches", "id", cleanup.batchIds);
  await safeDelete(
    "teacher_plan_periods",
    "id",
    cleanup.teacherPlanPeriodIds,
  );
  await safeDelete("students", "id", cleanup.studentIds);
  await safeDelete("teachers", "id", cleanup.teacherIds);

  for (const authUserId of cleanup.authUserIds) {
    await service.auth.admin.deleteUser(authUserId);
  }
}

async function safeDelete(table: string, column: string, values: string[]) {
  const uniqueValues = [...new Set(values.filter(Boolean))];
  if (uniqueValues.length === 0) return;
  await service.from(table).delete().in(column, uniqueValues);
}
