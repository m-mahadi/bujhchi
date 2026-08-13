import type { Database } from "@bujhchi/db";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type ServiceClient = SupabaseClient<Database>;

/**
 * Build a service-role Supabase client from the environment. Service-role only:
 * the credit RPCs are revoked from anon/authenticated and granted to
 * service_role. Lazily constructed by the env-bound top-level helpers so a
 * client (and credentials) is only required when those helpers are actually
 * invoked.
 */
export function createServiceClient(): ServiceClient {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url) {
    throw new Error(
      "CONFIG_ERROR: SUPABASE_URL or NEXT_PUBLIC_SUPABASE_URL is required",
    );
  }

  if (!serviceRoleKey) {
    throw new Error("CONFIG_ERROR: SUPABASE_SERVICE_ROLE_KEY is required");
  }

  return createClient<Database>(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
