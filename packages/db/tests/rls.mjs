import { randomInt, randomUUID } from "node:crypto";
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

function anonymousClient() {
  return createClient(SUPABASE_URL, ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function signInClient() {
  return createClient(SUPABASE_URL, ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

const anonForSignIn = () => signInClient();

const suffix = randomUUID().replace(/-/g, "").slice(0, 8).toLowerCase();
const password = "test-password-123";
const clientsByProfileId = new Map();

const created = {
  authUsers: [],
  authRoles: [],
  teachers: [],
  students: [],
  admins: [],
  plans: [],
  batches: [],
  enrollments: [],
};

function makeJoinCode(prefix) {
  const alphabet = "BCDFGHJKMNPQRSTVWXYZ23456789";
  let code = prefix.replace(/[^BCDFGHJKMNPQRSTVWXYZ23456789]/g, "");

  while (code.length < 10) {
    code += alphabet[randomInt(0, alphabet.length)];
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

async function assertStep(label, fn) {
  try {
    await fn();
    console.log(`PASS ${label}`);
  } catch (error) {
    throw new Error(`${label}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function rows(result, label) {
  if (result.error) {
    throw new Error(`${label}: ${result.error.message} (${result.error.code ?? "no-code"})`);
  }

  return Array.isArray(result.data) ? result.data : result.data ? [result.data] : [];
}

function idSelect(table) {
  return table === "auth_user_roles" ? "auth_user_id" : "id";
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

function asTeacher(id) {
  return clientsByProfileId.get(id);
}

function asStudent(id) {
  return clientsByProfileId.get(id);
}

function asAdmin(id) {
  return clientsByProfileId.get(id);
}

function asAnonymous() {
  return anonymousClient();
}

function asExpiredTeacher(id) {
  return clientsByProfileId.get(id);
}

function asSuspendedUser(id) {
  return clientsByProfileId.get(id);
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

async function createAuthUser(email) {
  const result = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  const data = expectData(result, `create auth user ${email}`);
  created.authUsers.push(data.user.id);
  return data.user.id;
}

async function signIn(email) {
  const result = await anonForSignIn().auth.signInWithPassword({ email, password });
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

  created.authRoles.push(authUserId);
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
      .select("id")
      .single(),
    `insert teacher ${kind}`,
  );
  created.teachers.push(teacher.id);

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

    const planRow = expectData(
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
      `insert ${plan} teacher plan ${kind}`,
    );
    created.plans.push(planRow.id);
  }

  clientsByProfileId.set(teacher.id, await signIn(email));
  return { authUserId, email, id: teacher.id };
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
      .select("id")
      .single(),
    `insert student ${kind}`,
  );
  created.students.push(student.id);

  clientsByProfileId.set(student.id, await signIn(email));
  return { authUserId, email, id: student.id };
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
      .select("id")
      .single(),
    `insert admin ${kind}`,
  );
  created.admins.push(admin.id);

  clientsByProfileId.set(admin.id, await signIn(email));
  return { authUserId, email, id: admin.id };
}

async function createBatch(teacherId, label, status = "active") {
  const batch = expectData(
    await service
      .from("batches")
      .insert({
        teacher_id: teacherId,
        name: `${label} ${suffix}`,
        subject: "Physics",
        join_code: makeJoinCode(label.toUpperCase()),
        status,
      })
      .select("id")
      .single(),
    `insert batch ${label}`,
  );
  created.batches.push(batch.id);
  return batch.id;
}

async function createEnrollment(studentId, batchId, status = "requested", options = {}) {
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

  if (status === "removed") {
    row.responded_at = now;
    row.joined_at = now;
    row.last_activated_at = now;
    row.removed_at = now;
    row.removed_by_teacher_id = options.removedByTeacherId;
    row.with_access_revoked = Boolean(options.withAccessRevoked);
  }

  const enrollment = expectData(
    await service.from("enrollments").insert(row).select("id").single(),
    `insert ${status} enrollment`,
  );
  created.enrollments.push(enrollment.id);
  return enrollment.id;
}

async function deleteRows(table, column, values) {
  if (!values.length) {
    return;
  }

  const { error } = await service.from(table).delete().in(column, values);

  if (error) {
    throw new Error(`${table} cleanup failed: ${error.message}`);
  }
}

async function deleteAuthUsers(userIds) {
  for (const userId of userIds) {
    const { error } = await service.auth.admin.deleteUser(userId);

    if (error) {
      throw new Error(`auth user cleanup failed for ${userId}: ${error.message}`);
    }
  }
}

async function cleanup() {
  await deleteRows("enrollments", "id", created.enrollments);
  await deleteRows("batches", "id", created.batches);
  await deleteRows("teacher_plan_periods", "id", created.plans);
  await deleteRows("admin_users", "id", created.admins);
  await deleteRows("teachers", "id", created.teachers);
  await deleteRows("students", "id", created.students);
  await deleteRows("auth_user_roles", "auth_user_id", created.authRoles);
  await deleteAuthUsers(created.authUsers);
}

async function main() {
  console.log("Block 10 RLS test");

  let failure;

  try {
    const teacherA = await createTeacher("teacher-a");
    const teacherB = await createTeacher("teacher-b");
    const expiredTeacher = await createTeacher("expired-teacher", { plan: "expired" });
    const suspendedTeacher = await createTeacher("suspended-teacher", {
      status: "suspended",
      plan: null,
    });
    const studentA = await createStudent("student-a");
    const studentB = await createStudent("student-b");
    const suspendedStudent = await createStudent("suspended-student", {
      status: "suspended",
    });
    const admin = await createAdmin("support");
    const adminB = await createAdmin("support-b");
    const revokedAdmin = await createAdmin("revoked-admin", { status: "revoked" });
    const revokedAtDriftAdmin = await createAdmin("revoked-at-drift");

    const batchA = await createBatch(teacherA.id, "BA");
    const batchB = await createBatch(teacherB.id, "BB");
    const batchC = await createBatch(teacherA.id, "BC");
    const expiredBatch = await createBatch(expiredTeacher.id, "EX");
    const archivedBatch = await createBatch(teacherA.id, "AR", "archived");
    const leftBatch = await createBatch(teacherA.id, "LF");
    const removedBatch = await createBatch(teacherA.id, "RM");
    const revokedBatch = await createBatch(teacherA.id, "RV");
    const rejectBatch = await createBatch(teacherA.id, "RJ");

    const activeEnrollment = await createEnrollment(studentA.id, batchA, "active");
    const teacherBEnrollment = await createEnrollment(studentB.id, batchB, "active");
    const requestedEnrollment = await createEnrollment(studentA.id, batchC, "requested");
    const leftEnrollment = await createEnrollment(studentA.id, leftBatch, "left");
    const removedEnrollment = await createEnrollment(studentA.id, removedBatch, "removed", {
      removedByTeacherId: teacherA.id,
    });
    const revokedRemovedEnrollment = await createEnrollment(studentA.id, revokedBatch, "removed", {
      removedByTeacherId: teacherA.id,
      withAccessRevoked: true,
    });
    const rejectedEnrollment = await createEnrollment(studentA.id, rejectBatch, "requested");
    const expiredTeacherEnrollment = await createEnrollment(studentA.id, expiredBatch, "requested");
    const archivedEnrollment = await createEnrollment(studentA.id, archivedBatch, "requested");

    await assertStep("teacher reads own teacher row, not another teacher", async () => {
      const data = await assertAllowed(
        asTeacher(teacherA.id).from("teachers").select("id"),
        "teacher A select teachers",
      );
      const ids = data.map((row) => row.id);
      if (!ids.includes(teacherA.id) || ids.includes(teacherB.id)) {
        throw new Error(`unexpected teacher ids ${JSON.stringify(ids)}`);
      }
    });

    await assertStep("student cannot read teachers table rows", async () => {
      await assertBlocked(
        asStudent(studentA.id).from("teachers").select("id"),
        "student select teachers",
      );
    });

    await assertStep("active teacher and student read own auth role only", async () => {
      const teacherRole = rows(
        await asTeacher(teacherA.id).from("auth_user_roles").select("auth_user_id, role"),
        "teacher select own role",
      );
      const studentRole = rows(
        await asStudent(studentA.id).from("auth_user_roles").select("auth_user_id, role"),
        "student select own role",
      );

      if (teacherRole.length !== 1 || teacherRole[0].role !== "teacher" || teacherRole[0].auth_user_id !== teacherA.authUserId) {
        throw new Error(`unexpected teacher role rows ${JSON.stringify(teacherRole)}`);
      }
      if (studentRole.length !== 1 || studentRole[0].role !== "student" || studentRole[0].auth_user_id !== studentA.authUserId) {
        throw new Error(`unexpected student role rows ${JSON.stringify(studentRole)}`);
      }
    });

    await assertStep("active profiles allow safe updates and block system-field updates", async () => {
      await assertAllowed(
        asTeacher(teacherA.id)
          .from("teachers")
          .update({ full_name: `Updated Teacher ${suffix}`, phone: "01700000000" })
          .eq("id", teacherA.id)
          .select("id, full_name, phone"),
        "teacher update safe profile fields",
      );

      await assertBlocked(
        asTeacher(teacherA.id)
          .from("teachers")
          .update({ email: `changed-${suffix}@test.local` })
          .eq("id", teacherA.id)
          .select("id"),
        "teacher update email",
      );

      await assertBlocked(
        asTeacher(teacherA.id)
          .from("teachers")
          .update({ account_status: "suspended" })
          .eq("id", teacherA.id)
          .select("id"),
        "teacher update account_status",
      );

      await assertBlocked(
        asTeacher(teacherA.id)
          .from("teachers")
          .update({ updated_at: "2000-01-01T00:00:00.000Z" })
          .eq("id", teacherA.id)
          .select("id"),
        "teacher update updated_at",
      );

      await assertAllowed(
        asStudent(studentA.id)
          .from("students")
          .update({ full_name: `Updated Student ${suffix}`, phone: "01800000000" })
          .eq("id", studentA.id)
          .select("id, full_name, phone"),
        "student update safe profile fields",
      );

      await assertBlocked(
        asStudent(studentA.id)
          .from("students")
          .update({ has_used_trial: true })
          .eq("id", studentA.id)
          .select("id"),
        "student update has_used_trial",
      );

      await assertBlocked(
        asStudent(studentA.id)
          .from("students")
          .update({ account_status: "suspended" })
          .eq("id", studentA.id)
          .select("id"),
        "student update account_status",
      );

      await assertBlocked(
        asStudent(studentA.id)
          .from("students")
          .update({ updated_at: "2000-01-01T00:00:00.000Z" })
          .eq("id", studentA.id)
          .select("id"),
        "student update updated_at",
      );

      await assertBlocked(
        asStudent(studentA.id)
          .from("students")
          .update({ full_name: `Cross Update ${suffix}` })
          .eq("id", studentB.id)
          .select("id"),
        "student update another student safe field",
      );
    });

    await assertStep("admin reads support data across scoped tables", async () => {
      const adminClient = asAdmin(admin.id);
      const teachers = rows(await adminClient.from("teachers").select("id"), "admin select teachers");
      const students = rows(await adminClient.from("students").select("id"), "admin select students");
      const roles = rows(await adminClient.from("auth_user_roles").select("auth_user_id"), "admin select roles");
      const batches = rows(await adminClient.from("batches").select("id"), "admin select batches");
      const enrollments = rows(await adminClient.from("enrollments").select("id"), "admin select enrollments");

      if (teachers.length < 4 || students.length < 3 || roles.length < 8 || batches.length < 5 || enrollments.length < 3) {
        throw new Error("admin did not receive expected support rows");
      }
    });

    await assertStep("admin reads only own admin_users row directly", async () => {
      const data = rows(
        await asAdmin(admin.id).from("admin_users").select("id"),
        "admin select admin_users",
      );
      const ids = data.map((row) => row.id);

      if (!ids.includes(admin.id) || ids.includes(adminB.id)) {
        throw new Error(`unexpected admin_users ids ${JSON.stringify(ids)}`);
      }
    });

    await assertStep("deleted admin role row removes normal admin access", async () => {
      const { error } = await service
        .from("auth_user_roles")
        .delete()
        .eq("auth_user_id", adminB.authUserId);

      if (error) {
        throw new Error(`delete role for secondary admin: ${error.message}`);
      }

      for (const table of ["auth_user_roles", "teachers", "students", "admin_users", "batches", "enrollments"]) {
        await assertBlocked(asAdmin(adminB.id).from(table).select(idSelect(table)), `orphan admin select ${table}`);
      }
    });

    await assertStep("revoked admin gets no normal rows", async () => {
      const revoked = asAdmin(revokedAdmin.id);
      for (const table of ["auth_user_roles", "teachers", "students", "admin_users", "batches", "enrollments"]) {
        await assertBlocked(revoked.from(table).select(idSelect(table)), `revoked admin select ${table}`);
      }
    });

    await assertStep("active admin row with revoked_at gets no normal rows", async () => {
      const { error } = await service
        .from("admin_users")
        .update({ revoked_at: new Date().toISOString() })
        .eq("id", revokedAtDriftAdmin.id);

      if (error) {
        throw new Error(`set revoked_at drift on active admin: ${error.message}`);
      }

      for (const table of ["auth_user_roles", "teachers", "students", "admin_users", "batches", "enrollments"]) {
        await assertBlocked(asAdmin(revokedAtDriftAdmin.id).from(table).select(idSelect(table)), `revoked_at drift admin select ${table}`);
      }
    });

    await assertStep("authenticated users cannot write role or admin tables directly", async () => {
      await assertBlocked(
        asTeacher(teacherA.id)
          .from("auth_user_roles")
          .insert({ auth_user_id: randomUUID(), role: "admin" })
          .select("auth_user_id"),
        "teacher insert auth_user_roles",
      );

      await assertBlocked(
        asAdmin(admin.id)
          .from("auth_user_roles")
          .delete()
          .eq("auth_user_id", teacherA.authUserId)
          .select("auth_user_id"),
        "admin delete auth_user_roles directly",
      );

      await assertAllowed(
        asTeacher(teacherA.id).from("auth_user_roles").select("auth_user_id, role"),
        "teacher role still visible after blocked direct delete",
        (data) => data.length === 1 && data[0].auth_user_id === teacherA.authUserId,
      );

      await assertBlocked(
        asStudent(studentA.id)
          .from("admin_users")
          .update({ full_name: `Fake Admin ${suffix}` })
          .eq("id", admin.id)
          .select("id"),
        "student update admin_users",
      );
    });

    await assertStep("suspended teacher gets no rows on scoped tables", async () => {
      const suspended = asSuspendedUser(suspendedTeacher.id);
      for (const table of ["auth_user_roles", "teachers", "students", "admin_users", "batches", "enrollments"]) {
        await assertBlocked(suspended.from(table).select(idSelect(table)), `suspended teacher select ${table}`);
      }
    });

    await assertStep("suspended student gets no rows on scoped tables", async () => {
      const suspended = asSuspendedUser(suspendedStudent.id);
      for (const table of ["auth_user_roles", "teachers", "students", "admin_users", "batches", "enrollments"]) {
        await assertBlocked(suspended.from(table).select(idSelect(table)), `suspended student select ${table}`);
      }
    });

    await assertStep("teacher reads own batches and not another teacher batch", async () => {
      const data = rows(
        await asTeacher(teacherA.id).from("batches").select("id"),
        "teacher A select batches",
      );
      const ids = data.map((row) => row.id);
      if (!ids.includes(batchA) || !ids.includes(batchC) || ids.includes(batchB)) {
        throw new Error(`unexpected batch ids ${JSON.stringify(ids)}`);
      }
    });

    await assertStep("teacher reads own enrollments and not another teacher enrollment", async () => {
      const data = rows(
        await asTeacher(teacherA.id).from("enrollments").select("id"),
        "teacher A select enrollments",
      );
      const ids = data.map((row) => row.id);

      if (!ids.includes(activeEnrollment) || !ids.includes(requestedEnrollment) || !ids.includes(archivedEnrollment) || ids.includes(teacherBEnrollment)) {
        throw new Error(`unexpected teacher enrollment ids ${JSON.stringify(ids)}`);
      }

      const teacherBRows = rows(
        await asTeacher(teacherB.id).from("enrollments").select("id").eq("id", activeEnrollment),
        "teacher B select teacher A enrollment",
      );
      if (teacherBRows.length !== 0) {
        throw new Error(`teacher B saw teacher A enrollment ${JSON.stringify(teacherBRows)}`);
      }
    });

    await assertStep("student reads accepted historical batches and not unrelated requested or revoked batches", async () => {
      const data = rows(
        await asStudent(studentA.id).from("batches").select("id"),
        "student A select batches",
      );
      const ids = data.map((row) => row.id);
      if (
        !ids.includes(batchA)
        || !ids.includes(leftBatch)
        || !ids.includes(removedBatch)
        || ids.includes(batchB)
        || ids.includes(batchC)
        || ids.includes(archivedBatch)
        || ids.includes(revokedBatch)
      ) {
        throw new Error(`unexpected student batch ids before accept ${JSON.stringify(ids)}`);
      }

      const enrollmentRows = rows(
        await asStudent(studentA.id).from("enrollments").select("id, student_id"),
        "student A select own enrollments",
      );
      const enrollmentIds = enrollmentRows.map((row) => row.id);

      if (
        !enrollmentIds.includes(requestedEnrollment)
        || !enrollmentIds.includes(leftEnrollment)
        || !enrollmentIds.includes(removedEnrollment)
        || !enrollmentIds.includes(revokedRemovedEnrollment)
        || enrollmentRows.some((row) => row.student_id === studentB.id)
      ) {
        throw new Error(`unexpected student enrollment ids ${JSON.stringify(enrollmentIds)}`);
      }
    });

    await assertStep("cross-teacher batch update is blocked", async () => {
      await assertBlocked(
        asTeacher(teacherB.id)
          .from("batches")
          .update({ name: `Stolen ${suffix}` })
          .eq("id", batchA)
          .select("id"),
        "teacher B update teacher A batch",
      );
    });

    await assertStep("student and suspended teacher cannot write batches", async () => {
      await assertBlocked(
        asStudent(studentA.id)
          .from("batches")
          .update({ name: `Student Update ${suffix}` })
          .eq("id", batchA)
          .select("id"),
        "student update enrolled batch",
      );

      await assertBlocked(
        asSuspendedUser(suspendedTeacher.id)
          .from("batches")
          .insert({
            teacher_id: suspendedTeacher.id,
            name: `Suspended Insert ${suffix}`,
            subject: "Physics",
            join_code: makeJoinCode("SI"),
          })
          .select("id"),
        "suspended teacher insert batch",
      );
    });

    await assertStep("student can insert requested enrollment for self only", async () => {
      const newBatch = await createBatch(teacherB.id, "NB");
      const inserted = await assertAllowed(
        asStudent(studentA.id)
          .from("enrollments")
          .insert({
            student_id: studentA.id,
            batch_id: newBatch,
            status: "requested",
            requested_at: new Date().toISOString(),
          })
          .select("id, status"),
        "student insert own requested enrollment",
      );
      created.enrollments.push(inserted[0].id);

      await assertBlocked(
        asStudent(studentA.id)
          .from("enrollments")
          .insert({
            student_id: studentB.id,
            batch_id: newBatch,
            status: "requested",
            requested_at: new Date().toISOString(),
          })
          .select("id"),
        "student insert enrollment for another student",
      );

      await assertBlocked(
        asStudent(studentA.id)
          .from("enrollments")
          .insert({
            student_id: studentA.id,
            batch_id: archivedBatch,
            status: "requested",
            requested_at: new Date().toISOString(),
          })
          .select("id"),
        "student insert enrollment for archived batch",
      );

      await assertBlocked(
        asStudent(studentA.id)
          .from("enrollments")
          .insert({
            student_id: studentA.id,
            batch_id: newBatch,
            status: "active",
            requested_at: new Date().toISOString(),
          })
          .select("id"),
        "student insert non-requested enrollment",
      );
    });

    await assertStep("expired teacher can read own batch but cannot write batches", async () => {
      await assertAllowed(
        asExpiredTeacher(expiredTeacher.id)
          .from("batches")
          .select("id")
          .eq("id", expiredBatch),
        "expired teacher read own batch",
      );

      await assertBlocked(
        asExpiredTeacher(expiredTeacher.id)
          .from("batches")
          .insert({
            teacher_id: expiredTeacher.id,
            name: `Expired Insert ${suffix}`,
            subject: "Physics",
            join_code: makeJoinCode("EI"),
          })
          .select("id"),
        "expired teacher insert batch",
      );

      await assertBlocked(
        asExpiredTeacher(expiredTeacher.id)
          .from("batches")
          .update({ name: `Expired Update ${suffix}` })
          .eq("id", expiredBatch)
          .select("id"),
        "expired teacher update batch",
      );
    });

    await assertStep("direct enrollment update is blocked", async () => {
      await assertBlocked(
        asTeacher(teacherA.id)
          .from("enrollments")
          .update({ status: "active" })
          .eq("id", requestedEnrollment)
          .select("id"),
        "teacher direct enrollment update",
      );

      await assertBlocked(
        asStudent(studentA.id)
          .from("enrollments")
          .update({ status: "active" })
          .eq("id", requestedEnrollment)
          .select("id"),
        "student direct enrollment update",
      );

      await assertBlocked(
        asTeacher(teacherA.id)
          .from("enrollments")
          .delete()
          .eq("id", requestedEnrollment)
          .select("id"),
        "teacher direct enrollment delete",
      );

      await assertBlocked(
        asStudent(studentA.id)
          .from("enrollments")
          .delete()
          .eq("id", requestedEnrollment)
          .select("id"),
        "student direct enrollment delete",
      );

      await assertAllowed(
        asTeacher(teacherA.id)
          .from("enrollments")
          .select("id, status")
          .eq("id", requestedEnrollment),
        "requested enrollment survives blocked deletes",
        (data) => data.length === 1 && data[0].status === "requested",
      );
    });

    await assertStep("only owning teacher RPC flips requested enrollment active", async () => {
      await assertBlocked(
        asTeacher(teacherB.id).rpc("teacher_set_enrollment_status", {
          p_enrollment_id: requestedEnrollment,
          p_status: "active",
        }),
        "non-owning teacher enrollment RPC",
      );

      const accepted = expectData(
        await asTeacher(teacherA.id).rpc("teacher_set_enrollment_status", {
          p_enrollment_id: requestedEnrollment,
          p_status: "active",
        }),
        "owning teacher enrollment RPC",
      );

      if (accepted.status !== "active" || !accepted.joined_at || !accepted.last_activated_at) {
        throw new Error(`unexpected accepted enrollment ${JSON.stringify(accepted)}`);
      }

      const visible = rows(
        await asStudent(studentA.id).from("batches").select("id").eq("id", batchC),
        "student sees accepted batch",
      );
      if (visible.length !== 1) {
        throw new Error("accepted batch did not become visible to student");
      }

      await assertBlocked(
        asTeacher(teacherA.id).rpc("teacher_set_enrollment_status", {
          p_enrollment_id: requestedEnrollment,
          p_status: "active",
        }),
        "owning teacher re-answers active enrollment",
      );

      const rejected = expectData(
        await asTeacher(teacherA.id).rpc("teacher_set_enrollment_status", {
          p_enrollment_id: rejectedEnrollment,
          p_status: "rejected",
        }),
        "owning teacher reject enrollment RPC",
      );

      if (rejected.status !== "rejected" || !rejected.rejected_at || !rejected.responded_at) {
        throw new Error(`unexpected rejected enrollment ${JSON.stringify(rejected)}`);
      }

      const rejectedVisible = rows(
        await asStudent(studentA.id).from("batches").select("id").eq("id", rejectBatch),
        "student does not see rejected batch",
      );
      if (rejectedVisible.length !== 0) {
        throw new Error("rejected batch became visible to student");
      }

      await assertAllowed(
        asStudent(studentA.id)
          .from("enrollments")
          .select("id, status")
          .eq("id", rejectedEnrollment),
        "student still sees own rejected enrollment row",
        (data) => data.length === 1 && data[0].status === "rejected",
      );

      await assertBlocked(
        asTeacher(teacherA.id).rpc("teacher_set_enrollment_status", {
          p_enrollment_id: rejectedEnrollment,
          p_status: "active",
        }),
        "owning teacher re-answers rejected enrollment",
      );

      const invalidStatusBatch = await createBatch(teacherA.id, "IV");
      const invalidStatusEnrollment = await createEnrollment(studentA.id, invalidStatusBatch, "requested");
      await assertBlocked(
        asTeacher(teacherA.id).rpc("teacher_set_enrollment_status", {
          p_enrollment_id: invalidStatusEnrollment,
          p_status: "left",
        }),
        "owning teacher uses invalid enrollment RPC status",
      );

      await assertBlocked(
        asTeacher(teacherA.id).rpc("teacher_set_enrollment_status", {
          p_enrollment_id: invalidStatusEnrollment,
          p_status: null,
        }),
        "owning teacher uses null enrollment RPC status",
      );

      await assertBlocked(
        asTeacher(teacherA.id).rpc("teacher_set_enrollment_status", {
          p_enrollment_id: archivedEnrollment,
          p_status: "active",
        }),
        "owning teacher answers archived-batch enrollment RPC",
      );

      await assertBlocked(
        asExpiredTeacher(expiredTeacher.id).rpc("teacher_set_enrollment_status", {
          p_enrollment_id: expiredTeacherEnrollment,
          p_status: "active",
        }),
        "expired teacher answers enrollment RPC",
      );
    });

    await assertStep("deleted teacher role row removes normal teacher access", async () => {
      const orphanTeacher = await createTeacher("orphan-teacher", { plan: null });
      const { error } = await service
        .from("auth_user_roles")
        .delete()
        .eq("auth_user_id", orphanTeacher.authUserId);

      if (error) {
        throw new Error(`delete role for orphan teacher: ${error.message}`);
      }

      await assertBlocked(
        asTeacher(orphanTeacher.id).from("teachers").select("id"),
        "orphan teacher select own teacher row",
      );
    });

    await assertStep("dynamic suspension removes normal teacher access", async () => {
      const dynamicTeacher = await createTeacher("dynamic-suspended-teacher");
      const dynamicBatch = await createBatch(dynamicTeacher.id, "DS");
      await createEnrollment(studentA.id, dynamicBatch, "requested");

      await assertAllowed(
        asTeacher(dynamicTeacher.id).from("teachers").select("id").eq("id", dynamicTeacher.id),
        "dynamic teacher reads own row before suspension",
      );
      await assertAllowed(
        asTeacher(dynamicTeacher.id).from("batches").select("id").eq("id", dynamicBatch),
        "dynamic teacher reads own batch before suspension",
      );

      const { error } = await service
        .from("teachers")
        .update({ account_status: "suspended" })
        .eq("id", dynamicTeacher.id);

      if (error) {
        throw new Error(`suspend dynamic teacher: ${error.message}`);
      }

      for (const table of ["auth_user_roles", "teachers", "batches", "enrollments"]) {
        await assertBlocked(asTeacher(dynamicTeacher.id).from(table).select(idSelect(table)), `dynamic suspended teacher select ${table}`);
      }
    });

    await assertStep("anonymous user cannot read scoped tables", async () => {
      for (const table of ["auth_user_roles", "teachers", "students", "admin_users", "batches", "enrollments"]) {
        await assertBlocked(asAnonymous().from(table).select(idSelect(table)), `anonymous select ${table}`);
      }
    });

    console.log("Block 10 RLS test passed.");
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
