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

async function deleteRows(table, column, values) {
  if (!values.length) {
    return;
  }

  const { error } = await supabase.from(table).delete().in(column, values);

  if (error) {
    throw new Error(`${table} cleanup failed: ${error.message}`);
  }
}

async function deleteAuthUsers(userIds) {
  for (const userId of userIds) {
    const { error } = await supabase.auth.admin.deleteUser(userId);

    if (error) {
      throw new Error(`auth user cleanup failed for ${userId}: ${error.message}`);
    }
  }
}

async function cleanup() {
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
  console.log("Block 08 smoke test");

  let teacherId;
  let studentId;
  let adminId;
  let primaryBatchId;
  let secondaryBatchId;
  let enrollmentId;
  let assignmentId;
  let questionId;
  let deliveryId;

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

    await assertStep("insert admin user", async () => {
      const data = expectData(
        await supabase
          .from("admin_users")
          .insert({
            auth_user_id: adminAuthId,
            full_name: `Admin ${suffix}`,
            email: adminEmail,
          })
          .select("id, status")
          .single(),
        "insert admin user",
      );
      adminId = data.id;
      created.admins.push(adminId);

      if (data.status !== "active") {
        throw new Error(`unexpected admin status ${data.status}`);
      }
    });

    await assertStep("insert primary batch", async () => {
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
        "insert primary batch",
      );
      primaryBatchId = data.id;
      created.batches.push(primaryBatchId);
    });

    await assertStep("insert secondary batch", async () => {
      const data = expectData(
        await supabase
          .from("batches")
          .insert({
            teacher_id: teacherId,
            name: `Chemistry ${suffix}`,
            subject: "Chemistry",
            join_code: makeJoinCode("CHEM"),
          })
          .select("id")
          .single(),
        "insert secondary batch",
      );
      secondaryBatchId = data.id;
      created.batches.push(secondaryBatchId);
    });

    await assertStep("insert enrollment", async () => {
      const now = new Date().toISOString();
      const data = expectData(
        await supabase
          .from("enrollments")
          .insert({
            student_id: studentId,
            batch_id: primaryBatchId,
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
      enrollmentId = data.id;
      created.enrollments.push(enrollmentId);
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
            batch_id: primaryBatchId,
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

    await assertStep("read back delivery", async () => {
      const data = expectData(
        await supabase
          .from("assignment_deliveries")
          .select("id, status, assignment_id, batch_id, teacher_id")
          .eq("id", deliveryId)
          .single(),
        "read delivery",
      );

      if (data.assignment_id !== assignmentId) {
        throw new Error("assignment_id mismatch");
      }
      if (data.batch_id !== primaryBatchId) {
        throw new Error("batch_id mismatch");
      }
      if (data.teacher_id !== teacherId) {
        throw new Error("teacher_id mismatch");
      }
      if (data.status !== "published") {
        throw new Error(`unexpected delivery status ${data.status}`);
      }
    });

    await assertStep("read enrollment", async () => {
      const data = expectData(
        await supabase
          .from("enrollments")
          .select("id, student_id, batch_id, status")
          .eq("id", enrollmentId)
          .single(),
        "read enrollment",
      );

      if (data.student_id !== studentId) {
        throw new Error("student_id mismatch");
      }
      if (data.batch_id !== primaryBatchId) {
        throw new Error("batch_id mismatch");
      }
      if (data.status !== "active") {
        throw new Error(`unexpected enrollment status ${data.status}`);
      }
    });

    await assertStep("read admin user", async () => {
      const data = expectData(
        await supabase
          .from("admin_users")
          .select("id, auth_user_id, status")
          .eq("id", adminId)
          .single(),
        "read admin user",
      );

      if (data.status !== "active") {
        throw new Error(`unexpected admin status ${data.status}`);
      }
    });

    await assertStep("read assignment question", async () => {
      const data = expectData(
        await supabase
          .from("assignment_questions")
          .select("id, assignment_id, max_marks")
          .eq("id", questionId)
          .single(),
        "read assignment question",
      );

      if (data.assignment_id !== assignmentId) {
        throw new Error("assignment_id mismatch");
      }
      if (data.max_marks !== 10) {
        throw new Error(`unexpected max_marks ${data.max_marks}`);
      }
    });

    await assertStep("updated_at trigger fires", async () => {
      const before = expectData(
        await supabase
          .from("teachers")
          .select("updated_at")
          .eq("id", teacherId)
          .single(),
        "read teacher before update",
      );

      await new Promise((resolve) => setTimeout(resolve, 50));

      const updateResult = await supabase
        .from("teachers")
        .update({ full_name: `Updated Teacher ${suffix}` })
        .eq("id", teacherId);

      if (updateResult.error) {
        throw updateResult.error;
      }

      const after = expectData(
        await supabase
          .from("teachers")
          .select("updated_at")
          .eq("id", teacherId)
          .single(),
        "read teacher after update",
      );

      if (new Date(after.updated_at) <= new Date(before.updated_at)) {
        throw new Error("updated_at did not advance");
      }
    });

    await assertStep("reject duplicate enrollment", async () => {
      const { error } = await supabase.from("enrollments").insert({
        student_id: studentId,
        batch_id: primaryBatchId,
        status: "requested",
        requested_at: new Date().toISOString(),
      });

      if (!error) {
        throw new Error("expected unique constraint violation");
      }
      if (error.code !== "23505") {
        throw new Error(`expected 23505, got ${error.code ?? "no-code"}`);
      }
    });

    await assertStep("reject invalid enrollment status", async () => {
      const { error } = await supabase.from("enrollments").insert({
        student_id: studentId,
        batch_id: secondaryBatchId,
        status: "bogus",
      });

      if (!error) {
        throw new Error("expected status check violation");
      }
      if (error.code !== "23514") {
        throw new Error(`expected 23514, got ${error.code ?? "no-code"}`);
      }
    });

    await assertStep("reject assignment question with max_marks = 0", async () => {
      const { error } = await supabase.from("assignment_questions").insert({
        assignment_id: assignmentId,
        question_number: "2",
        display_order: 2,
        max_marks: 0,
      });

      if (!error) {
        throw new Error("expected max_marks check violation");
      }
      if (error.code !== "23514") {
        throw new Error(`expected 23514, got ${error.code ?? "no-code"}`);
      }
    });

    await assertStep("reject duplicate assignment delivery", async () => {
      const { error } = await supabase.from("assignment_deliveries").insert({
        assignment_id: assignmentId,
        batch_id: primaryBatchId,
        teacher_id: teacherId,
        published_by_teacher_id: teacherId,
        deadline: new Date(Date.now() + 8 * 24 * 60 * 60 * 1000).toISOString(),
        published_at: new Date().toISOString(),
        status: "published",
        questions_snapshot: [
          { display_order: 1, question_number: "1", max_marks: 10 },
        ],
      });

      if (!error) {
        throw new Error("expected unique assignment delivery violation");
      }
      if (error.code !== "23505") {
        throw new Error(`expected 23505, got ${error.code ?? "no-code"}`);
      }
    });

    console.log("Block 08 smoke test passed.");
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
