import type { Json } from "@bujhchi/db";
import { grading } from "@bujhchi/domain";

import { NotifyDbError, notifyRecipient, type NotifyRecipient } from "./notify.js";
import { createFakePushSender, type PushSender } from "./push-sender.js";
import {
  CLASS_DIAGNOSIS_MODEL_ID,
  CLASS_DIAGNOSIS_PROMPT_VERSION,
  type NotificationWorkerDeps,
  type NotificationWorkerResult,
} from "./types.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

type CompletedEvent = { kind: "completed"; run_id: string; delivery_id: string };
type HeldEvent = { kind: "held"; run_id: string; delivery_id: string };
type ParsedEvent = CompletedEvent | HeldEvent | null;

/**
 * Discriminates notification_events messages:
 * - `event_type: "run_held"` with run_id + delivery_id → held path.
 * - no event_type (or `event_type: "run_completed"`) with run_id + delivery_id
 *   → completed path (back-compat with Block 28's emit).
 * - anything else → ignored (acked).
 */
function parseEvent(message: unknown): ParsedEvent {
  if (!message || typeof message !== "object") {
    return null;
  }
  const candidate = message as Record<string, unknown>;
  if (!isUuid(candidate.run_id) || !isUuid(candidate.delivery_id)) {
    return null;
  }
  const eventType = candidate.event_type;
  if (eventType === "run_held") {
    return { kind: "held", run_id: candidate.run_id, delivery_id: candidate.delivery_id };
  }
  if (eventType === undefined || eventType === "run_completed") {
    return { kind: "completed", run_id: candidate.run_id, delivery_id: candidate.delivery_id };
  }
  return null;
}

function transient(message: string, deliveryId?: string): NotificationWorkerResult {
  return {
    kind: "failure",
    code: "TRANSIENT_DB_ERROR",
    retryable: true,
    ...(deliveryId ? { delivery_id: deliveryId } : {}),
    message,
  };
}

function toTags(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((tag): tag is string => typeof tag === "string");
}

/**
 * Runs the fanout for a resolved set of recipients. Returns the count of newly
 * inserted notification rows. A NotifyDbError surfaces as a retryable transient
 * failure (carries the supplied delivery id); push-send failures are swallowed
 * inside notifyRecipient.
 */
async function fanout(
  deps: NotificationWorkerDeps,
  pushSender: PushSender,
  recipients: NotifyRecipient[],
  deliveryId: string,
): Promise<{ created: number } | NotificationWorkerResult> {
  let created = 0;
  for (const recipient of recipients) {
    try {
      const inserted = await notifyRecipient(deps.supabase, pushSender, recipient);
      if (inserted) {
        created += 1;
      }
    } catch (error) {
      if (error instanceof NotifyDbError) {
        return transient(error.message, deliveryId);
      }
      throw error;
    }
  }
  return { created };
}

async function resolveTeacherAuthId(
  deps: NotificationWorkerDeps,
  teacherId: string,
): Promise<{ authUserId: string | null } | { error: string }> {
  const teacher = await deps.supabase
    .from("teachers")
    .select("auth_user_id")
    .eq("id", teacherId)
    .maybeSingle();
  if (teacher.error) {
    return { error: teacher.error.message };
  }
  return { authUserId: teacher.data?.auth_user_id ?? null };
}

async function handleCompleted(
  deps: NotificationWorkerDeps,
  pushSender: PushSender,
  event: CompletedEvent,
): Promise<NotificationWorkerResult> {
  const { supabase } = deps;
  const deliveryId = event.delivery_id;

  const delivery = await supabase
    .from("assignment_deliveries")
    .select("id, teacher_id, class_diagnosis_generated_at")
    .eq("id", deliveryId)
    .maybeSingle();
  if (delivery.error) {
    return transient(delivery.error.message, deliveryId);
  }
  if (!delivery.data) {
    return { kind: "success", outcome: "delivery_not_found", delivery_id: deliveryId };
  }

  // Generate the class diagnosis at most once. On redelivery this is a no-op,
  // but we still fall through to the push fanout (its own idempotency guard
  // prevents double-push) so a partial fanout completes on redelivery.
  let diagnosisGenerated = false;
  if (!delivery.data.class_diagnosis_generated_at) {
    const generated = await generateClassDiagnosis(deps, deliveryId);
    if ("kind" in generated) {
      return generated;
    }
    diagnosisGenerated = generated.generated;
  }

  // --- Push fanout: teacher + each submitting student ----------------------
  const recipients: NotifyRecipient[] = [];

  const teacherResolved = await resolveTeacherAuthId(deps, delivery.data.teacher_id);
  if ("error" in teacherResolved) {
    return transient(teacherResolved.error, deliveryId);
  }
  if (teacherResolved.authUserId) {
    recipients.push({
      user_id: teacherResolved.authUserId,
      user_type: "teacher",
      type: "batch_results_ready",
      title: "Results ready",
      entity_type: "assignment_delivery",
      entity_id: deliveryId,
      metadata: {
        type: "batch_results_ready",
        target_table: "assignment_deliveries",
        target_id: deliveryId,
      },
    });
  }

  const submissions = await supabase
    .from("submissions")
    .select("id, student_id")
    .eq("assignment_delivery_id", deliveryId);
  if (submissions.error) {
    return transient(submissions.error.message, deliveryId);
  }
  const submissionRows = submissions.data ?? [];
  const studentIds = [...new Set(submissionRows.map((row) => row.student_id))];

  const studentAuthById = new Map<string, string>();
  if (studentIds.length > 0) {
    const students = await supabase
      .from("students")
      .select("id, auth_user_id")
      .in("id", studentIds);
    if (students.error) {
      return transient(students.error.message, deliveryId);
    }
    for (const student of students.data ?? []) {
      if (student.auth_user_id) {
        studentAuthById.set(student.id, student.auth_user_id);
      }
    }
  }

  for (const submission of submissionRows) {
    const authUserId = studentAuthById.get(submission.student_id);
    if (!authUserId) {
      continue;
    }
    recipients.push({
      user_id: authUserId,
      user_type: "student",
      type: "assignment_feedback_ready",
      title: "Assignment feedback ready",
      entity_type: "submission",
      entity_id: submission.id,
      metadata: {
        type: "assignment_feedback_ready",
        target_table: "submissions",
        target_id: submission.id,
      },
    });
  }

  const result = await fanout(deps, pushSender, recipients, deliveryId);
  if ("kind" in result) {
    return result;
  }

  return {
    kind: "success",
    outcome: "completed_fanout_done",
    delivery_id: deliveryId,
    notifications_created: result.created,
    diagnosis_generated: diagnosisGenerated,
  };
}

async function handleHeld(
  deps: NotificationWorkerDeps,
  pushSender: PushSender,
  event: HeldEvent,
): Promise<NotificationWorkerResult> {
  const { supabase } = deps;
  const deliveryId = event.delivery_id;

  const delivery = await supabase
    .from("assignment_deliveries")
    .select("id, teacher_id")
    .eq("id", deliveryId)
    .maybeSingle();
  if (delivery.error) {
    return transient(delivery.error.message, deliveryId);
  }
  if (!delivery.data) {
    return { kind: "success", outcome: "delivery_not_found", delivery_id: deliveryId };
  }

  const teacherResolved = await resolveTeacherAuthId(deps, delivery.data.teacher_id);
  if ("error" in teacherResolved) {
    return transient(teacherResolved.error, deliveryId);
  }

  const recipients: NotifyRecipient[] = [];
  if (teacherResolved.authUserId) {
    recipients.push({
      user_id: teacherResolved.authUserId,
      user_type: "teacher",
      type: "batch_held",
      title: "Batch on hold",
      entity_type: "assignment_delivery",
      entity_id: deliveryId,
      metadata: {
        type: "batch_held",
        target_table: "batch_processing_runs",
        target_id: event.run_id,
        secondary_target_id: deliveryId,
      },
    });
  }

  const result = await fanout(deps, pushSender, recipients, deliveryId);
  if ("kind" in result) {
    return result;
  }

  return {
    kind: "success",
    outcome: "held_fanout_done",
    delivery_id: deliveryId,
    notifications_created: result.created,
  };
}

/**
 * Generates and persists the class diagnosis snapshot once. Returns a failure
 * result on a transient DB error, or `{ generated }` where `generated` is true
 * when this call wrote the snapshot and false when a racing write already
 * produced it (both fine — the caller still fans out).
 */
async function generateClassDiagnosis(
  deps: NotificationWorkerDeps,
  deliveryId: string,
): Promise<{ generated: boolean } | NotificationWorkerResult> {
  const { supabase } = deps;

  const submissions = await supabase
    .from("submissions")
    .select("id, student_id, status")
    .eq("assignment_delivery_id", deliveryId);
  if (submissions.error) {
    return transient(submissions.error.message, deliveryId);
  }
  const submissionRows = submissions.data ?? [];
  const submissionIds = submissionRows.map((row) => row.id);
  const studentIds = [...new Set(submissionRows.map((row) => row.student_id))];

  const [answers, students] = await Promise.all([
    submissionIds.length > 0
      ? supabase
          .from("submission_answers")
          .select("id, student_id, status, awarded_marks, max_marks")
          .in("submission_id", submissionIds)
      : Promise.resolve({ data: [], error: null }),
    studentIds.length > 0
      ? supabase.from("students").select("id, full_name").in("id", studentIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (answers.error) {
    return transient(answers.error.message, deliveryId);
  }
  if (students.error) {
    return transient(students.error.message, deliveryId);
  }

  const answerRows = answers.data ?? [];
  const answerIds = answerRows.map((row) => row.id);

  const uploads =
    answerIds.length > 0
      ? await supabase
          .from("answer_uploads")
          .select("id, submission_answer_id")
          .in("submission_answer_id", answerIds)
          .eq("is_current", true)
      : { data: [], error: null };
  if (uploads.error) {
    return transient(uploads.error.message, deliveryId);
  }
  const uploadRows = uploads.data ?? [];
  const uploadByAnswer = new Map<string, string>();
  for (const row of uploadRows) {
    uploadByAnswer.set(row.submission_answer_id, row.id);
  }

  const uploadIds = uploadRows.map((row) => row.id);
  const grades =
    uploadIds.length > 0
      ? await supabase
          .from("grade_results")
          .select("answer_upload_id, tags")
          .in("answer_upload_id", uploadIds)
      : { data: [], error: null };
  if (grades.error) {
    return transient(grades.error.message, deliveryId);
  }
  const tagsByUpload = new Map<string, string[]>();
  for (const row of grades.data ?? []) {
    tagsByUpload.set(row.answer_upload_id, toTags(row.tags));
  }

  const nameById = new Map<string, string>();
  for (const student of students.data ?? []) {
    nameById.set(student.id, student.full_name);
  }

  const diagnosisStudents: grading.DiagnosisStudentInput[] = submissionRows.map((row) => ({
    student_id: row.student_id,
    student_name: nameById.get(row.student_id) ?? "Unknown student",
    submission_status: row.status,
  }));

  const diagnosisAnswers: grading.DiagnosisAnswerInput[] = answerRows.map((row) => {
    const uploadId = uploadByAnswer.get(row.id);
    return {
      student_id: row.student_id,
      status: row.status,
      awarded_marks: row.awarded_marks ?? 0,
      max_marks: row.max_marks,
      tags: uploadId ? (tagsByUpload.get(uploadId) ?? []) : [],
    };
  });

  const generatedAt = (deps.now?.() ?? new Date()).toISOString();
  const input: grading.ClassDiagnosisInput = {
    delivery_id: deliveryId,
    generated_at: generatedAt,
    students: diagnosisStudents,
    answers: diagnosisAnswers,
  };

  const snapshot = grading.generateClassDiagnosis(input);

  // Persist once: the `is null` guard makes a concurrent/redelivered write a
  // no-op rather than overwriting an existing snapshot.
  const persisted = await supabase
    .from("assignment_deliveries")
    .update({
      class_diagnosis_snapshot: snapshot as unknown as Json,
      class_diagnosis_generated_at: generatedAt,
      class_diagnosis_model_id: CLASS_DIAGNOSIS_MODEL_ID,
      class_diagnosis_prompt_version: CLASS_DIAGNOSIS_PROMPT_VERSION,
    })
    .eq("id", deliveryId)
    .is("class_diagnosis_generated_at", null)
    .select("id");
  if (persisted.error) {
    return transient(persisted.error.message, deliveryId);
  }

  // generated=false means a racing/redelivered write already produced it.
  return { generated: (persisted.data ?? []).length > 0 };
}

export async function handleNotificationEvent(
  deps: NotificationWorkerDeps,
  message: unknown,
): Promise<NotificationWorkerResult> {
  const event = parseEvent(message);
  if (!event) {
    return { kind: "success", outcome: "ignored_non_run_event" };
  }

  const pushSender = deps.pushSender ?? createFakePushSender();

  if (event.kind === "held") {
    return handleHeld(deps, pushSender, event);
  }
  return handleCompleted(deps, pushSender, event);
}

export function isFailure(
  result: NotificationWorkerResult,
): result is Extract<NotificationWorkerResult, { kind: "failure" }> {
  return result.kind === "failure";
}
