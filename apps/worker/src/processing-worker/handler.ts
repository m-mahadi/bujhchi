import { randomUUID } from "node:crypto";

import type { CreditCheckResult } from "@bujhchi/types";

import { asWorkerRpcClient } from "../lib/rpc.js";
import type { ServiceClient } from "../lib/supabase.js";
import {
  DELIVERY_CLOSE_GRACE_MS,
  type ParsedDeliveryClosedEvent,
  type ProcessingWorkerDeps,
  type ProcessingWorkerFailure,
  type ProcessingWorkerResult,
  type ProcessingWorkerSuccess,
} from "./types.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const CREDIT_OUTCOMES = new Set<CreditCheckResult>([
  "ok",
  "inactive_plan",
  "insufficient",
]);

class DeliveryNotFoundError extends Error {
  constructor(deliveryId: string) {
    super(`DELIVERY_NOT_FOUND: ${deliveryId}`);
  }
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

function parseDeliveryClosedEvent(message: unknown): ParsedDeliveryClosedEvent | null {
  if (!message || typeof message !== "object") {
    return null;
  }

  const candidate = message as Partial<ParsedDeliveryClosedEvent>;
  const eventType = candidate.event_type;
  if (
    eventType !== undefined &&
    eventType !== "delivery_closed" &&
    eventType !== "delivery.closed"
  ) {
    return null;
  }

  if (!isUuid(candidate.delivery_id) || !isUuid(candidate.teacher_id)) {
    return null;
  }

  if (
    typeof candidate.closed_at !== "string" ||
    Number.isNaN(Date.parse(candidate.closed_at))
  ) {
    return null;
  }

  return {
    event_type: eventType,
    delivery_id: candidate.delivery_id,
    teacher_id: candidate.teacher_id,
    closed_at: candidate.closed_at,
  };
}

function failure(
  code: ProcessingWorkerFailure["code"],
  retryable: boolean,
  deliveryId?: string,
  message?: string,
): ProcessingWorkerFailure {
  return {
    kind: "failure",
    code,
    retryable,
    ...(deliveryId ? { delivery_id: deliveryId } : {}),
    ...(message ? { message } : {}),
  };
}

function isGraceWindowActive(
  event: ParsedDeliveryClosedEvent,
  now: Date,
): boolean {
  return Date.parse(event.closed_at) + DELIVERY_CLOSE_GRACE_MS > now.getTime();
}

async function loadDeliveryProcessingInput(
  client: ServiceClient,
  deliveryId: string,
): Promise<{ teacherId: string; uploadedAnswerCount: number }> {
  const delivery = await client
    .from("assignment_deliveries")
    .select("id, teacher_id")
    .eq("id", deliveryId)
    .maybeSingle();

  if (delivery.error) {
    throw delivery.error;
  }

  if (!delivery.data) {
    throw new DeliveryNotFoundError(deliveryId);
  }

  const submissions = await client
    .from("submissions")
    .select("id")
    .eq("assignment_delivery_id", deliveryId)
    .eq("status", "submitted");

  if (submissions.error) {
    throw submissions.error;
  }

  const submissionIds = (submissions.data ?? []).map((submission) => submission.id);
  if (submissionIds.length === 0) {
    return {
      teacherId: delivery.data.teacher_id,
      uploadedAnswerCount: 0,
    };
  }

  const answers = await client
    .from("submission_answers")
    .select("id, answer_uploads!inner(id)", { count: "exact", head: true })
    .in("submission_id", submissionIds)
    .eq("status", "uploaded")
    .eq("answer_uploads.is_current", true)
    .not("answer_uploads.uploaded_at", "is", null);

  if (answers.error) {
    throw answers.error;
  }

  return {
    teacherId: delivery.data.teacher_id,
    uploadedAnswerCount: answers.count ?? 0,
  };
}

function classifyStartRunError(
  error: { message: string; code?: string },
  deliveryId: string,
): ProcessingWorkerFailure {
  if (error.code === "P2703" || error.message.includes("DELIVERY_GRACE_WINDOW_ACTIVE")) {
    return failure("DELIVERY_GRACE_WINDOW_ACTIVE", true, deliveryId, error.message);
  }

  if (error.code === "P2701" || error.message.includes("DELIVERY_NOT_FOUND")) {
    return failure("DELIVERY_NOT_FOUND", false, deliveryId, error.message);
  }

  if (error.code === "P2702" || error.message.includes("DELIVERY_NOT_CLOSED")) {
    return failure("DELIVERY_NOT_CLOSED", false, deliveryId, error.message);
  }

  if (error.code === "P2704" || error.message.includes("INVALID_CREDIT_OUTCOME")) {
    return failure("INVALID_CREDIT_OUTCOME", false, deliveryId, error.message);
  }

  return failure("START_PROCESSING_RUN_FAILED", true, deliveryId, error.message);
}

function successFromRpcRow(
  deliveryId: string,
  row: {
    run_id: string;
    run_status: string;
    delivery_status: string;
    submitted_answer_count: number;
    required_credit_count: number;
    jobs_enqueued: number;
    created: boolean;
  },
): ProcessingWorkerSuccess {
  let outcome: ProcessingWorkerSuccess["outcome"] = "processing_run_existing";
  if (row.created && row.run_status === "processing") {
    outcome = "processing_run_created";
  } else if (row.created && row.run_status === "completed") {
    outcome = "processing_run_completed";
  } else if (row.created && row.run_status.startsWith("held_")) {
    outcome = "processing_run_held";
  }

  return {
    kind: "success",
    outcome,
    delivery_id: deliveryId,
    run_id: row.run_id,
    run_status: row.run_status,
    delivery_status: row.delivery_status,
    submitted_answer_count: row.submitted_answer_count,
    required_credit_count: row.required_credit_count,
    jobs_enqueued: row.jobs_enqueued,
    created: row.created,
  };
}

export async function handleDeliveryClosedEvent(
  deps: ProcessingWorkerDeps,
  event: unknown,
  correlationId: string = randomUUID(),
): Promise<ProcessingWorkerResult> {
  const parsed = parseDeliveryClosedEvent(event);
  if (!parsed) {
    return failure("MALFORMED_EVENT", false);
  }

  const now = deps.now?.() ?? new Date();
  if (isGraceWindowActive(parsed, now)) {
    return failure("DELIVERY_GRACE_WINDOW_ACTIVE", true, parsed.delivery_id);
  }

  let input: { teacherId: string; uploadedAnswerCount: number };
  try {
    input = await loadDeliveryProcessingInput(deps.supabase, parsed.delivery_id);
  } catch (error) {
    if (error instanceof DeliveryNotFoundError) {
      return failure("DELIVERY_NOT_FOUND", false, parsed.delivery_id, error.message);
    }

    return failure(
      "TRANSIENT_DB_ERROR",
      true,
      parsed.delivery_id,
      error instanceof Error ? error.message : String(error),
    );
  }

  let creditOutcome: CreditCheckResult;
  try {
    creditOutcome = await deps.creditChecker(input.teacherId, input.uploadedAnswerCount);
  } catch (error) {
    return failure(
      "CREDIT_CHECK_UNAVAILABLE",
      true,
      parsed.delivery_id,
      error instanceof Error ? error.message : String(error),
    );
  }

  if (!CREDIT_OUTCOMES.has(creditOutcome)) {
    return failure("INVALID_CREDIT_OUTCOME", false, parsed.delivery_id);
  }

  const { data, error } = await asWorkerRpcClient(deps.supabase).rpc(
    "start_batch_processing_run",
    {
      p_assignment_delivery_id: parsed.delivery_id,
      p_credit_outcome: creditOutcome,
      p_correlation_id: correlationId,
      p_credit_spend_per_answer: 0,
      p_credit_lot_id: null,
    },
  );

  if (error) {
    return classifyStartRunError(error, parsed.delivery_id);
  }

  const row = (data ?? [])[0];
  if (!row) {
    return failure("TRANSIENT_DB_ERROR", true, parsed.delivery_id, "start RPC returned no rows");
  }

  return successFromRpcRow(parsed.delivery_id, row);
}

export function isFailure(
  result: ProcessingWorkerResult,
): result is ProcessingWorkerFailure {
  return result.kind === "failure";
}

export function shouldAck(result: ProcessingWorkerResult): boolean {
  return result.kind === "success" || (isFailure(result) && !result.retryable);
}

export function shouldDeadLetter(
  result: ProcessingWorkerResult,
  readCt: number,
  maxReadCt: number,
): boolean {
  if (!isFailure(result) || !result.retryable) {
    return false;
  }

  if (result.code === "DELIVERY_GRACE_WINDOW_ACTIVE") {
    return false;
  }

  return readCt >= maxReadCt;
}
