import { assignments, selfPractice } from "@bujhchi/domain";
import type { Json } from "@bujhchi/db";

import type {
  SelfPracticeSetupDeps,
  SelfPracticeSetupPayload,
  SelfPracticeSetupResult,
} from "./types.js";

function parsePayload(message: unknown): SelfPracticeSetupPayload | null {
  if (!message || typeof message !== "object") {
    return null;
  }
  const raw = message as Record<string, unknown>;
  const id = raw.session_id;
  if (typeof id !== "string" || id.length === 0) {
    return null;
  }
  return {
    session_id: id,
    student_id: typeof raw.student_id === "string" ? raw.student_id : null,
    funding_type: typeof raw.funding_type === "string" ? raw.funding_type : null,
  };
}

/**
 * Processes one self_practice_setup job: loads the owned session, runs
 * extraction, then persists the student-safe questions + service-only grading
 * snapshot (consuming a paper pack on success). Idempotent — a session that is
 * no longer pending is skipped, never re-extracted.
 */
export async function handleSelfPracticeSetupJob(
  deps: SelfPracticeSetupDeps,
  message: unknown,
): Promise<SelfPracticeSetupResult> {
  const payload = parsePayload(message);
  if (!payload) {
    return { kind: "skip", session_id: null, reason: "malformed_job" };
  }
  const sessionId = payload.session_id;

  const { data, error } = await deps.supabase
    .from("self_practice_sessions")
    .select("id, funding_type, qp_storage_path, ms_storage_path, setup_status")
    .eq("id", sessionId)
    .maybeSingle();

  if (error) {
    return { kind: "fail", session_id: sessionId, code: "SESSION_LOAD_FAILED", retryable: true };
  }
  if (!data) {
    return { kind: "skip", session_id: sessionId, reason: "session_not_found" };
  }
  if (data.setup_status !== "pending") {
    // Already settled by a prior attempt — do not re-extract or double-consume.
    return { kind: "skip", session_id: sessionId, reason: "not_pending" };
  }
  if (!data.qp_storage_path || !data.ms_storage_path) {
    return { kind: "fail", session_id: sessionId, code: "MATERIALS_INCOMPLETE", retryable: false };
  }

  let result: assignments.ExtractMaterialsResult;
  try {
    result = await deps.extract({
      assignment_id: sessionId,
      question_paper_storage_path: data.qp_storage_path,
      mark_scheme_storage_path: data.ms_storage_path,
    });
  } catch (err) {
    if (err instanceof assignments.ExtractMaterialsError) {
      return { kind: "fail", session_id: sessionId, code: err.code, retryable: err.retryable };
    }
    const code = (err as { code?: unknown })?.code;
    if (code === "MATERIAL_NOT_READY") {
      return { kind: "fail", session_id: sessionId, code: "MATERIAL_NOT_READY", retryable: true };
    }
    return { kind: "fail", session_id: sessionId, code: "EXTRACTION_FAILED", retryable: true };
  }

  const projection = selfPractice.buildSelfPracticeSetup(result.questions, {
    trial: data.funding_type === "trial",
  });

  const { error: completeError } = await deps.supabase.rpc("complete_self_practice_setup", {
    p_session_id: sessionId,
    p_extracted_questions: projection.extracted_questions as unknown as Json,
    p_grading_snapshot: projection.grading_snapshot as unknown as Json,
    p_qp_meta: {} as unknown as Json,
    p_ms_meta: {} as unknown as Json,
  });

  if (completeError) {
    if (/PACK_EXHAUSTED/i.test(completeError.message)) {
      // Concurrent oversell of a 1-paper pack: terminal, no retry.
      return { kind: "fail", session_id: sessionId, code: "PACK_EXHAUSTED", retryable: false };
    }
    return { kind: "fail", session_id: sessionId, code: "COMPLETE_FAILED", retryable: true };
  }

  return { kind: "success", session_id: sessionId };
}
