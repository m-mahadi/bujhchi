import { randomUUID } from "node:crypto";
import process from "node:process";

import { createClient } from "@supabase/supabase-js";

import {
  seedAssignment,
  seedBatch,
  seedDelivery,
  seedEnrollment,
  seedStudent,
  seedSubmission,
  seedTeacher,
  seedTeacherPlanPeriod,
} from "../seeds";
import type { Database } from "../src/types";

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

const service = createClient<Database>(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function authenticatedClient(accessToken: string) {
  return createClient<Database>(SUPABASE_URL, ANON_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}

function expectRows<T>(
  result: { data: T[] | null; error: { message: string } | null },
  label: string,
): T[] {
  if (result.error) {
    throw new Error(`${label}: ${result.error.message}`);
  }

  return result.data ?? [];
}

function expectOne<T>(
  result: { data: T | null; error: { message: string } | null },
  label: string,
): T {
  if (result.error) {
    throw new Error(`${label}: ${result.error.message}`);
  }

  if (!result.data) {
    throw new Error(`${label}: no data returned`);
  }

  return result.data;
}

async function assertStep(label: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
    console.log(`PASS ${label}`);
  } catch (error) {
    throw new Error(`${label}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function main(): Promise<void> {
  console.log("Block 12 seed smoke test");

  await assertStep("seedTeacher returns an authenticated teacher", async () => {
    const { teacher, authToken } = await seedTeacher();
    const rows = expectRows(
      await authenticatedClient(authToken)
        .from("teachers")
        .select("id, auth_user_id")
        .eq("id", teacher.id),
      "select own teacher",
    );

    if (rows.length !== 1 || rows[0]?.auth_user_id !== teacher.auth_user_id) {
      throw new Error(`unexpected teacher rows ${JSON.stringify(rows)}`);
    }
  });

  await assertStep("seedStudent returns an authenticated student", async () => {
    const { student, authToken } = await seedStudent();
    const rows = expectRows(
      await authenticatedClient(authToken)
        .from("students")
        .select("id, auth_user_id")
        .eq("id", student.id),
      "select own student",
    );

    if (rows.length !== 1 || rows[0]?.auth_user_id !== student.auth_user_id) {
      throw new Error(`unexpected student rows ${JSON.stringify(rows)}`);
    }
  });

  await assertStep("parallel auth seeds generate unique profiles", async () => {
    const [teachers, students] = await Promise.all([
      Promise.all(Array.from({ length: 10 }, () => seedTeacher())),
      Promise.all(Array.from({ length: 10 }, () => seedStudent())),
    ]);
    const teacherIds = new Set(teachers.map(({ teacher }) => teacher.id));
    const studentIds = new Set(students.map(({ student }) => student.id));

    if (teacherIds.size !== 10 || studentIds.size !== 10) {
      throw new Error("parallel seed helpers returned duplicate profile ids");
    }
  });

  await assertStep("seedBatch generates valid unique join codes", async () => {
    const { teacher } = await seedTeacher();
    const batches = await Promise.all(Array.from({ length: 5 }, () => seedBatch(teacher.id)));
    const joinCodes = batches.map((batch) => batch.join_code);

    if (new Set(joinCodes).size !== joinCodes.length) {
      throw new Error(`duplicate join codes ${JSON.stringify(joinCodes)}`);
    }

    for (const joinCode of joinCodes) {
      if (!/^[BCDFGHJKMNPQRSTVWXYZ23456789]{10}$/.test(joinCode)) {
        throw new Error(`invalid join code ${joinCode}`);
      }
    }
  });

  await assertStep("full classroom-to-submission fixture chain is internally consistent", async () => {
    const { teacher, authToken: teacherToken } = await seedTeacher();
    const { student } = await seedStudent();
    const batch = await seedBatch(teacher.id);
    const plan = await seedTeacherPlanPeriod(teacher.id);
    const enrollment = await seedEnrollment(batch.id, student.id);
    const assignment = await seedAssignment(teacher.id);
    const delivery = await seedDelivery(assignment.id, batch.id);
    const submission = await seedSubmission(delivery.id, student.id);

    if (enrollment.status !== "active" || submission.status !== "submitted") {
      throw new Error("seeded chain did not create active/submitted rows");
    }

    const teacherVisibleSubmissions = expectRows(
      await authenticatedClient(teacherToken)
        .from("submissions")
        .select("id")
        .eq("id", submission.id),
      "teacher select seeded submission through RLS",
    );

    if (teacherVisibleSubmissions.length !== 1) {
      throw new Error("seedTeacherPlanPeriod did not unlock teacher submission RLS");
    }

    const creditLots = expectRows(
      await service
        .from("credit_lots")
        .select("teacher_id, origin, granted_amount, remaining_amount, teacher_plan_period_id, status")
        .eq("teacher_plan_period_id", plan.id),
      "select seeded credit lots",
    );
    const creditLot = creditLots[0];

    if (
      creditLots.length !== 1 ||
      !creditLot ||
      creditLot.teacher_id !== teacher.id ||
      creditLot.origin !== "included" ||
      creditLot.granted_amount !== plan.included_credits_granted ||
      creditLot.remaining_amount !== plan.included_credits_granted ||
      creditLot.status !== "active"
    ) {
      throw new Error(`seedTeacherPlanPeriod credit lot drift ${JSON.stringify(creditLots)}`);
    }

    const teacherVisibleCreditLots = expectRows(
      await authenticatedClient(teacherToken)
        .from("credit_lots")
        .select("teacher_plan_period_id")
        .eq("teacher_plan_period_id", plan.id),
      "teacher select seeded credit lot through RLS",
    );

    if (teacherVisibleCreditLots.length !== 1) {
      throw new Error("seedTeacherPlanPeriod did not create teacher-visible included credits");
    }

    const gradingSnapshots = expectRows(
      await service
        .from("delivery_grading_snapshot")
        .select("assignment_delivery_id, schema_version, per_question")
        .eq("assignment_delivery_id", delivery.id),
      "select seeded delivery grading snapshot",
    );
    const gradingSnapshot = gradingSnapshots[0];
    const perQuestion = gradingSnapshot?.per_question;

    if (
      gradingSnapshots.length !== 1 ||
      !gradingSnapshot ||
      gradingSnapshot.schema_version !== 1 ||
      !Array.isArray(perQuestion) ||
      perQuestion.length === 0
    ) {
      throw new Error(`seedDelivery grading snapshot drift ${JSON.stringify(gradingSnapshots)}`);
    }

    const firstSnapshotQuestion = perQuestion[0];
    if (
      typeof firstSnapshotQuestion !== "object" ||
      firstSnapshotQuestion === null ||
      Array.isArray(firstSnapshotQuestion) ||
      typeof (firstSnapshotQuestion as Record<string, unknown>).question_number !== "string" ||
      typeof (firstSnapshotQuestion as Record<string, unknown>).mark_scheme_text !== "string"
    ) {
      throw new Error(`invalid grading snapshot question ${JSON.stringify(firstSnapshotQuestion)}`);
    }

    const answers = expectRows(
      await service
        .from("submission_answers")
        .select("id, teacher_id, batch_id, student_id")
        .eq("submission_id", submission.id),
      "select seeded answers",
    );

    if (answers.length === 0) {
      throw new Error("seedSubmission did not create submission_answers");
    }

    for (const answer of answers) {
      if (
        answer.teacher_id !== teacher.id ||
        answer.batch_id !== batch.id ||
        answer.student_id !== student.id
      ) {
        throw new Error(`answer owner drift ${JSON.stringify(answer)}`);
      }
    }

    const uploads = expectRows(
      await service
        .from("answer_uploads")
        .select("id, submission_answer_id, teacher_id, batch_id, student_id")
        .in("submission_answer_id", answers.map((answer) => answer.id)),
      "select seeded uploads",
    );

    if (uploads.length !== answers.length) {
      throw new Error(`expected one upload per answer, got ${uploads.length}`);
    }

    const images = expectRows(
      await service
        .from("answer_upload_images")
        .select("answer_upload_id, storage_path, sha256, teacher_id, batch_id, student_id")
        .in("answer_upload_id", uploads.map((upload) => upload.id)),
      "select seeded images",
    );

    if (images.length !== uploads.length) {
      throw new Error(`expected one image per upload, got ${images.length}`);
    }

    for (const image of images) {
      if (
        image.teacher_id !== teacher.id ||
        image.batch_id !== batch.id ||
        image.student_id !== student.id ||
        !image.storage_path.includes(submission.assignment_delivery_id) ||
        !image.sha256
      ) {
        throw new Error(`image owner/path drift ${JSON.stringify(image)}`);
      }
    }
  });

  await assertStep("seed helpers fail without valid parent ids", async () => {
    const { error } = await service.from("batches").insert({
      teacher_id: randomUUID(),
      name: "Invalid seed smoke batch",
      subject: "Physics",
      join_code: "BCDFGHJKMN",
    });

    if (!error) {
      throw new Error("expected invalid teacher FK to fail");
    }
  });

  console.log("Block 12 seed smoke test passed.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
