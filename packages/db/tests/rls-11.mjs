import { createHash, randomInt, randomUUID } from "node:crypto";
import process from "node:process";

import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ANON_KEY = process.env.SUPABASE_ANON_KEY;

if (!SERVICE_ROLE_KEY) {
  console.error("SUPABASE_SERVICE_ROLE_KEY is required.");
  process.exit(1);
}

if (!ANON_KEY) {
  console.error("SUPABASE_ANON_KEY is required.");
  process.exit(1);
}

const service = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const suffix = randomUUID().replace(/-/g, "").slice(0, 8).toLowerCase();
const password = "test-password-123";
const clientsByProfileId = new Map();

function hash(value) {
  return createHash("sha256").update(value).digest("hex");
}

function makeJoinCode(prefix) {
  const alphabet = "BCDFGHJKMNPQRSTVWXYZ23456789";
  let code = prefix.replace(/[^BCDFGHJKMNPQRSTVWXYZ23456789]/g, "");

  while (code.length < 10) {
    code += alphabet.charAt(randomInt(0, alphabet.length));
  }

  return code.slice(0, 10);
}

function expectData(result, label) {
  if (result.error) {
    throw new Error(`${label}: ${result.error.message} (${result.error.code ?? "no-code"})`);
  }

  if (!result.data) {
    throw new Error(`${label}: no data returned`);
  }

  return result.data;
}

function rows(result, label) {
  if (result.error) {
    throw new Error(`${label}: ${result.error.message} (${result.error.code ?? "no-code"})`);
  }

  return Array.isArray(result.data) ? result.data : result.data ? [result.data] : [];
}

async function assertStep(label, fn) {
  try {
    await fn();
    console.log(`PASS ${label}`);
  } catch (error) {
    throw new Error(`${label}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function assertAllowed(query, label, predicate = (data) => data.length > 0) {
  const result = await query;
  const data = rows(result, label);

  if (!predicate(data)) {
    throw new Error(`${label}: allowed query returned unexpected data ${JSON.stringify(data)}`);
  }

  return data;
}

async function assertBlocked(query, label) {
  const result = await query;

  if (result.error) {
    return result.error;
  }

  const data = Array.isArray(result.data) ? result.data : result.data ? [result.data] : [];

  if (data.length === 0) {
    return null;
  }

  throw new Error(`${label}: expected block, got ${JSON.stringify(data)}`);
}

function asAnonymous() {
  return createClient(SUPABASE_URL, ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function authenticatedClient(accessToken) {
  return createClient(SUPABASE_URL, ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}

function asTeacher(id) {
  return clientsByProfileId.get(id);
}

function asStudent(id) {
  return clientsByProfileId.get(id);
}

function asAdmin(id) {
  return clientsByProfileId.get(id);
}

async function createAuthUser(email) {
  const result = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  return expectData(result, `create auth user ${email}`).user.id;
}

async function signIn(email) {
  const result = await asAnonymous().auth.signInWithPassword({ email, password });
  const data = expectData(result, `sign in ${email}`);
  return authenticatedClient(data.session.access_token);
}

async function insertRole(authUserId, role) {
  const { error } = await service.from("auth_user_roles").insert({
    auth_user_id: authUserId,
    role,
  });

  if (error) {
    throw new Error(`insert ${role} role: ${error.message}`);
  }
}

async function createTeacher(kind, { status = "active", plan = "active" } = {}) {
  const email = `${kind}-${suffix}@test.local`;
  const authUserId = await createAuthUser(email);
  await insertRole(authUserId, "teacher");

  const teacher = expectData(
    await service
      .from("teachers")
      .insert({
        auth_user_id: authUserId,
        full_name: `${kind} Teacher`,
        email,
        account_status: status,
      })
      .select("id, auth_user_id")
      .single(),
    `insert teacher ${kind}`,
  );

  let planId;
  if (plan) {
    const now = Date.now();
    const startedAt =
      plan === "active"
        ? new Date(now - 24 * 60 * 60 * 1000).toISOString()
        : new Date(now - 10 * 24 * 60 * 60 * 1000).toISOString();
    const expiresAt =
      plan === "active"
        ? new Date(now + 30 * 24 * 60 * 60 * 1000).toISOString()
        : new Date(now - 24 * 60 * 60 * 1000).toISOString();

    planId = expectData(
      await service
        .from("teacher_plan_periods")
        .insert({
          teacher_id: teacher.id,
          started_at: startedAt,
          expires_at: expiresAt,
          status: plan === "active" ? "active" : "expired",
        })
        .select("id")
        .single(),
      `insert ${plan} plan ${kind}`,
    ).id;
  }

  clientsByProfileId.set(teacher.id, await signIn(email));
  return { ...teacher, authUserId, email, planId };
}

async function createStudent(kind, { status = "active" } = {}) {
  const email = `${kind}-${suffix}@test.local`;
  const authUserId = await createAuthUser(email);
  await insertRole(authUserId, "student");

  const student = expectData(
    await service
      .from("students")
      .insert({
        auth_user_id: authUserId,
        full_name: `${kind} Student`,
        email,
        account_status: status,
      })
      .select("id, auth_user_id")
      .single(),
    `insert student ${kind}`,
  );

  clientsByProfileId.set(student.id, await signIn(email));
  return { ...student, authUserId, email };
}

async function createAdmin(kind, { status = "active" } = {}) {
  const email = `${kind}-${suffix}@test.local`;
  const authUserId = await createAuthUser(email);
  await insertRole(authUserId, "admin");

  const admin = expectData(
    await service
      .from("admin_users")
      .insert({
        auth_user_id: authUserId,
        full_name: `${kind} Admin`,
        email,
        status,
        revoked_at: status === "revoked" ? new Date().toISOString() : null,
      })
      .select("id, auth_user_id")
      .single(),
    `insert admin ${kind}`,
  );

  clientsByProfileId.set(admin.id, await signIn(email));
  return { ...admin, authUserId, email };
}

async function createBatch(teacherId, label) {
  return expectData(
    await service
      .from("batches")
      .insert({
        teacher_id: teacherId,
        name: `${label} ${suffix}`,
        subject: "Physics",
        join_code: makeJoinCode(label.toUpperCase()),
        status: "active",
      })
      .select("id")
      .single(),
    `insert batch ${label}`,
  ).id;
}

async function createEnrollment(studentId, batchId, status = "active") {
  const now = new Date().toISOString();
  const row = {
    student_id: studentId,
    batch_id: batchId,
    status,
    requested_at: now,
  };

  if (status === "active") {
    row.responded_at = now;
    row.joined_at = now;
    row.last_activated_at = now;
  }

  if (status === "left") {
    row.responded_at = now;
    row.joined_at = now;
    row.last_activated_at = now;
    row.left_at = now;
  }

  return expectData(
    await service.from("enrollments").insert(row).select("id").single(),
    `insert ${status} enrollment`,
  ).id;
}

async function createAssignmentBundle(teacherId, batchId, label) {
  const basePath = `assignments/${suffix}/${label}`;
  const assignment = expectData(
    await service
      .from("assignments")
      .insert({
        teacher_id: teacherId,
        title: `${label} Assignment`,
        subject: "Physics",
        description: "Block 11 RLS fixture",
        qp_storage_path: `${basePath}/qp.pdf`,
        ms_storage_path: `${basePath}/ms.pdf`,
        qp_file_size_bytes: 1000,
        ms_file_size_bytes: 1000,
        qp_sha256: hash(`${basePath}:qp`),
        ms_sha256: hash(`${basePath}:ms`),
        extraction_status: "confirmed",
        total_max_marks: 10,
        status: "ready",
      })
      .select("id")
      .single(),
    `insert assignment ${label}`,
  );

  const question = expectData(
    await service
      .from("assignment_questions")
      .insert({
        assignment_id: assignment.id,
        question_number: "1",
        display_order: 1,
        max_marks: 10,
        topic: "Forces",
        subpart_structure: [],
        rubric_notes: "Award coherent force explanation.",
        is_selected: true,
      })
      .select("id, max_marks")
      .single(),
    `insert assignment question ${label}`,
  );

  const delivery = expectData(
    await service
      .from("assignment_deliveries")
      .insert({
        assignment_id: assignment.id,
        batch_id: batchId,
        teacher_id: teacherId,
        published_by_teacher_id: teacherId,
        deadline: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        published_at: new Date().toISOString(),
        status: "published",
        estimated_credit_usage: 1,
        questions_snapshot: [{ display_order: 1, question_number: "1", max_marks: 10 }],
      })
      .select("id")
      .single(),
    `insert assignment delivery ${label}`,
  );

  expectData(
    await service
      .from("delivery_grading_snapshot")
      .insert({
        assignment_delivery_id: delivery.id,
        schema_version: 1,
        per_question: [{ question_number: "1", mark_scheme_text: "Award up to 10 marks." }],
      })
      .select("assignment_delivery_id")
      .single(),
    `insert grading snapshot ${label}`,
  );

  return {
    assignmentId: assignment.id,
    questionId: question.id,
    deliveryId: delivery.id,
  };
}

async function createSubmissionBundle({ teacherId, batchId, studentId, deliveryId, questionId, label }) {
  const now = new Date().toISOString();
  const submission = expectData(
    await service
      .from("submissions")
      .insert({
        assignment_delivery_id: deliveryId,
        student_id: studentId,
        teacher_id: teacherId,
        batch_id: batchId,
        status: "submitted",
        submitted_at: now,
      })
      .select("id")
      .single(),
    `insert submission ${label}`,
  );

  const answer = expectData(
    await service
      .from("submission_answers")
      .insert({
        submission_id: submission.id,
        assignment_question_id: questionId,
        teacher_id: teacherId,
        batch_id: batchId,
        student_id: studentId,
        status: "uploaded",
        max_marks: 10,
      })
      .select("id")
      .single(),
    `insert submission answer ${label}`,
  );

  const upload = expectData(
    await service
      .from("answer_uploads")
      .insert({
        submission_answer_id: answer.id,
        student_id: studentId,
        teacher_id: teacherId,
        batch_id: batchId,
        is_current: true,
        uploaded_at: now,
      })
      .select("id")
      .single(),
    `insert answer upload ${label}`,
  );

  const imagePath = `students/${studentId}/deliveries/${deliveryId}/${answer.id}/1.png`;
  const image = expectData(
    await service
      .from("answer_upload_images")
      .insert({
        answer_upload_id: upload.id,
        student_id: studentId,
        teacher_id: teacherId,
        batch_id: batchId,
        storage_path: imagePath,
        mime_type: "image/png",
        file_size_bytes: 1000,
        sha256: hash(imagePath),
        width_px: 1000,
        height_px: 1400,
        page_order: 1,
      })
      .select("id, storage_path")
      .single(),
    `insert upload image ${label}`,
  );

  return {
    submissionId: submission.id,
    answerId: answer.id,
    uploadId: upload.id,
    imageId: image.id,
    imagePath: image.storage_path,
  };
}

async function createGradeResult({ uploadId, teacherId, batchId, studentId, label }) {
  return expectData(
    await service
      .from("grade_results")
      .insert({
        answer_upload_id: uploadId,
        teacher_id: teacherId,
        batch_id: batchId,
        student_id: studentId,
        awarded_marks: 7,
        max_marks: 10,
        student_feedback: `Student feedback ${label}`,
        teacher_feedback: `Teacher feedback ${label}`,
        tags: ["fake-grade"],
        subpart_breakdown: [{ label: "1", marks_awarded: 7, max_marks: 10, comment: "Good" }],
        analytics_status: "eligible",
        input_image_hashes: [hash(uploadId)],
      })
      .select("id")
      .single(),
    `insert grade result ${label}`,
  ).id;
}

async function createProcessingRows({ teacherId, batchId, deliveryId, uploadId, label }) {
  const run = expectData(
    await service
      .from("batch_processing_runs")
      .insert({
        assignment_delivery_id: deliveryId,
        teacher_id: teacherId,
        batch_id: batchId,
        status: "processing",
        pending_count: 1,
        submitted_answer_count: 1,
        required_credit_count: 1,
        initiated_by: "system",
        started_at: new Date().toISOString(),
      })
      .select("id")
      .single(),
    `insert processing run ${label}`,
  );

  const job = expectData(
    await service
      .from("worker_jobs")
      .insert({
        job_type: "grade_assignment_answer_upload",
        idempotency_key: `grade:${suffix}:${label}`,
        queue_name: "grading",
        payload: { label },
        status: "pending",
        target_table: "answer_uploads",
        target_id: uploadId,
        teacher_id: teacherId,
        batch_id: batchId,
        assignment_delivery_id: deliveryId,
        batch_processing_run_id: run.id,
        answer_upload_id: uploadId,
      })
      .select("id")
      .single(),
    `insert worker job ${label}`,
  );

  const aiCall = expectData(
    await service
      .from("ai_provider_calls")
      .insert({
        request_id: `req-${suffix}-${label}`,
        worker_job_id: job.id,
        feature: "assignment_grading",
        status: "succeeded",
        provider: "fake",
        model_id: "fake-grade-v1",
        prompt_version: "block-12",
        teacher_id: teacherId,
        batch_id: batchId,
        assignment_delivery_id: deliveryId,
        batch_processing_run_id: run.id,
        answer_upload_id: uploadId,
        image_count: 1,
      })
      .select("id")
      .single(),
    `insert ai provider call ${label}`,
  );

  return { runId: run.id, jobId: job.id, aiCallId: aiCall.id };
}

async function createBillingRows({ teacher, admin, label }) {
  const order = expectData(
    await service
      .from("purchase_orders")
      .insert({
        beneficiary_auth_user_id: teacher.authUserId,
        beneficiary_type: "teacher",
        teacher_id: teacher.id,
        payer_email: teacher.email,
        payer_name: "Block 11 Teacher",
        purchase_type: "teacher_topup",
        item_snapshot: { label },
        amount_paisa: 10000,
        currency: "BDT",
        status: "pending",
        expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      })
      .select("id")
      .single(),
    `insert purchase order ${label}`,
  );

  const attempt = expectData(
    await service
      .from("payment_attempts")
      .insert({
        purchase_order_id: order.id,
        provider: "sslcommerz",
        provider_transaction_id: `txn-${suffix}-${label}`,
        status: "succeeded",
        amount_paisa: 10000,
        provider_response: { ok: true },
        verified_at: new Date().toISOString(),
        completed_at: new Date().toISOString(),
      })
      .select("id")
      .single(),
    `insert payment attempt ${label}`,
  );

  const paidOrder = expectData(
    await service
      .from("purchase_orders")
      .update({
        status: "paid",
        paid_payment_attempt_id: attempt.id,
        paid_at: new Date().toISOString(),
      })
      .eq("id", order.id)
      .select("id")
      .single(),
    `mark purchase order paid ${label}`,
  );

  const plan = expectData(
    await service
      .from("teacher_plan_periods")
      .insert({
        teacher_id: teacher.id,
        started_at: new Date(Date.now() - 60 * 1000).toISOString(),
        expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        status: "active",
        included_credits_granted: 100,
        purchase_order_id: paidOrder.id,
      })
      .select("id")
      .single(),
    `insert paid plan ${label}`,
  );

  const creditLot = expectData(
    await service
      .from("credit_lots")
      .insert({
        teacher_id: teacher.id,
        origin: "topup",
        granted_amount: 100,
        remaining_amount: 100,
        expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        purchase_order_id: paidOrder.id,
        status: "active",
      })
      .select("id")
      .single(),
    `insert credit lot ${label}`,
  );

  const creditTransaction = expectData(
    await service
      .from("credit_transactions")
      .insert({
        teacher_id: teacher.id,
        credit_lot_id: creditLot.id,
        delta_amount: 100,
        transaction_type: "grant",
        reason: "Block 11 fixture",
      })
      .select("id")
      .single(),
    `insert credit transaction ${label}`,
  );

  const webhook = expectData(
    await service
      .from("payment_webhook_events")
      .insert({
        provider: "sslcommerz",
        provider_event_id: `evt-${suffix}-${label}`,
        provider_transaction_id: `txn-${suffix}-${label}`,
        idempotency_key: `webhook-${suffix}-${label}`,
        payment_attempt_id: attempt.id,
        payload: { ok: true },
        processing_status: "processed",
        processed_at: new Date().toISOString(),
      })
      .select("id")
      .single(),
    `insert webhook ${label}`,
  );

  const fulfillment = expectData(
    await service
      .from("fulfillments")
      .insert({
        purchase_order_id: paidOrder.id,
        source_payment_attempt_id: attempt.id,
        fulfillment_type: "credit_lot",
        credit_lot_id: creditLot.id,
        status: "fulfilled",
        fulfilled_at: new Date().toISOString(),
      })
      .select("id")
      .single(),
    `insert fulfillment ${label}`,
  );

  const refund = expectData(
    await service
      .from("payment_refunds")
      .insert({
        purchase_order_id: paidOrder.id,
        payment_attempt_id: attempt.id,
        provider: "sslcommerz",
        provider_refund_id: `refund-${suffix}-${label}`,
        amount_paisa: 1000,
        status: "requested",
        reason: "Block 11 fixture refund request",
        admin_user_id: admin.id,
      })
      .select("id")
      .single(),
    `insert refund ${label}`,
  );

  await service.from("idempotency_keys").insert({
    scope: "block-11-test",
    idempotency_key: `idem-${suffix}-${label}`,
    request_hash: hash(label),
    response_status: 200,
    response_body: { ok: true },
    resource_type: "purchase_order",
    resource_id: paidOrder.id,
    status: "succeeded",
    expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  });

  const audit = expectData(
    await service
      .from("admin_audit_logs")
      .insert({
        admin_user_id: admin.id,
        action_type: "block_11_fixture",
        target_entity_type: "purchase_order",
        target_entity_id: paidOrder.id,
        notes: "Block 11 RLS fixture",
      })
      .select("id")
      .single(),
    `insert audit log ${label}`,
  );

  return {
    orderId: paidOrder.id,
    attemptId: attempt.id,
    planId: plan.id,
    creditLotId: creditLot.id,
    creditTransactionId: creditTransaction.id,
    webhookId: webhook.id,
    fulfillmentId: fulfillment.id,
    refundId: refund.id,
    auditId: audit.id,
    idempotencyKey: `idem-${suffix}-${label}`,
  };
}

async function createNotification(user, userType, label) {
  return expectData(
    await service
      .from("notifications")
      .insert({
        user_id: user.authUserId,
        user_type: userType,
        type: "block_11_fixture",
        title: `Block 11 ${label}`,
        body: "Fixture notification",
        entity_type: "test",
        entity_id: randomUUID(),
        metadata: { type: "block_11_fixture" },
      })
      .select("id")
      .single(),
    `insert notification ${label}`,
  ).id;
}

async function createFixture() {
  const teacherA = await createTeacher("teacher-a");
  const teacherB = await createTeacher("teacher-b");
  const expiredTeacher = await createTeacher("expired-teacher", { plan: "expired" });
  const studentA = await createStudent("student-a");
  const studentB = await createStudent("student-b");
  const suspendedStudent = await createStudent("suspended-student", { status: "suspended" });
  const admin = await createAdmin("admin");
  const revokedAdmin = await createAdmin("revoked-admin", { status: "revoked" });

  const batchA = await createBatch(teacherA.id, "TA");
  const batchB = await createBatch(teacherB.id, "TB");
  const expiredBatch = await createBatch(expiredTeacher.id, "EX");
  await createEnrollment(studentA.id, batchA, "active");
  await createEnrollment(studentB.id, batchA, "left");
  await createEnrollment(studentB.id, batchB, "active");
  await createEnrollment(studentA.id, expiredBatch, "active");

  const assignmentA = await createAssignmentBundle(teacherA.id, batchA, "a");
  const assignmentB = await createAssignmentBundle(teacherB.id, batchB, "b");
  const expiredAssignment = await createAssignmentBundle(expiredTeacher.id, expiredBatch, "expired");

  const submissionA = await createSubmissionBundle({
    teacherId: teacherA.id,
    batchId: batchA,
    studentId: studentA.id,
    deliveryId: assignmentA.deliveryId,
    questionId: assignmentA.questionId,
    label: "a-student-a",
  });
  const submissionAOtherStudent = await createSubmissionBundle({
    teacherId: teacherA.id,
    batchId: batchA,
    studentId: studentB.id,
    deliveryId: assignmentA.deliveryId,
    questionId: assignmentA.questionId,
    label: "a-student-b",
  });
  const submissionB = await createSubmissionBundle({
    teacherId: teacherB.id,
    batchId: batchB,
    studentId: studentB.id,
    deliveryId: assignmentB.deliveryId,
    questionId: assignmentB.questionId,
    label: "b-student-b",
  });
  const expiredSubmission = await createSubmissionBundle({
    teacherId: expiredTeacher.id,
    batchId: expiredBatch,
    studentId: studentA.id,
    deliveryId: expiredAssignment.deliveryId,
    questionId: expiredAssignment.questionId,
    label: "expired",
  });

  const gradeA = await createGradeResult({
    uploadId: submissionA.uploadId,
    teacherId: teacherA.id,
    batchId: batchA,
    studentId: studentA.id,
    label: "a",
  });
  const gradeOtherStudent = await createGradeResult({
    uploadId: submissionAOtherStudent.uploadId,
    teacherId: teacherA.id,
    batchId: batchA,
    studentId: studentB.id,
    label: "a-other-student",
  });
  const gradeExpired = await createGradeResult({
    uploadId: expiredSubmission.uploadId,
    teacherId: expiredTeacher.id,
    batchId: expiredBatch,
    studentId: studentA.id,
    label: "expired",
  });

  const internalRows = await service.from("grade_results_internal").insert([
    {
      grade_result_id: gradeA,
      raw_model_output: { fake: true },
      confidence_score: 0.8,
      prompt_version: "block-12",
      model_id: "fake-grade-v1",
    },
    {
      grade_result_id: gradeOtherStudent,
      raw_model_output: { fake: true },
      confidence_score: 0.8,
      prompt_version: "block-12",
      model_id: "fake-grade-v1",
    },
  ]);

  if (internalRows.error) {
    throw new Error(`insert grade_results_internal: ${internalRows.error.message}`);
  }

  const processingA = await createProcessingRows({
    teacherId: teacherA.id,
    batchId: batchA,
    deliveryId: assignmentA.deliveryId,
    uploadId: submissionA.uploadId,
    label: "a",
  });
  const processingB = await createProcessingRows({
    teacherId: teacherB.id,
    batchId: batchB,
    deliveryId: assignmentB.deliveryId,
    uploadId: submissionB.uploadId,
    label: "b",
  });
  const processingExpired = await createProcessingRows({
    teacherId: expiredTeacher.id,
    batchId: expiredBatch,
    deliveryId: expiredAssignment.deliveryId,
    uploadId: expiredSubmission.uploadId,
    label: "expired",
  });

  const billingA = await createBillingRows({ teacher: teacherA, admin, label: "a" });
  const billingB = await createBillingRows({ teacher: teacherB, admin, label: "b" });

  const teacherNotificationId = await createNotification(teacherA, "teacher", "teacher");
  const studentNotificationId = await createNotification(studentA, "student", "student");
  const suspendedNotificationId = await createNotification(
    suspendedStudent,
    "student",
    "suspended-student",
  );

  return {
    teacherA,
    teacherB,
    expiredTeacher,
    studentA,
    studentB,
    suspendedStudent,
    admin,
    revokedAdmin,
    batchA,
    batchB,
    expiredBatch,
    assignmentA,
    assignmentB,
    expiredAssignment,
    submissionA,
    submissionAOtherStudent,
    submissionB,
    expiredSubmission,
    gradeA,
    gradeOtherStudent,
    gradeExpired,
    processingA,
    processingB,
    processingExpired,
    billingA,
    billingB,
    teacherNotificationId,
    studentNotificationId,
    suspendedNotificationId,
  };
}

async function main() {
  console.log("Block 11 RLS test");

  const fixture = await createFixture();

  await assertStep("admin reads support rows but not service-only internals", async () => {
    const adminClient = asAdmin(fixture.admin.id);
    for (const [table, id] of [
      ["assignments", fixture.assignmentA.assignmentId],
      ["assignment_questions", fixture.assignmentA.questionId],
      ["assignment_deliveries", fixture.assignmentA.deliveryId],
      ["submissions", fixture.submissionA.submissionId],
      ["submission_answers", fixture.submissionA.answerId],
      ["answer_uploads", fixture.submissionA.uploadId],
      ["answer_upload_images", fixture.submissionA.imageId],
      ["grade_results", fixture.gradeA],
      ["batch_processing_runs", fixture.processingA.runId],
      ["worker_jobs", fixture.processingA.jobId],
      ["ai_provider_calls", fixture.processingA.aiCallId],
      ["teacher_plan_periods", fixture.billingA.planId],
      ["credit_lots", fixture.billingA.creditLotId],
      ["credit_transactions", fixture.billingA.creditTransactionId],
      ["purchase_orders", fixture.billingA.orderId],
      ["payment_attempts", fixture.billingA.attemptId],
      ["fulfillments", fixture.billingA.fulfillmentId],
      ["payment_refunds", fixture.billingA.refundId],
      ["notifications", fixture.teacherNotificationId],
      ["admin_audit_logs", fixture.billingA.auditId],
    ]) {
      await assertAllowed(adminClient.from(table).select("id").eq("id", id), `admin select ${table}`);
    }

    await assertBlocked(
      adminClient.from("delivery_grading_snapshot").select("assignment_delivery_id"),
      "admin select delivery_grading_snapshot",
    );
    await assertBlocked(
      adminClient.from("grade_results_internal").select("grade_result_id"),
      "admin select grade_results_internal",
    );
    await assertBlocked(
      adminClient.from("payment_webhook_events").select("id"),
      "admin select payment_webhook_events",
    );
    await assertBlocked(
      adminClient.from("idempotency_keys").select("scope"),
      "admin select idempotency_keys",
    );
    await assertBlocked(
      adminClient.from("platform_settings").select("id"),
      "admin select platform_settings",
    );
  });

  await assertStep("revoked admin gets no Block 11 support rows", async () => {
    const revoked = asAdmin(fixture.revokedAdmin.id);
    for (const table of [
      "assignments",
      "assignment_questions",
      "assignment_deliveries",
      "submissions",
      "answer_uploads",
      "grade_results",
      "batch_processing_runs",
      "worker_jobs",
      "ai_provider_calls",
      "teacher_plan_periods",
      "credit_lots",
      "credit_transactions",
      "purchase_orders",
      "payment_attempts",
      "fulfillments",
      "payment_refunds",
      "notifications",
      "push_tokens",
      "admin_audit_logs",
      "platform_settings",
    ]) {
      await assertBlocked(revoked.from(table).select("*"), `revoked admin select ${table}`);
    }
  });

  await assertStep("teachers and students are denied raw assignment and grading-internal tables", async () => {
    for (const client of [asTeacher(fixture.teacherA.id), asStudent(fixture.studentA.id)]) {
      for (const table of [
        "assignments",
        "assignment_questions",
        "assignment_deliveries",
        "delivery_grading_snapshot",
        "submission_answers",
        "answer_upload_images",
        "grade_results",
        "grade_results_internal",
        "worker_jobs",
        "ai_provider_calls",
        "purchase_orders",
        "payment_attempts",
        "payment_webhook_events",
        "fulfillments",
        "payment_refunds",
        "admin_audit_logs",
        "idempotency_keys",
      ]) {
        await assertBlocked(client.from(table).select("*"), `normal user select ${table}`);
      }
    }
  });

  await assertStep("student sees own submission and upload, not another student's rows", async () => {
    const student = asStudent(fixture.studentA.id);
    await assertAllowed(
      student.from("submissions").select("id").eq("id", fixture.submissionA.submissionId),
      "student select own submission",
    );
    await assertAllowed(
      student.from("answer_uploads").select("id").eq("id", fixture.submissionA.uploadId),
      "student select own answer upload",
    );
    await assertBlocked(
      student.from("answer_uploads").select("grading_error").eq("id", fixture.submissionA.uploadId),
      "student select own answer upload diagnostic column",
    );
    await assertBlocked(
      student.from("submissions").select("id").eq("id", fixture.submissionAOtherStudent.submissionId),
      "student select other student submission",
    );
    await assertBlocked(
      student.from("answer_uploads").select("id").eq("id", fixture.submissionAOtherStudent.uploadId),
      "student select other student answer upload",
    );
    await assertBlocked(
      student.from("grade_results").select("id").eq("id", fixture.gradeA),
      "student select own unreleased raw grade result",
    );
  });

  await assertStep("raw grade_results stays denied after backend release", async () => {
    const now = new Date().toISOString();
    expectData(
      await service
        .from("submissions")
        .update({ status: "results_ready", results_ready_at: now })
        .eq("id", fixture.submissionA.submissionId)
        .select("id")
        .single(),
      "mark submission results_ready",
    );
    expectData(
      await service
        .from("grade_results")
        .update({ results_released_at: now })
        .eq("id", fixture.gradeA)
        .select("id")
        .single(),
      "release grade result",
    );
    await assertBlocked(
      asStudent(fixture.studentA.id).from("grade_results").select("id").eq("id", fixture.gradeA),
      "student select own released raw grade result",
    );
  });

  await assertStep("teacher sees own submission/upload/run, not another teacher's submission", async () => {
    const teacherA = asTeacher(fixture.teacherA.id);
    await assertAllowed(
      teacherA.from("submissions").select("id").eq("id", fixture.submissionA.submissionId),
      "teacher A select own submission",
    );
    await assertAllowed(
      teacherA.from("answer_uploads").select("id").eq("id", fixture.submissionA.uploadId),
      "teacher A select own answer upload",
    );
    await assertBlocked(
      teacherA.from("answer_uploads").select("grading_error").eq("id", fixture.submissionA.uploadId),
      "teacher A select own answer upload diagnostic column",
    );
    await assertAllowed(
      teacherA.from("batch_processing_runs").select("id").eq("id", fixture.processingA.runId),
      "teacher A select own processing run",
    );
    await assertBlocked(
      teacherA.from("submissions").select("id").eq("id", fixture.submissionB.submissionId),
      "teacher A select teacher B submission",
    );
    await assertBlocked(
      teacherA.from("batch_processing_runs").select("id").eq("id", fixture.processingB.runId),
      "teacher A select teacher B processing run",
    );
  });

  await assertStep("expired teacher can see own processing run and billing but not submissions or raw results", async () => {
    const expired = asTeacher(fixture.expiredTeacher.id);
    await assertAllowed(
      expired.from("batch_processing_runs").select("id").eq("id", fixture.processingExpired.runId),
      "expired teacher select own processing run",
    );
    await assertAllowed(
      expired.from("teacher_plan_periods").select("id").eq("teacher_id", fixture.expiredTeacher.id),
      "expired teacher select own plan periods",
    );
    await assertBlocked(
      expired.from("submissions").select("id").eq("id", fixture.expiredSubmission.submissionId),
      "expired teacher select own submission",
    );
    await assertBlocked(
      expired.from("answer_upload_images").select("id").eq("id", fixture.expiredSubmission.imageId),
      "expired teacher select own raw answer image",
    );
    await assertBlocked(
      expired.from("assignment_deliveries").select("class_diagnosis_snapshot").eq("id", fixture.expiredAssignment.deliveryId),
      "expired teacher select class diagnosis snapshot",
    );
    await assertBlocked(
      expired.from("grade_results").select("id").eq("id", fixture.gradeExpired),
      "expired teacher select own raw grade result",
    );
  });

  await assertStep("billing ledgers are teacher/admin scoped and hidden from students", async () => {
    const teacherA = asTeacher(fixture.teacherA.id);
    const studentA = asStudent(fixture.studentA.id);
    await assertAllowed(
      teacherA.from("teacher_plan_periods").select("id").eq("id", fixture.billingA.planId),
      "teacher select own plan",
    );
    await assertAllowed(
      teacherA.from("credit_lots").select("id").eq("id", fixture.billingA.creditLotId),
      "teacher select own credit lot",
    );
    await assertAllowed(
      teacherA.from("credit_transactions").select("id").eq("id", fixture.billingA.creditTransactionId),
      "teacher select own credit transaction",
    );
    await assertBlocked(
      teacherA.from("credit_lots").select("id").eq("id", fixture.billingB.creditLotId),
      "teacher select other teacher credit lot",
    );

    for (const table of [
      "teacher_plan_periods",
      "credit_lots",
      "credit_transactions",
      "purchase_orders",
      "payment_attempts",
      "payment_webhook_events",
      "fulfillments",
      "payment_refunds",
      "idempotency_keys",
    ]) {
      await assertBlocked(studentA.from(table).select("*"), `student select ${table}`);
    }
  });

  await assertStep("authenticated clients cannot write service-owned billing and processing tables", async () => {
    const teacherA = asTeacher(fixture.teacherA.id);
    const paidOrderPayload = {
      beneficiary_auth_user_id: fixture.teacherA.authUserId,
      beneficiary_type: "teacher",
      teacher_id: fixture.teacherA.id,
      purchase_type: "teacher_topup",
      item_snapshot: { blocked: true },
      amount_paisa: 100,
      status: "paid",
      paid_payment_attempt_id: randomUUID(),
      paid_at: new Date().toISOString(),
    };

    for (const client of [
      teacherA,
      asStudent(fixture.studentA.id),
      asAdmin(fixture.admin.id),
    ]) {
      await assertBlocked(
        client.from("purchase_orders").insert(paidOrderPayload).select("id"),
        "client insert paid purchase_order",
      );
    }

    await assertBlocked(
      teacherA
        .from("credit_transactions")
        .update({ reason: "tampered" })
        .eq("id", fixture.billingA.creditTransactionId)
        .select("id"),
      "teacher update credit transaction",
    );
    await assertBlocked(
      teacherA
        .from("credit_transactions")
        .delete()
        .eq("id", fixture.billingA.creditTransactionId)
        .select("id"),
      "teacher delete credit transaction",
    );

    for (const [table, id] of [
      ["grade_results", fixture.gradeA],
      ["batch_processing_runs", fixture.processingA.runId],
      ["worker_jobs", fixture.processingA.jobId],
      ["ai_provider_calls", fixture.processingA.aiCallId],
      ["credit_lots", fixture.billingA.creditLotId],
      ["payment_attempts", fixture.billingA.attemptId],
      ["fulfillments", fixture.billingA.fulfillmentId],
      ["payment_refunds", fixture.billingA.refundId],
    ]) {
      await assertBlocked(
        teacherA.from(table).update({ id }).eq("id", id).select("id"),
        `teacher update ${table}`,
      );
    }
  });

  await assertStep("notifications are owner-scoped and read_at-only for clients", async () => {
    const teacherA = asTeacher(fixture.teacherA.id);
    await assertAllowed(
      teacherA.from("notifications").select("id").eq("id", fixture.teacherNotificationId),
      "teacher select own notification",
    );
    await assertBlocked(
      teacherA.from("notifications").select("id").eq("id", fixture.studentNotificationId),
      "teacher select student notification",
    );
    await assertAllowed(
      teacherA
        .from("notifications")
        .update({ read_at: new Date().toISOString() })
        .eq("id", fixture.teacherNotificationId)
        .select("id, read_at"),
      "teacher update notification read_at",
    );
    await assertBlocked(
      teacherA
        .from("notifications")
        .update({ metadata: { type: "tamper" } })
        .eq("id", fixture.teacherNotificationId)
        .select("id"),
      "teacher update notification metadata",
    );
    await assertBlocked(
      asStudent(fixture.suspendedStudent.id).from("notifications").select("id").eq("id", fixture.suspendedNotificationId),
      "suspended student select own notification",
    );
  });

  await assertStep("push tokens are owner-scoped with spoofing blocked", async () => {
    const teacherA = asTeacher(fixture.teacherA.id);
    const inserted = await assertAllowed(
      teacherA
        .from("push_tokens")
        .insert({
          user_id: fixture.teacherA.authUserId,
          expo_push_token: `ExponentPushToken[${suffix}]`,
          platform: "ios",
          app_version: "1.0.0",
          last_seen_at: new Date().toISOString(),
        })
        .select("id, user_id, app_version"),
      "teacher insert own push token",
      (data) => data.length === 1 && data[0].user_id === fixture.teacherA.authUserId,
    );
    const pushTokenId = inserted[0].id;

    await assertAllowed(
      teacherA.from("push_tokens").select("id").eq("id", pushTokenId),
      "teacher select own push token",
    );
    await assertAllowed(
      teacherA
        .from("push_tokens")
        .update({ app_version: "1.0.1", last_seen_at: new Date().toISOString() })
        .eq("id", pushTokenId)
        .select("id, app_version"),
      "teacher update own push token",
      (data) => data.length === 1 && data[0].app_version === "1.0.1",
    );
    await assertBlocked(
      teacherA
        .from("push_tokens")
        .insert({
          user_id: fixture.studentA.authUserId,
          expo_push_token: `ExponentPushToken[spoof-${suffix}]`,
          platform: "android",
          app_version: "1.0.0",
        })
        .select("id"),
      "teacher insert spoofed push token",
    );
    await assertBlocked(
      asStudent(fixture.studentA.id).from("push_tokens").select("id").eq("id", pushTokenId),
      "student select teacher push token",
    );
    await assertBlocked(
      teacherA
        .from("push_tokens")
        .update({ user_id: fixture.studentA.authUserId })
        .eq("id", pushTokenId)
        .select("id"),
      "teacher update push token user_id",
    );
    await assertAllowed(
      teacherA.from("push_tokens").delete().eq("id", pushTokenId).select("id"),
      "teacher delete own push token",
    );
  });

  await assertStep("service-side invariants block owner drift and unsafe release changes", async () => {
    await assertBlocked(
      service
        .from("assignments")
        .update({ title: `Tampered ${suffix}` })
        .eq("id", fixture.assignmentA.assignmentId)
        .select("id"),
      "service mutate delivered assignment content",
    );

    await assertBlocked(
      service
        .from("assignment_questions")
        .update({ max_marks: 9 })
        .eq("id", fixture.assignmentA.questionId)
        .select("id"),
      "service mutate delivered assignment question",
    );

    await assertBlocked(
      service
        .from("assignment_deliveries")
        .update({
          questions_snapshot: [
            { display_order: 1, question_number: "1", max_marks: 9 },
          ],
        })
        .eq("id", fixture.assignmentA.deliveryId)
        .select("id"),
      "service mutate published delivery question snapshot",
    );

    await assertBlocked(
      service
        .from("assignment_deliveries")
        .insert({
          assignment_id: fixture.assignmentA.assignmentId,
          batch_id: fixture.batchB,
          teacher_id: fixture.teacherA.id,
          deadline: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          status: "draft",
          questions_snapshot: [],
        })
        .select("id"),
      "service insert cross-teacher assignment delivery",
    );

    await assertBlocked(
      service
        .from("submissions")
        .insert({
          assignment_delivery_id: fixture.assignmentA.deliveryId,
          student_id: fixture.suspendedStudent.id,
          teacher_id: fixture.teacherB.id,
          batch_id: fixture.batchB,
          status: "submitted",
          submitted_at: new Date().toISOString(),
        })
        .select("id"),
      "service insert submission owner drift",
    );

    await assertBlocked(
      service
        .from("answer_uploads")
        .insert({
          submission_answer_id: fixture.submissionA.answerId,
          student_id: fixture.studentB.id,
          teacher_id: fixture.teacherA.id,
          batch_id: fixture.batchA,
          is_current: false,
          uploaded_at: new Date().toISOString(),
        })
        .select("id"),
      "service insert answer upload owner drift",
    );

    await assertBlocked(
      service
        .from("submission_answers")
        .insert({
          submission_id: fixture.submissionA.submissionId,
          assignment_question_id: fixture.assignmentB.questionId,
          teacher_id: fixture.teacherA.id,
          batch_id: fixture.batchA,
          student_id: fixture.studentA.id,
          status: "uploaded",
          max_marks: 10,
        })
        .select("id"),
      "service insert submission answer with wrong assignment question",
    );

    await assertBlocked(
      service
        .from("answer_upload_images")
        .update({ storage_path: `tampered/${suffix}.png` })
        .eq("id", fixture.submissionA.imageId)
        .select("id"),
      "service update image storage path",
    );

    await assertBlocked(
      service
        .from("answer_upload_images")
        .update({ sha256: hash(`tampered:${suffix}`) })
        .eq("id", fixture.submissionA.imageId)
        .select("id"),
      "service update image sha256",
    );

    const extraUpload = expectData(
      await service
        .from("answer_uploads")
        .insert({
          submission_answer_id: fixture.submissionAOtherStudent.answerId,
          student_id: fixture.studentB.id,
          teacher_id: fixture.teacherA.id,
          batch_id: fixture.batchA,
          is_current: false,
          uploaded_at: new Date().toISOString(),
        })
        .select("id")
        .single(),
      "insert extra upload for pre-release check",
    );

    const ownerDriftUpload = expectData(
      await service
        .from("answer_uploads")
        .insert({
          submission_answer_id: fixture.submissionA.answerId,
          student_id: fixture.studentA.id,
          teacher_id: fixture.teacherA.id,
          batch_id: fixture.batchA,
          is_current: false,
          uploaded_at: new Date().toISOString(),
        })
        .select("id")
        .single(),
      "insert extra upload for grade owner drift check",
    );

    await assertBlocked(
      service
        .from("grade_results")
        .insert({
          answer_upload_id: ownerDriftUpload.id,
          teacher_id: fixture.teacherA.id,
          batch_id: fixture.batchA,
          student_id: fixture.studentA.id,
          awarded_marks: 0,
          max_marks: 9,
          student_feedback: "Owner drift",
          teacher_feedback: "Owner drift",
          tags: [],
          subpart_breakdown: [
            { label: "1", marks_awarded: 0, max_marks: 9, comment: "Owner drift" },
          ],
          input_image_hashes: [],
        })
        .select("id"),
      "service insert grade result with wrong max marks",
    );

    await assertBlocked(
      service
        .from("grade_results")
        .insert({
          answer_upload_id: extraUpload.id,
          teacher_id: fixture.teacherA.id,
          batch_id: fixture.batchA,
          student_id: fixture.studentB.id,
          awarded_marks: 0,
          max_marks: 10,
          student_feedback: "Premature",
          teacher_feedback: "Premature",
          tags: [],
          subpart_breakdown: [{ label: "1", marks_awarded: 0, max_marks: 10, comment: "Premature" }],
          input_image_hashes: [],
          results_released_at: new Date().toISOString(),
        })
        .select("id"),
      "service insert pre-release grade result",
    );

    await assertBlocked(
      service
        .from("fulfillments")
        .update({ source_payment_attempt_id: fixture.billingB.attemptId })
        .eq("id", fixture.billingA.fulfillmentId)
        .select("id"),
      "service update fulfillment to mismatched paid attempt",
    );
  });

  await assertStep(
    "direct RPC confirm is refused on a needs_review draft without acknowledgement",
    async () => {
      const guardTeacher = await createTeacher("mismatch-guard-teacher");

      const draftExtraction = {
        questions: [
          {
            question_number: "1",
            context_document: null,
            context_page_numbers: [],
            context_regions: [],
          },
        ],
        match_assessment: {
          status: "needs_review",
          reason: "Mark scheme appears to be for a different paper.",
        },
      };

      const assignmentId = expectData(
        await service
          .from("assignments")
          .insert({
            teacher_id: guardTeacher.id,
            title: "Mismatch Guard Assignment",
            subject: "Physics",
            description: "Block 11 paper-mismatch guard fixture",
            qp_storage_path: `assignments/${suffix}/guard/qp.pdf`,
            ms_storage_path: `assignments/${suffix}/guard/ms.pdf`,
            qp_file_size_bytes: 1000,
            ms_file_size_bytes: 1000,
            qp_sha256: hash(`${suffix}:guard:qp`),
            ms_sha256: hash(`${suffix}:guard:ms`),
            extraction_status: "extracted",
            draft_extraction: draftExtraction,
            status: "draft",
          })
          .select("id")
          .single(),
        "insert needs_review assignment",
      ).id;

      const questions = [
        {
          question_number: "1",
          question_text: "Explain why the block accelerates.",
          max_marks: 10,
          mark_scheme_text: "Award up to 10 marks for a coherent force explanation.",
          is_selected: true,
        },
      ];

      // 1) Direct RPC without acknowledgement is rejected; draft stays unlocked.
      const rejected = await asTeacher(guardTeacher.id).rpc("teacher_confirm_assignment_questions", {
        p_assignment_id: assignmentId,
        p_questions: questions,
      });
      if (!rejected.error) {
        throw new Error(
          `expected needs_review confirm to be rejected, got ${JSON.stringify(rejected.data)}`,
        );
      }
      if (!/paper mismatch not acknowledged/i.test(rejected.error.message)) {
        throw new Error(`unexpected rejection message: ${rejected.error.message}`);
      }

      const afterReject = expectData(
        await service
          .from("assignments")
          .select("extraction_status, status")
          .eq("id", assignmentId)
          .single(),
        "read assignment after rejected confirm",
      );
      if (afterReject.extraction_status !== "extracted" || afterReject.status !== "draft") {
        throw new Error(
          `draft should remain unlocked after rejection, got ${JSON.stringify(afterReject)}`,
        );
      }

      // 2) Explicit acknowledgement lets the same teacher lock the draft.
      const accepted = await asTeacher(guardTeacher.id).rpc("teacher_confirm_assignment_questions", {
        p_assignment_id: assignmentId,
        p_questions: questions,
        p_acknowledge_paper_mismatch: true,
      });
      if (accepted.error) {
        throw new Error(`acknowledged confirm should succeed: ${accepted.error.message}`);
      }
      const confirmedRow = Array.isArray(accepted.data) ? accepted.data[0] : accepted.data;
      if (
        !confirmedRow ||
        confirmedRow.status !== "ready" ||
        confirmedRow.extraction_status !== "confirmed"
      ) {
        throw new Error(
          `unexpected acknowledged confirm result: ${JSON.stringify(accepted.data)}`,
        );
      }
    },
  );

  await assertStep("anonymous users cannot read Block 11 tables", async () => {
    const anon = asAnonymous();
    for (const table of [
      "assignments",
      "assignment_questions",
      "assignment_deliveries",
      "submissions",
      "submission_answers",
      "answer_uploads",
      "answer_upload_images",
      "grade_results",
      "grade_results_internal",
      "batch_processing_runs",
      "worker_jobs",
      "ai_provider_calls",
      "teacher_plan_periods",
      "credit_lots",
      "credit_transactions",
      "purchase_orders",
      "payment_attempts",
      "payment_webhook_events",
      "fulfillments",
      "payment_refunds",
      "notifications",
      "push_tokens",
      "idempotency_keys",
      "admin_audit_logs",
    ]) {
      await assertBlocked(anon.from(table).select("*"), `anonymous select ${table}`);
    }
  });

  await assertStep("queue RPCs are service-only and bank aggregates require auth", async () => {
    const anon = asAnonymous();
    const student = asStudent(fixture.studentA.id);
    const teacher = asTeacher(fixture.teacherA.id);
    const queueCalls = [
      ["read_queue_once", { p_queue_name: "grading_jobs", p_vt: 1 }],
      ["pop_queue_once", { p_queue_name: "grading_jobs" }],
      ["delete_queue_message", { p_queue_name: "enrollment_events", p_msg_id: -1 }],
      ["backfill_enrollment_submissions", { p_enrollment_id: randomUUID() }],
      [
        "enqueue_grading_job",
        {
          p_idempotency_key: `rls-probe-${suffix}`,
          p_queue_name: "grading_jobs",
          p_job_type: "grade_answer",
          p_payload: {},
          p_teacher_id: fixture.teacherA.id,
          p_student_id: fixture.studentA.id,
          p_batch_id: fixture.batchA,
          p_assignment_delivery_id: fixture.assignmentA.deliveryId,
          p_batch_processing_run_id: fixture.processingA.runId,
          p_answer_upload_id: fixture.submissionA.uploadId,
          p_credit_lot_id: fixture.billingA.creditLotId,
        },
      ],
    ];

    for (const [fn, args] of queueCalls) {
      for (const [role, client] of [["anon", anon], ["student", student]]) {
        const result = await client.rpc(fn, args);
        if (result.error?.code !== "42501") {
          throw new Error(`${role} ${fn}: expected 42501, got ${result.error?.code ?? "allowed"}`);
        }
      }
    }

    const workerDelete = await service.rpc("delete_queue_message", {
      p_queue_name: "enrollment_events",
      p_msg_id: -1,
    });
    if (workerDelete.error) {
      throw new Error(`service delete_queue_message: ${workerDelete.error.message}`);
    }

    const workerBackfill = await service.rpc("backfill_enrollment_submissions", {
      p_enrollment_id: randomUUID(),
    });
    if (workerBackfill.error || workerBackfill.data?.[0]?.outcome !== "noop_not_active") {
      throw new Error(
        `service backfill_enrollment_submissions: ${workerBackfill.error?.message ?? "unexpected result"}`,
      );
    }

    for (const fn of ["question_bank_subjects", "question_bank_topics_with_counts"]) {
      const args = fn === "question_bank_topics_with_counts"
        ? { p_board: "Edexcel", p_subject: "Physics" }
        : undefined;
      const anonymous = await anon.rpc(fn, args);
      if (anonymous.error?.code !== "42501") {
        throw new Error(`anon ${fn}: expected 42501, got ${anonymous.error?.code ?? "allowed"}`);
      }
      const authenticated = await student.rpc(fn, args);
      if (authenticated.error) {
        throw new Error(`student ${fn}: ${authenticated.error.message}`);
      }
    }

    for (const client of [anon, student, teacher]) {
      const browse = await client.rpc("question_bank_browse", {
        p_teacher_id: randomUUID(),
        p_topic_id: randomUUID(),
      });
      if (browse.error?.code !== "42501") {
        throw new Error(`client question_bank_browse: expected 42501, got ${browse.error?.code ?? "allowed"}`);
      }
    }
    const serviceBrowse = await service.rpc("question_bank_browse", {
      p_teacher_id: randomUUID(),
      p_topic_id: randomUUID(),
    });
    if (serviceBrowse.error) {
      throw new Error(`service question_bank_browse: ${serviceBrowse.error.message}`);
    }
  });

  console.log("Block 11 RLS test passed.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
