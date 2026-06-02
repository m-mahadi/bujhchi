import type { CreditCheckResult, CreditChecker, DeliveryClosedEvent } from "@bujhchi/types";

import type { ServiceClient } from "../lib/supabase.js";

export const DELIVERY_EVENTS_QUEUE = "delivery_events";
export const GRADING_JOBS_QUEUE = "grading_jobs";
export const PROCESSING_WORKER_DEAD_LETTERS_QUEUE = "processing_worker_dead_letters";
export const VT = 60;
export const MAX_READ_CT = 5;
export const MAX_MESSAGES_PER_RUN = 1000;
export const DELIVERY_CLOSE_GRACE_MS = 60_000;

export interface ProcessingWorkerDeps {
  supabase: ServiceClient;
  creditChecker: CreditChecker;
  now?: () => Date;
}

export interface ProcessingWorkerSuccess {
  kind: "success";
  outcome:
    | "processing_run_created"
    | "processing_run_completed"
    | "processing_run_held"
    | "processing_run_existing";
  delivery_id: string;
  run_id: string;
  run_status: string;
  delivery_status: string;
  submitted_answer_count: number;
  required_credit_count: number;
  jobs_enqueued: number;
  created: boolean;
}

export interface ProcessingWorkerFailure {
  kind: "failure";
  code:
    | "MALFORMED_EVENT"
    | "DELIVERY_NOT_FOUND"
    | "DELIVERY_NOT_CLOSED"
    | "DELIVERY_GRACE_WINDOW_ACTIVE"
    | "INVALID_CREDIT_OUTCOME"
    | "TRANSIENT_DB_ERROR"
    | "CREDIT_CHECK_UNAVAILABLE"
    | "START_PROCESSING_RUN_FAILED";
  retryable: boolean;
  delivery_id?: string;
  message?: string;
}

export type ProcessingWorkerResult = ProcessingWorkerSuccess | ProcessingWorkerFailure;

export interface ProcessingWorkerRunOnceSummary {
  messages_read: number;
  messages_acked: number;
  messages_failed: number;
  messages_deferred: number;
  messages_dead_lettered: number;
}

export type ParsedDeliveryClosedEvent = DeliveryClosedEvent & {
  event_type?: "delivery_closed" | "delivery.closed";
};

export type ProcessingCreditOutcome = CreditCheckResult;
