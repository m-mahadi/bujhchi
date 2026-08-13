import type { ServiceClient } from "../lib/supabase.js";
import type { PushSender } from "./push-sender.js";

export const NOTIFICATION_EVENTS_QUEUE = "notification_events";
export const VT = 120;
export const MAX_READ_CT = 3;
export const MAX_MESSAGES_PER_RUN = 1000;

// Block 30 generation is rule-based (no AI). These stamp provenance onto the
// delivery so a later model-driven version is distinguishable.
export const CLASS_DIAGNOSIS_MODEL_ID = "rules-v1";
export const CLASS_DIAGNOSIS_PROMPT_VERSION = "block-30-rules-v1";

export interface NotificationWorkerDeps {
  supabase: ServiceClient;
  pushSender?: PushSender;
  now?: () => Date;
}

export type NotificationOutcome =
  | "generated"
  | "already_generated"
  | "ignored_non_run_event"
  | "delivery_not_found"
  | "completed_fanout_done"
  | "held_fanout_done";

export interface NotificationWorkerSuccess {
  kind: "success";
  outcome: NotificationOutcome;
  delivery_id?: string;
  /** Number of notification rows newly inserted during this message's fanout. */
  notifications_created?: number;
  /** True when this message generated (not merely re-saw) the class diagnosis. */
  diagnosis_generated?: boolean;
}

export type NotificationFailureCode = "TRANSIENT_DB_ERROR";

export interface NotificationWorkerFailure {
  kind: "failure";
  code: NotificationFailureCode;
  retryable: boolean;
  delivery_id?: string;
  message?: string;
}

export type NotificationWorkerResult =
  | NotificationWorkerSuccess
  | NotificationWorkerFailure;

export interface NotificationWorkerRunOnceSummary {
  messages_read: number;
  messages_acked: number;
  messages_failed: number;
  diagnoses_generated: number;
  notifications_created: number;
}
