import type { AiProviderCallInput } from "@bujhchi/grading";

import type { ServiceClient } from "../lib/supabase.js";

/**
 * Map the pure-layer status to a DB-valid `ai_provider_calls.status`. The
 * instrumentation seam reports only 'succeeded' | 'failed', but the table's
 * status CHECK (migration 005) does not allow a literal 'failed'; the terminal
 * provider-failure status there is 'provider_error'.
 */
function toDbStatus(status: AiProviderCallInput["status"]): string {
  return status === "failed" ? "provider_error" : "succeeded";
}

/**
 * Curried recorder (mirrors the image-fetcher seam): given a service client,
 * returns the `recordProviderCall` function the instrumentation calls with one
 * `AiProviderCallInput`. Inserts exactly one `ai_provider_calls` row. Throws on
 * insert error.
 */
export function recordProviderCall(
  client: ServiceClient,
): (row: AiProviderCallInput) => Promise<void> {
  return async (row: AiProviderCallInput): Promise<void> => {
    const now = new Date().toISOString();

    const { error } = await client.from("ai_provider_calls").insert({
      feature: row.feature,
      status: toDbStatus(row.status),
      provider: row.provider,
      model_id: row.model_id,
      prompt_version: row.prompt_version,
      input_token_count: row.input_token_count,
      output_token_count: row.output_token_count,
      image_count: row.image_count,
      estimated_cost_micros: row.estimated_cost_micros,
      cost_currency: row.cost_currency,
      latency_ms: row.latency_ms,
      request_id: row.request_id,
      worker_job_id: row.worker_job_id,
      teacher_id: row.teacher_id,
      student_id: row.student_id,
      batch_id: row.batch_id,
      assignment_delivery_id: row.assignment_delivery_id,
      batch_processing_run_id: row.batch_processing_run_id,
      answer_upload_id: row.answer_upload_id,
      error_message: row.error_message,
      started_at: now,
      completed_at: now,
    });

    if (error) {
      throw error;
    }
  };
}
