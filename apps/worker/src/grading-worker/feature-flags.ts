import type { ServiceClient } from "../lib/supabase.js";

export const REAL_GRADING_FLAG_KEY = "real_grading";

/**
 * Per-teacher real-grading gate. Returns true when either the global
 * `USE_REAL_GRADING` env override is set, or the teacher has a
 * `teacher_feature_flags` row `(teacher_id, 'real_grading')` with
 * `enabled = true`. Read-only.
 *
 * A missing row → false. A real query error throws (so a transient DB failure is
 * classified by the worker, not silently treated as "real off").
 */
export async function isRealGradingEnabledFor(
  client: ServiceClient,
  teacherId: string,
): Promise<boolean> {
  if (process.env.USE_REAL_GRADING === "true") {
    return true;
  }

  const { data, error } = await client
    .from("teacher_feature_flags")
    .select("enabled")
    .eq("teacher_id", teacherId)
    .eq("flag_key", REAL_GRADING_FLAG_KEY)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data?.enabled === true;
}

/** Global AI-provider kill switch (e.g. provider outage). */
export function isGradingKillSwitchOn(): boolean {
  return process.env.AI_GRADING_KILL_SWITCH === "true";
}
