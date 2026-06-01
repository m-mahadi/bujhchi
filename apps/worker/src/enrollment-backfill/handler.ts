import { randomUUID } from "node:crypto";

import type { EnrollmentActivatedEvent } from "@bujhchi/types";

import type { ServiceClient } from "../lib/supabase.js";
import { asWorkerRpcClient } from "../lib/rpc.js";
import type { ProcessMessageFailure, ProcessMessageResult } from "./types.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

function parseEnrollmentEvent(message: unknown): EnrollmentActivatedEvent | null {
  if (!message || typeof message !== "object") {
    return null;
  }

  const candidate = message as Partial<EnrollmentActivatedEvent>;
  if (!isUuid(candidate.enrollment_id)) {
    return null;
  }

  return {
    enrollment_id: candidate.enrollment_id,
    student_id: typeof candidate.student_id === "string" ? candidate.student_id : "",
    batch_id: typeof candidate.batch_id === "string" ? candidate.batch_id : "",
    activated_at:
      typeof candidate.activated_at === "string" ? candidate.activated_at : "",
  };
}

function classifyRpcError(error: { message: string; code?: string }): ProcessMessageResult {
  if (
    error.message.includes("BACKFILL_SNAPSHOT_MISMATCH") ||
    error.code === "23514"
  ) {
    return {
      kind: "failure",
      code: "BACKFILL_SNAPSHOT_MISMATCH",
      retryable: true,
    };
  }

  return {
    kind: "failure",
    code: "TRANSIENT_DB_ERROR",
    retryable: true,
  };
}

export async function processMessage(
  client: ServiceClient,
  message: unknown,
  correlationId: string = randomUUID(),
): Promise<ProcessMessageResult> {
  void correlationId;

  const event = parseEnrollmentEvent(message);
  if (!event) {
    return {
      kind: "failure",
      code: "MALFORMED_EVENT",
      retryable: false,
    };
  }

  const { data, error } = await asWorkerRpcClient(client).rpc(
    "backfill_enrollment_submissions",
    {
      p_enrollment_id: event.enrollment_id,
    },
  );

  if (error) {
    return {
      ...classifyRpcError(error),
      enrollment_id: event.enrollment_id,
    };
  }

  const row = (data ?? [])[0];
  if (!row) {
    return {
      kind: "failure",
      code: "TRANSIENT_DB_ERROR",
      retryable: true,
      enrollment_id: event.enrollment_id,
    };
  }

  return {
    kind: "success",
    enrollment_id: event.enrollment_id,
    outcome: row.outcome,
    deliveries_considered: row.deliveries_considered,
    submissions_created: row.submissions_created,
    submissions_existing: row.submissions_existing,
    answers_created: row.answers_created,
  };
}

export function isFailure(result: ProcessMessageResult): result is ProcessMessageFailure {
  return result.kind === "failure";
}

export function shouldAckSuccess(result: ProcessMessageResult): boolean {
  return !isFailure(result);
}

export function shouldDeadLetter(
  result: ProcessMessageResult,
  readCt: number,
  maxReadCt: number,
): boolean {
  if (!isFailure(result)) {
    return false;
  }

  if (
    result.code !== "MALFORMED_EVENT" &&
    result.code !== "BACKFILL_SNAPSHOT_MISMATCH"
  ) {
    return false;
  }

  return readCt >= maxReadCt;
}
