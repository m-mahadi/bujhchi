import type { assignments } from "@bujhchi/domain";

import type { ServiceClient } from "../lib/supabase.js";

export const SELF_PRACTICE_SETUP_QUEUE = "self_practice_setup";
export const VT = 300;
export const MAX_READ_CT = 3;
export const MAX_MESSAGES_PER_RUN = 100;
export const SELF_PRACTICE_QP_BUCKET = "self-practice-question-papers";
export const SELF_PRACTICE_MS_BUCKET = "self-practice-mark-schemes";

export type ExtractFn = (
  input: assignments.ExtractMaterialsInput,
) => Promise<assignments.ExtractMaterialsResult>;

export interface SelfPracticeSetupDeps {
  supabase: ServiceClient;
  /** Injected so tests run hermetically; run-once wires real OCR/segment/cut. */
  extract: ExtractFn;
}

export interface SelfPracticeSetupPayload {
  session_id: string;
  student_id?: string | null;
  funding_type?: string | null;
}

export type SelfPracticeSetupResult =
  | { kind: "success"; session_id: string }
  // Nothing to do (malformed job, session gone, or already settled): just ack.
  | { kind: "skip"; session_id: string | null; reason: string }
  // Terminal failure: the worker marks the session setup_failed, then acks.
  | { kind: "fail"; session_id: string; code: string; retryable: boolean };

export interface SelfPracticeSetupRunOnceSummary {
  messages_read: number;
  messages_acked: number;
  messages_left: number;
  setups_completed: number;
  setups_failed: number;
}
