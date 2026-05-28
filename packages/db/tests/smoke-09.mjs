import { randomInt, randomUUID } from "node:crypto";
import process from "node:process";

import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SERVICE_ROLE_KEY) {
  console.error("SUPABASE_SERVICE_ROLE_KEY is required.");
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const suffix = randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
const created = {
  authUsers: [],
  authRoles: [],
  teachers: [],
  students: [],
  admins: [],
  batches: [],
  enrollments: [],
  assignments: [],
  questions: [],
  deliveries: [],
  submissions: [],
  submissionAnswers: [],
  answerUploads: [],
  answerUploadImages: [],
  gradeResults: [],
  batchProcessingRuns: [],
  workerJobs: [],
  aiProviderCalls: [],
  gradingSnapshots: [],
  purchaseOrders: [],
  paymentAttempts: [],
  webhookIds: [],
  planPeriods: [],
  creditLots: [],
  fulfillmentIds: [],
  paymentRefundIds: [],
  notificationIds: [],
  adminAuditIds: [],
  pushTokenIds: [],
  idempotencyKeys: [],
};

async function assertStep(label, fn) {
  try {
    await fn();
    console.log(`PASS ${label}`);
  } catch (error) {
    throw new Error(`${label}: ${error instanceof Error ? error.message : String(error)}`);
  }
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

function makeJoinCode(prefix) {
  const alphabet = "BCDFGHJKMNPQRSTVWXYZ23456789";
  let code = prefix.replace(/[^BCDFGHJKMNPQRSTVWXYZ23456789]/g, "");

  while (code.length < 10) {
    code += alphabet[randomInt(0, alphabet.length)];
  }

  return code.slice(0, 10);
}

// Cleanup is best-effort. Several Block 09 tables are now append-only
// (admin_audit_logs, credit_transactions, payment_refunds) and their FK
// dependents cannot be removed by the service role inside a normal session.
// The validation flow always runs `supabase db reset` before this smoke test,
// which is the real cleanup. Per-run teardown only suppresses noise; it is not
// load-bearing.
async function deleteRows(table, column, values) {
  if (!values.length) {
    return;
  }

  const { error } = await supabase.from(table).delete().in(column, values);

  if (error) {
    console.warn(`cleanup: ${table} delete skipped: ${error.message}`);
  }
}

async function deleteIdempotencyKeys(entries) {
  for (const entry of entries) {
    const { error } = await supabase
      .from("idempotency_keys")
      .delete()
      .eq("scope", entry.scope)
      .eq("idempotency_key", entry.idempotency_key);

    if (error) {
      console.warn(`cleanup: idempotency_keys delete skipped: ${error.message}`);
    }
  }
}

async function deleteAuthUsers(userIds) {
  for (const userId of userIds) {
    const { error } = await supabase.auth.admin.deleteUser(userId);

    if (error) {
      console.warn(`cleanup: auth user ${userId} delete skipped: ${error.message}`);
    }
  }
}

async function cleanup() {
  if (created.purchaseOrders.length) {
    const { error } = await supabase
      .from("purchase_orders")
      .update({
        status: "cancelled",
        paid_payment_attempt_id: null,
        paid_at: null,
        refunded_at: null,
      })
      .in("id", created.purchaseOrders);

    if (error) {
      console.warn(`cleanup: purchase_orders prep skipped: ${error.message}`);
    }
  }

  await deleteIdempotencyKeys(created.idempotencyKeys);
  await deleteRows("payment_refunds", "id", created.paymentRefundIds);
  await deleteRows("fulfillments", "id", created.fulfillmentIds);
  await deleteRows("payment_webhook_events", "id", created.webhookIds);
  await deleteRows("notifications", "id", created.notificationIds);
  await deleteRows("push_tokens", "id", created.pushTokenIds);
  // admin_audit_logs and credit_transactions are now append-only (block UPDATE
  // and DELETE). batch_processing_runs is blocked by the credit_transactions FK
  // (ON DELETE RESTRICT). These rows are wiped by `supabase db reset` instead
  // of per-test cleanup; the test still uses a fresh `suffix` per run, so leftover
  // rows do not interfere with subsequent runs against the same database.
  await deleteRows("worker_jobs", "id", created.workerJobs);
  await deleteRows("ai_provider_calls", "id", created.aiProviderCalls);
  await deleteRows("delivery_grading_snapshot", "assignment_delivery_id", created.deliveries);
  await deleteRows("grade_results_internal", "grade_result_id", created.gradeResults);
  await deleteRows("grade_results", "id", created.gradeResults);
  await deleteRows("answer_upload_images", "id", created.answerUploadImages);
  await deleteRows("answer_uploads", "id", created.answerUploads);
  await deleteRows("submission_answers", "id", created.submissionAnswers);
  await deleteRows("submissions", "id", created.submissions);
  await deleteRows("credit_lots", "id", created.creditLots);
  await deleteRows("teacher_plan_periods", "id", created.planPeriods);
  await deleteRows("payment_attempts", "id", created.paymentAttempts);
  await deleteRows("purchase_orders", "id", created.purchaseOrders);
  await deleteRows("assignment_deliveries", "id", created.deliveries);
  await deleteRows("assignment_questions", "id", created.questions);
  await deleteRows("assignments", "id", created.assignments);
  await deleteRows("enrollments", "id", created.enrollments);
  await deleteRows("batches", "id", created.batches);
  await deleteRows("admin_users", "id", created.admins);
  await deleteRows("teachers", "id", created.teachers);
  await deleteRows("students", "id", created.students);
  await deleteRows("auth_user_roles", "auth_user_id", created.authRoles);
  await deleteAuthUsers(created.authUsers);
}

async function createAuthUser(email) {
  const result = await supabase.auth.admin.createUser({
    email,
    password: "test-password-123",
    email_confirm: true,
  });
  const data = expectData(result, `create auth user ${email}`);
  created.authUsers.push(data.user.id);
  return data.user.id;
}

async function main() {
  console.log("Block 09 smoke test");

  let failure;

  try {
    const teacherEmail = `teacher-${suffix}@test.local`;
    const studentEmail = `student-${suffix}@test.local`;
    const adminEmail = `admin-${suffix}@test.local`;

    const teacherAuthId = await createAuthUser(teacherEmail);
    const studentAuthId = await createAuthUser(studentEmail);
    const adminAuthId = await createAuthUser(adminEmail);

    created.authRoles.push(teacherAuthId, studentAuthId, adminAuthId);

    await assertStep("insert roles", async () => {
      const { error } = await supabase.from("auth_user_roles").insert([
        { auth_user_id: teacherAuthId, role: "teacher" },
        { auth_user_id: studentAuthId, role: "student" },
        { auth_user_id: adminAuthId, role: "admin" },
      ]);

      if (error) {
        throw error;
      }
    });

    let teacherId;
    let studentId;
    let adminId;
    let batchId;
    let assignmentId;
    let questionId;
    let deliveryId;
    let submissionId;
    let submissionAnswerId;
    let answerUploadId;
    let planOrderId;
    let planAttemptId;
    let planPeriodId;
    let creditLotId;
    let runId;
    let gradeResultId;

    await assertStep("insert teacher", async () => {
      const data = expectData(
        await supabase
          .from("teachers")
          .insert({
            auth_user_id: teacherAuthId,
            full_name: `Teacher ${suffix}`,
            email: teacherEmail,
          })
          .select("id")
          .single(),
        "insert teacher",
      );
      teacherId = data.id;
      created.teachers.push(teacherId);
    });

    await assertStep("insert student", async () => {
      const data = expectData(
        await supabase
          .from("students")
          .insert({
            auth_user_id: studentAuthId,
            full_name: `Student ${suffix}`,
            email: studentEmail,
          })
          .select("id")
          .single(),
        "insert student",
      );
      studentId = data.id;
      created.students.push(studentId);
    });

    await assertStep("insert admin", async () => {
      const data = expectData(
        await supabase
          .from("admin_users")
          .insert({
            auth_user_id: adminAuthId,
            full_name: `Admin ${suffix}`,
            email: adminEmail,
          })
          .select("id")
          .single(),
        "insert admin",
      );
      adminId = data.id;
      created.admins.push(adminId);
    });

    await assertStep("insert batch", async () => {
      const data = expectData(
        await supabase
          .from("batches")
          .insert({
            teacher_id: teacherId,
            name: `Physics ${suffix}`,
            subject: "Physics",
            join_code: makeJoinCode("PHY"),
          })
          .select("id")
          .single(),
        "insert batch",
      );
      batchId = data.id;
      created.batches.push(batchId);
    });

    await assertStep("insert enrollment", async () => {
      const now = new Date().toISOString();
      const data = expectData(
        await supabase
          .from("enrollments")
          .insert({
            student_id: studentId,
            batch_id: batchId,
            status: "active",
            requested_at: now,
            responded_at: now,
            joined_at: now,
            last_activated_at: now,
          })
          .select("id")
          .single(),
        "insert enrollment",
      );
      created.enrollments.push(data.id);
    });

    await assertStep("insert assignment", async () => {
      const data = expectData(
        await supabase
          .from("assignments")
          .insert({
            teacher_id: teacherId,
            title: `Assignment ${suffix}`,
            subject: "Physics",
            qp_storage_path: `assignments/${suffix}/qp.pdf`,
            ms_storage_path: `assignments/${suffix}/ms.pdf`,
          })
          .select("id")
          .single(),
        "insert assignment",
      );
      assignmentId = data.id;
      created.assignments.push(assignmentId);
    });

    await assertStep("insert assignment question", async () => {
      const data = expectData(
        await supabase
          .from("assignment_questions")
          .insert({
            assignment_id: assignmentId,
            question_number: "1",
            display_order: 1,
            max_marks: 10,
          })
          .select("id")
          .single(),
        "insert assignment question",
      );
      questionId = data.id;
      created.questions.push(questionId);
    });

    await assertStep("insert assignment delivery", async () => {
      const data = expectData(
        await supabase
          .from("assignment_deliveries")
          .insert({
            assignment_id: assignmentId,
            batch_id: batchId,
            teacher_id: teacherId,
            published_by_teacher_id: teacherId,
            deadline: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
            published_at: new Date().toISOString(),
            status: "published",
            questions_snapshot: [
              { display_order: 1, question_number: "1", max_marks: 10 },
            ],
          })
          .select("id")
          .single(),
        "insert assignment delivery",
      );
      deliveryId = data.id;
      created.deliveries.push(deliveryId);
    });

    await assertStep("insert delivery grading snapshot", async () => {
      const { data, error } = await supabase
        .from("delivery_grading_snapshot")
        .insert({
          assignment_delivery_id: deliveryId,
          schema_version: 1,
          per_question: [
            { question_number: "1", mark_scheme_text: "Award 10 marks for correct force explanation." },
          ],
        })
        .select("assignment_delivery_id, schema_version")
        .single();

      expectData({ data, error }, "insert delivery grading snapshot");
      created.gradingSnapshots.push(deliveryId);
    });

    await assertStep("reject delivery grading snapshot without schema_version", async () => {
      const { error } = await supabase.from("delivery_grading_snapshot").insert({
        assignment_delivery_id: randomUUID(),
        per_question: [],
      });

      if (!error) {
        throw new Error("expected NOT NULL failure");
      }
    });

    await assertStep("insert submission", async () => {
      const data = expectData(
        await supabase
          .from("submissions")
          .insert({
            student_id: studentId,
            assignment_delivery_id: deliveryId,
            teacher_id: teacherId,
            batch_id: batchId,
            status: "locked_for_processing",
            locked_at: new Date().toISOString(),
          })
          .select("id")
          .single(),
        "insert submission",
      );
      submissionId = data.id;
      created.submissions.push(submissionId);
    });

    await assertStep("cycle valid submission statuses", async () => {
      const validStatuses = [
        "not_started",
        "in_progress",
        "submitted",
        "locked_for_processing",
        "results_ready",
        "missed_not_submitted",
      ];

      for (const status of validStatuses) {
        const patch = { status };

        if (status === "locked_for_processing") {
          patch.locked_at = new Date().toISOString();
          patch.results_ready_at = null;
        } else if (status === "results_ready") {
          patch.locked_at = new Date().toISOString();
          patch.results_ready_at = new Date().toISOString();
        } else {
          patch.locked_at = null;
          patch.results_ready_at = null;
        }

        const { error } = await supabase.from("submissions").update(patch).eq("id", submissionId);

        if (error) {
          throw new Error(`status ${status} failed: ${error.message}`);
        }
      }

      const { error } = await supabase
        .from("submissions")
        .update({ status: "invalid_status" })
        .eq("id", submissionId);

      if (!error) {
        throw new Error("expected invalid status failure");
      }

      const restore = await supabase
        .from("submissions")
        .update({
          status: "locked_for_processing",
          locked_at: new Date().toISOString(),
          results_ready_at: null,
        })
        .eq("id", submissionId);

      if (restore.error) {
        throw restore.error;
      }
    });

    await assertStep("insert submission answer", async () => {
      const data = expectData(
        await supabase
          .from("submission_answers")
          .insert({
            submission_id: submissionId,
            assignment_question_id: questionId,
            teacher_id: teacherId,
            batch_id: batchId,
            student_id: studentId,
            status: "uploaded",
            max_marks: 10,
          })
          .select("id")
          .single(),
        "insert submission answer",
      );
      submissionAnswerId = data.id;
      created.submissionAnswers.push(submissionAnswerId);
    });

    await assertStep("reject duplicate (submission_id, assignment_question_id)", async () => {
      const { error } = await supabase.from("submission_answers").insert({
        submission_id: submissionId,
        assignment_question_id: questionId,
        teacher_id: teacherId,
        batch_id: batchId,
        student_id: studentId,
        status: "uploaded",
        max_marks: 10,
      });

      if (!error) {
        throw new Error("expected unique (submission_id, assignment_question_id) rejection");
      }
    });

    await assertStep("insert answer upload", async () => {
      const data = expectData(
        await supabase
          .from("answer_uploads")
          .insert({
            submission_answer_id: submissionAnswerId,
            student_id: studentId,
            teacher_id: teacherId,
            batch_id: batchId,
            uploaded_at: new Date().toISOString(),
          })
          .select("id")
          .single(),
        "insert answer upload",
      );
      answerUploadId = data.id;
      created.answerUploads.push(answerUploadId);
    });

    await assertStep("reject duplicate current answer_uploads for same submission_answer", async () => {
      const { error } = await supabase.from("answer_uploads").insert({
        submission_answer_id: submissionAnswerId,
        student_id: studentId,
        teacher_id: teacherId,
        batch_id: batchId,
        is_current: true,
        uploaded_at: new Date().toISOString(),
      });

      if (!error) {
        throw new Error("expected partial-unique is_current = true rejection");
      }
    });

    await assertStep("insert answer upload image", async () => {
      const data = expectData(
        await supabase
          .from("answer_upload_images")
          .insert({
            answer_upload_id: answerUploadId,
            student_id: studentId,
            teacher_id: teacherId,
            batch_id: batchId,
            storage_path: `answers/${suffix}/1.png`,
            mime_type: "image/png",
            file_size_bytes: 1024,
            sha256: `hash-${suffix}`,
            page_order: 1,
          })
          .select("id")
          .single(),
        "insert answer upload image",
      );
      created.answerUploadImages.push(data.id);
    });

    await assertStep("insert paid order and attempt", async () => {
      const order = expectData(
        await supabase
          .from("purchase_orders")
          .insert({
            beneficiary_auth_user_id: teacherAuthId,
            beneficiary_type: "teacher",
            teacher_id: teacherId,
            purchase_type: "teacher_plan",
            item_snapshot: {
              product_code: "teacher_plan_monthly",
              price_book_version: "v1",
              included_credits_granted: 500,
            },
            amount_paisa: 200000,
            status: "pending",
          })
          .select("id")
          .single(),
        "insert purchase order",
      );
      planOrderId = order.id;
      created.purchaseOrders.push(planOrderId);

      const attempt = expectData(
        await supabase
          .from("payment_attempts")
          .insert({
            purchase_order_id: planOrderId,
            provider: "admin_manual",
            status: "succeeded",
            amount_paisa: 200000,
            initiated_at: new Date().toISOString(),
            completed_at: new Date().toISOString(),
          })
          .select("id")
          .single(),
        "insert payment attempt",
      );
      planAttemptId = attempt.id;
      created.paymentAttempts.push(planAttemptId);

      const orderUpdate = await supabase
        .from("purchase_orders")
        .update({
          status: "paid",
          paid_payment_attempt_id: planAttemptId,
          paid_at: new Date().toISOString(),
        })
        .eq("id", planOrderId);

      if (orderUpdate.error) {
        throw orderUpdate.error;
      }
    });

    await assertStep("insert plan period, credit lot, and fulfillment chain", async () => {
      const period = expectData(
        await supabase
          .from("teacher_plan_periods")
          .insert({
            teacher_id: teacherId,
            started_at: new Date().toISOString(),
            expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
            purchase_order_id: planOrderId,
          })
          .select("id")
          .single(),
        "insert plan period",
      );
      planPeriodId = period.id;
      created.planPeriods.push(planPeriodId);

      const lot = expectData(
        await supabase
          .from("credit_lots")
          .insert({
            teacher_id: teacherId,
            origin: "included",
            granted_amount: 5,
            remaining_amount: 5,
            expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
            teacher_plan_period_id: planPeriodId,
          })
          .select("id")
          .single(),
        "insert credit lot",
      );
      creditLotId = lot.id;
      created.creditLots.push(creditLotId);

      const webhookId = expectData(
        await supabase
          .from("payment_webhook_events")
          .insert({
            provider: "admin_manual",
            idempotency_key: `wh-${suffix}`,
            payment_attempt_id: planAttemptId,
            payload: { ok: true },
            processing_status: "processed",
          })
          .select("id")
          .single(),
        "insert webhook event",
      );
      created.webhookIds.push(webhookId.id);

      const fulfillment = expectData(
        await supabase
          .from("fulfillments")
          .insert({
            purchase_order_id: planOrderId,
            source_payment_attempt_id: planAttemptId,
            fulfillment_type: "teacher_plan",
            teacher_plan_period_id: planPeriodId,
            status: "fulfilled",
            fulfilled_at: new Date().toISOString(),
          })
          .select("id")
          .single(),
        "insert fulfillment",
      );
      created.fulfillmentIds.push(fulfillment.id);

      const refund = expectData(
        await supabase
          .from("payment_refunds")
          .insert({
            purchase_order_id: planOrderId,
            payment_attempt_id: planAttemptId,
            provider: "admin_manual",
            amount_paisa: 5000,
            status: "requested",
            reason: "Support test refund",
            admin_user_id: adminId,
          })
          .select("id")
          .single(),
        "insert payment refund",
      );
      created.paymentRefundIds.push(refund.id);

      const { error: refundUpdateError } = await supabase
        .from("payment_refunds")
        .update({ status: "succeeded", completed_at: new Date().toISOString() })
        .eq("id", refund.id);

      if (!refundUpdateError) {
        throw new Error("expected append-only payment_refunds UPDATE rejection");
      }

      const { error: refundDeleteError } = await supabase
        .from("payment_refunds")
        .delete()
        .eq("id", refund.id);

      if (!refundDeleteError) {
        throw new Error("expected append-only payment_refunds DELETE rejection");
      }
    });

    await assertStep("reject duplicate payment webhook idempotency", async () => {
      const { error } = await supabase.from("payment_webhook_events").insert({
        provider: "admin_manual",
        idempotency_key: `wh-${suffix}`,
        payment_attempt_id: planAttemptId,
        payload: { duplicate: true },
      });

      if (!error) {
        throw new Error("expected duplicate webhook rejection");
      }
    });

    await assertStep("insert batch processing run", async () => {
      const data = expectData(
        await supabase
          .from("batch_processing_runs")
          .insert({
            assignment_delivery_id: deliveryId,
            teacher_id: teacherId,
            batch_id: batchId,
            status: "ready_to_evaluate",
            pending_count: 1,
            submitted_answer_count: 1,
            required_credit_count: 1,
          })
          .select("id")
          .single(),
        "insert batch processing run",
      );
      runId = data.id;
      created.batchProcessingRuns.push(runId);
    });

    await assertStep("reject invalid batch processing run", async () => {
      const { error: negativeError } = await supabase.from("batch_processing_runs").update({
        pending_count: -1,
      }).eq("id", runId);

      if (!negativeError) {
        throw new Error("expected pending_count check failure");
      }

      const { error: duplicateError } = await supabase.from("batch_processing_runs").insert({
        assignment_delivery_id: deliveryId,
        teacher_id: teacherId,
        batch_id: batchId,
        status: "ready_to_evaluate",
        pending_count: 0,
      });

      if (!duplicateError) {
        throw new Error("expected unique delivery rejection");
      }
    });

    await assertStep("valid notification and audit rows", async () => {
      const notification = expectData(
        await supabase
          .from("notifications")
          .insert({
            user_id: teacherAuthId,
            user_type: "teacher",
            type: "batch_results_ready",
            title: "Results ready",
            metadata: {
              type: "batch_results_ready",
              target_table: "batch_processing_runs",
              target_id: runId,
            },
          })
          .select("id")
          .single(),
        "insert notification",
      );
      created.notificationIds.push(notification.id);

      const audit = expectData(
        await supabase
          .from("admin_audit_logs")
          .insert({
            admin_user_id: adminId,
            action_type: "manual_credit_grant",
            target_entity_type: "teacher",
            target_entity_id: teacherId,
            metadata: { reason: "smoke-test" },
          })
          .select("id")
          .single(),
        "insert admin audit log",
      );
      created.adminAuditIds.push(audit.id);

      const { error: invalidMetadataError } = await supabase.from("notifications").insert({
        user_id: teacherAuthId,
        user_type: "teacher",
        type: "invalid_notification",
        title: "Bad metadata",
        metadata: { student_name: "Not allowed" },
      });

      if (!invalidMetadataError) {
        throw new Error("expected metadata allowlist failure");
      }

      const { error: auditUpdateError } = await supabase
        .from("admin_audit_logs")
        .update({ notes: "should fail" })
        .eq("id", audit.id);

      if (!auditUpdateError) {
        throw new Error("expected append-only audit rejection");
      }

      const { error: auditDeleteError } = await supabase
        .from("admin_audit_logs")
        .delete()
        .eq("id", audit.id);

      if (!auditDeleteError) {
        throw new Error("expected append-only audit DELETE rejection");
      }
    });

    await assertStep("insert push token", async () => {
      const data = expectData(
        await supabase
          .from("push_tokens")
          .insert({
            user_id: studentAuthId,
            expo_push_token: `ExponentPushToken[${suffix}]`,
            platform: "android",
            app_version: "1.0.0",
            last_seen_at: new Date().toISOString(),
          })
          .select("id")
          .single(),
        "insert push token",
      );
      created.pushTokenIds.push(data.id);
    });

    await assertStep("idempotency cache uniqueness", async () => {
      const { error } = await supabase.from("idempotency_keys").insert({
        scope: "/api/v1/payments/orders",
        idempotency_key: `idem-${suffix}`,
        request_hash: `hash-${suffix}`,
        status: "in_flight",
        expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      });

      if (error) {
        throw error;
      }

      created.idempotencyKeys.push({
        scope: "/api/v1/payments/orders",
        idempotency_key: `idem-${suffix}`,
      });

      const { error: duplicateError } = await supabase.from("idempotency_keys").insert({
        scope: "/api/v1/payments/orders",
        idempotency_key: `idem-${suffix}`,
        request_hash: `hash-${suffix}`,
        status: "in_flight",
        expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      });

      if (!duplicateError) {
        throw new Error("expected idempotency duplicate rejection");
      }

      const { error: updateError } = await supabase
        .from("idempotency_keys")
        .update({ status: "succeeded", response_status: 201, response_body: { order_id: planOrderId } })
        .eq("scope", "/api/v1/payments/orders")
        .eq("idempotency_key", `idem-${suffix}`);

      if (updateError) {
        throw updateError;
      }
    });

    await assertStep("queue bootstrap has all named queues", async () => {
      for (const queue of [
        "enrollment_events",
        "delivery_events",
        "grading_jobs",
        "notification_events",
      ]) {
        const { error } = await supabase.rpc("read_queue_once", {
          p_queue_name: queue,
        });

        if (error) {
          throw new Error(`expected queue ${queue} to exist: ${error.message}`);
        }
      }
    });

    await assertStep("enqueue grading job transactionally", async () => {
      const { data, error } = await supabase.rpc("enqueue_grading_job", {
        p_idempotency_key: `grading-${suffix}`,
        p_queue_name: "grading_jobs",
        p_job_type: "grade_assignment_answer_upload",
        p_payload: { answer_upload_id: answerUploadId },
        p_teacher_id: teacherId,
        p_student_id: studentId,
        p_batch_id: batchId,
        p_assignment_delivery_id: deliveryId,
        p_batch_processing_run_id: runId,
        p_answer_upload_id: answerUploadId,
        p_credit_lot_id: creditLotId,
        p_credit_spend: 1,
        p_correlation_id: `corr-${suffix}`,
      });

      const rows = expectData({ data, error }, "enqueue grading job");
      const row = rows[0];

      if (!row.created) {
        throw new Error("expected first enqueue to create a job");
      }

      created.workerJobs.push(row.worker_job_id);

      const lot = expectData(
        await supabase
          .from("credit_lots")
          .select("remaining_amount")
          .eq("id", creditLotId)
          .single(),
        "read credit lot after enqueue",
      );

      if (lot.remaining_amount !== 4) {
        throw new Error(`expected remaining_amount 4, got ${lot.remaining_amount}`);
      }

      const txRows = expectData(
        await supabase
          .from("credit_transactions")
          .select("id, delta_amount")
          .eq("batch_processing_run_id", runId)
          .eq("answer_upload_id", answerUploadId),
        "read credit transactions after enqueue",
      );

      if (txRows.length !== 1) {
        throw new Error(`expected 1 credit transaction, got ${txRows.length}`);
      }
      if (txRows[0].delta_amount !== -1) {
        throw new Error(`expected spend delta -1, got ${txRows[0].delta_amount}`);
      }

      const workerJob = expectData(
        await supabase
          .from("worker_jobs")
          .select("id, status, pgmq_msg_id")
          .eq("id", row.worker_job_id)
          .single(),
        "read worker job after enqueue",
      );

      if (workerJob.status !== "queued") {
        throw new Error(`expected queued worker job, got ${workerJob.status}`);
      }
      if (!workerJob.pgmq_msg_id) {
        throw new Error("expected pgmq_msg_id to be present");
      }
    });

    await assertStep("reject append-only DELETE on credit_transactions", async () => {
      const { error: deleteError } = await supabase
        .from("credit_transactions")
        .delete()
        .eq("batch_processing_run_id", runId)
        .eq("answer_upload_id", answerUploadId);

      if (!deleteError) {
        throw new Error("expected append-only credit_transactions DELETE rejection");
      }

      const txRows = expectData(
        await supabase
          .from("credit_transactions")
          .select("id")
          .eq("batch_processing_run_id", runId)
          .eq("answer_upload_id", answerUploadId),
        "read credit transactions after blocked delete",
      );

      if (txRows.length !== 1) {
        throw new Error(`expected credit_transactions row to remain, got ${txRows.length}`);
      }
    });

    await assertStep("enqueue grading job idempotently", async () => {
      const { data, error } = await supabase.rpc("enqueue_grading_job", {
        p_idempotency_key: `grading-${suffix}`,
        p_queue_name: "grading_jobs",
        p_job_type: "grade_assignment_answer_upload",
        p_payload: { answer_upload_id: answerUploadId },
        p_teacher_id: teacherId,
        p_student_id: studentId,
        p_batch_id: batchId,
        p_assignment_delivery_id: deliveryId,
        p_batch_processing_run_id: runId,
        p_answer_upload_id: answerUploadId,
        p_credit_lot_id: creditLotId,
        p_credit_spend: 1,
      });

      const rows = expectData({ data, error }, "re-enqueue grading job");
      const row = rows[0];

      if (row.created) {
        throw new Error("expected second enqueue to be idempotent");
      }

      const lot = expectData(
        await supabase
          .from("credit_lots")
          .select("remaining_amount")
          .eq("id", creditLotId)
          .single(),
        "read credit lot after idempotent enqueue",
      );

      if (lot.remaining_amount !== 4) {
        throw new Error(`expected remaining_amount to stay 4, got ${lot.remaining_amount}`);
      }

      const txRows = expectData(
        await supabase
          .from("credit_transactions")
          .select("id")
          .eq("batch_processing_run_id", runId)
          .eq("answer_upload_id", answerUploadId),
        "read credit transactions after idempotent enqueue",
      );

      if (txRows.length !== 1) {
        throw new Error(`expected still 1 credit transaction, got ${txRows.length}`);
      }
    });

    await assertStep("dequeue queue message", async () => {
      const { data, error } = await supabase.rpc("pop_queue_once", {
        p_queue_name: "grading_jobs",
      });

      const rows = expectData({ data, error }, "pop queue message");
      if (!rows.length) {
        throw new Error("expected a queue message");
      }
      if (rows[0].message.worker_job_id == null) {
        throw new Error("expected worker_job_id in queue payload");
      }
    });

    await assertStep("rollback enqueue on invalid credit lot", async () => {
      const { error } = await supabase.rpc("enqueue_grading_job", {
        p_idempotency_key: `grading-bad-${suffix}`,
        p_queue_name: "grading_jobs",
        p_job_type: "grade_assignment_answer_upload",
        p_payload: { answer_upload_id: answerUploadId },
        p_teacher_id: teacherId,
        p_student_id: studentId,
        p_batch_id: batchId,
        p_assignment_delivery_id: deliveryId,
        p_batch_processing_run_id: runId,
        p_answer_upload_id: answerUploadId,
        p_credit_lot_id: randomUUID(),
        p_credit_spend: 1,
      });

      if (!error) {
        throw new Error("expected enqueue helper to fail");
      }

      const lot = expectData(
        await supabase
          .from("credit_lots")
          .select("remaining_amount")
          .eq("id", creditLotId)
          .single(),
        "read credit lot after failed enqueue",
      );

      if (lot.remaining_amount !== 4) {
        throw new Error(`expected remaining_amount to stay 4, got ${lot.remaining_amount}`);
      }

      const workerJobs = expectData(
        await supabase
          .from("worker_jobs")
          .select("id")
          .eq("idempotency_key", `grading-bad-${suffix}`),
        "read worker jobs after failed enqueue",
      );

      if (workerJobs.length !== 0) {
        throw new Error("expected failed enqueue to leave no worker_job row");
      }
    });

    await assertStep("reject enqueue when teacher plan is inactive", async () => {
      const expireUpdate = await supabase
        .from("teacher_plan_periods")
        .update({ status: "expired" })
        .eq("id", planPeriodId);

      if (expireUpdate.error) {
        throw expireUpdate.error;
      }

      try {
        const { error } = await supabase.rpc("enqueue_grading_job", {
          p_idempotency_key: `grading-inactive-${suffix}`,
          p_queue_name: "grading_jobs",
          p_job_type: "grade_assignment_answer_upload",
          p_payload: { answer_upload_id: answerUploadId },
          p_teacher_id: teacherId,
          p_student_id: studentId,
          p_batch_id: batchId,
          p_assignment_delivery_id: deliveryId,
          p_batch_processing_run_id: runId,
          p_answer_upload_id: answerUploadId,
          p_credit_lot_id: creditLotId,
          p_credit_spend: 1,
        });

        if (!error) {
          throw new Error("expected enqueue helper to fail with inactive plan");
        }

        if (!/teacher plan is inactive/i.test(error.message ?? "")) {
          throw new Error(`expected 'teacher plan is inactive' error, got: ${error.message}`);
        }

        const lot = expectData(
          await supabase
            .from("credit_lots")
            .select("remaining_amount")
            .eq("id", creditLotId)
            .single(),
          "read credit lot after inactive-plan enqueue",
        );

        if (lot.remaining_amount !== 4) {
          throw new Error(`expected remaining_amount to stay 4, got ${lot.remaining_amount}`);
        }

        const workerJobs = expectData(
          await supabase
            .from("worker_jobs")
            .select("id")
            .eq("idempotency_key", `grading-inactive-${suffix}`),
          "read worker jobs after inactive-plan enqueue",
        );

        if (workerJobs.length !== 0) {
          throw new Error("expected inactive-plan enqueue to leave no worker_job row");
        }
      } finally {
        const restore = await supabase
          .from("teacher_plan_periods")
          .update({ status: "active" })
          .eq("id", planPeriodId);

        if (restore.error) {
          throw restore.error;
        }
      }
    });

    await assertStep("grade results split and cascade", async () => {
      const { error: oldShapeError } = await supabase.from("grade_results").insert({
        answer_upload_id: answerUploadId,
        teacher_id: teacherId,
        batch_id: batchId,
        student_id: studentId,
        awarded_marks: 8,
        max_marks: 10,
        student_feedback: "Good work",
        raw_model_output: { should: "fail" },
      });

      if (!oldShapeError) {
        throw new Error("expected raw_model_output insert to fail on grade_results");
      }

      const grade = expectData(
        await supabase
          .from("grade_results")
          .insert({
            answer_upload_id: answerUploadId,
            teacher_id: teacherId,
            batch_id: batchId,
            student_id: studentId,
            awarded_marks: 8,
            max_marks: 10,
            student_feedback: "Good work",
            teacher_feedback: "Solid working; watch units on (b).",
            tags: [],
            subpart_breakdown: {},
            input_image_hashes: [],
            graded_at: new Date().toISOString(),
          })
          .select("id")
          .single(),
        "insert grade result",
      );
      gradeResultId = grade.id;
      created.gradeResults.push(gradeResultId);

      const { error: internalError } = await supabase.from("grade_results_internal").insert({
        grade_result_id: gradeResultId,
        raw_model_output: { raw: true },
        confidence_score: 0.91,
        prompt_version: "assignment_grading@1.0.0",
        model_id: "fake-model",
      });

      if (internalError) {
        throw internalError;
      }

      const deleteResult = await supabase.from("grade_results").delete().eq("id", gradeResultId);
      if (deleteResult.error) {
        throw deleteResult.error;
      }

      const internalRows = expectData(
        await supabase
          .from("grade_results_internal")
          .select("grade_result_id")
          .eq("grade_result_id", gradeResultId),
        "read grade_results_internal after cascade delete",
      );

      if (internalRows.length !== 0) {
        throw new Error("expected grade_results_internal row to cascade delete");
      }

      created.gradeResults = created.gradeResults.filter((id) => id !== gradeResultId);
      gradeResultId = null;
    });

    await assertStep("reject results_released_at when parent submission not released", async () => {
      const lockUpdate = await supabase
        .from("submissions")
        .update({
          status: "locked_for_processing",
          locked_at: new Date().toISOString(),
          results_ready_at: null,
        })
        .eq("id", submissionId);

      if (lockUpdate.error) {
        throw lockUpdate.error;
      }

      const { error: prematureError } = await supabase.from("grade_results").insert({
        answer_upload_id: answerUploadId,
        teacher_id: teacherId,
        batch_id: batchId,
        student_id: studentId,
        awarded_marks: 7,
        max_marks: 10,
        student_feedback: "premature release attempt",
        teacher_feedback: "premature release attempt",
        tags: [],
        subpart_breakdown: {},
        input_image_hashes: [],
        graded_at: new Date().toISOString(),
        results_released_at: new Date().toISOString(),
      });

      if (!prematureError) {
        throw new Error("expected results_released_at invariant rejection on insert");
      }

      const grade = expectData(
        await supabase
          .from("grade_results")
          .insert({
            answer_upload_id: answerUploadId,
            teacher_id: teacherId,
            batch_id: batchId,
            student_id: studentId,
            awarded_marks: 7,
            max_marks: 10,
            student_feedback: "ok",
            teacher_feedback: "ok",
            tags: [],
            subpart_breakdown: {},
            input_image_hashes: [],
            graded_at: new Date().toISOString(),
          })
          .select("id")
          .single(),
        "insert grade result without release",
      );
      const invariantGradeId = grade.id;
      created.gradeResults.push(invariantGradeId);

      const { error: prematureUpdateError } = await supabase
        .from("grade_results")
        .update({ results_released_at: new Date().toISOString() })
        .eq("id", invariantGradeId);

      if (!prematureUpdateError) {
        throw new Error("expected results_released_at invariant rejection on update");
      }

      const releaseUpdate = await supabase
        .from("submissions")
        .update({
          status: "results_ready",
          locked_at: new Date().toISOString(),
          results_ready_at: new Date().toISOString(),
        })
        .eq("id", submissionId);

      if (releaseUpdate.error) {
        throw releaseUpdate.error;
      }

      const releaseTs = new Date().toISOString();
      const { error: releaseError } = await supabase
        .from("grade_results")
        .update({ results_released_at: releaseTs })
        .eq("id", invariantGradeId);

      if (releaseError) {
        throw new Error(`expected release to succeed after results_ready: ${releaseError.message}`);
      }

      const { error: mutateError } = await supabase
        .from("grade_results")
        .update({ results_released_at: new Date(Date.now() + 60_000).toISOString() })
        .eq("id", invariantGradeId);

      if (!mutateError) {
        throw new Error("expected results_released_at to be immutable once set");
      }

      const { error: clearError } = await supabase
        .from("grade_results")
        .update({ results_released_at: null })
        .eq("id", invariantGradeId);

      if (!clearError) {
        throw new Error("expected results_released_at to be immutable once set (clear)");
      }
    });

    console.log("Block 09 smoke test passed.");
  } catch (error) {
    failure = error instanceof Error ? error : new Error(String(error));
  } finally {
    try {
      await cleanup();
    } catch (cleanupError) {
      const message = cleanupError instanceof Error ? cleanupError.message : String(cleanupError);
      failure = failure
        ? new Error(`${failure.message}\nCleanup failed: ${message}`)
        : new Error(`Cleanup failed: ${message}`);
    }
  }

  if (failure) {
    throw failure;
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
