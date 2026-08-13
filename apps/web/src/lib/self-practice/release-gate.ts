import type { Database } from "@bujhchi/db";
import type { SupabaseClient } from "@supabase/supabase-js";

export const PLATFORM_SETTINGS_ID = "00000000-0000-0000-0000-000000000001";

export async function readSelfPracticeEnabled(
  service: SupabaseClient<Database>,
): Promise<boolean> {
  const result = await service
    .from("platform_settings")
    .select("self_practice_enabled")
    .eq("id", PLATFORM_SETTINGS_ID)
    .single();

  if (result.error) throw result.error;
  return result.data.self_practice_enabled;
}
