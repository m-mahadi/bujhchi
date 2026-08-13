import type { Database } from "@bujhchi/db";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type ServiceClient = SupabaseClient<Database>;

export function createServiceClient(): ServiceClient {
  const url =
    process.env.SUPABASE_URL ??
    process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url) {
    throw new Error("CONFIG_ERROR: NEXT_PUBLIC_SUPABASE_URL or SUPABASE_URL is required");
  }

  if (!serviceRoleKey) {
    throw new Error("CONFIG_ERROR: SUPABASE_SERVICE_ROLE_KEY is required");
  }

  return createClient<Database>(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
