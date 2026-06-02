import type { Json } from "@bujhchi/db";
import { grading } from "@bujhchi/domain";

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

type RunCompletedMessage = { run_id: string; delivery_id: string };

/**
 * A RunCompletedEvent is the only notification_events message Block 30 acts on.
 * Block 38 will extend this worker to handle other event types; anything that
 * doesn't look like a run-completed event is ignored (acked) here.
 */
function parseRunCompleted(message: unknown): RunCompletedMessage | null {
  if (!message || typeof message !== "object") {
    return null;
  }
  const candidate = message as Record<string, unknown>;
  if (!isUuid(candidate.run_id) || !isUuid(candidate.delivery_id)) {
    return null;
  }
  return { run_id: candidate.run_id, delivery_id: candidate.delivery_id };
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

export async function handleNotificationEvent(
  deps: NotificationWorkerDeps,
  message: unknown,
): Promise<NotificationWorkerResult> {
  const event = parseRunCompleted(message);
  if (!event) {
    return { kind: "success", outcome: "ignored_non_run_event" };
  }

  const { supabase } = deps;
  const deliveryId = event.delivery_id;

  const delivery = await supabase
    .from("assignment_deliveries")
    .select("id, class_diagnosis_generated_at")
    .eq("id", deliveryId)
    .maybeSingle();
  if (delivery.error) {
    return transient(delivery.error.message, deliveryId);
  }
  if (!delivery.data) {
    return { kind: "success", outcome: "delivery_not_found", delivery_id: deliveryId };
  }
  if (delivery.data.class_diagnosis_generated_at) {
    // Generated once; never auto-invalidated (idempotent on redelivery).
    return { kind: "success", outcome: "already_generated", delivery_id: deliveryId };
  }

  // --- Load the grading data for this delivery -----------------------------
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

  // Weak-point tags live only on grade_results, reached via the current upload.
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
  if ((persisted.data ?? []).length === 0) {
    // A racing write already generated it.
    return { kind: "success", outcome: "already_generated", delivery_id: deliveryId };
  }

  return { kind: "success", outcome: "generated", delivery_id: deliveryId };
}

export function isFailure(
  result: NotificationWorkerResult,
): result is Extract<NotificationWorkerResult, { kind: "failure" }> {
  return result.kind === "failure";
}
