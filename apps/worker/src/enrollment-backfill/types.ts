import type { EnrollmentActivatedEvent } from "@bujhchi/types";

export const ENROLLMENT_EVENTS_QUEUE = "enrollment_events";
export const VT = 60;
export const MAX_READ_CT = 5;
export const MAX_MESSAGES_PER_RUN = 1000;

export interface BackfillResult {
  kind: "success";
  enrollment_id: string;
  outcome: string;
  deliveries_considered: number;
  submissions_created: number;
  submissions_existing: number;
  answers_created: number;
}

export interface ProcessMessageFailure {
  kind: "failure";
  code:
    | "MALFORMED_EVENT"
    | "BACKFILL_SNAPSHOT_MISMATCH"
    | "TRANSIENT_DB_ERROR";
  retryable: boolean;
  enrollment_id?: string;
}

export type ProcessMessageResult = BackfillResult | ProcessMessageFailure;

export interface QueueMessage {
  msg_id: number;
  read_ct: number;
  message: EnrollmentActivatedEvent;
}

export interface RunOnceSummary {
  messages_read: number;
  messages_acked: number;
  messages_failed: number;
  messages_dead_lettered: number;
}
