import type { Database } from "@bujhchi/db";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

type Client = SupabaseClient<Database>;

function requireEnv(names: string[]): string {
  for (const name of names) {
    const value = process.env[name];
    if (value) return value;
  }

  throw new Error(`${names[0]} is required.`);
}

export function createServiceSupabaseClient(): Client {
  return createClient<Database>(
    requireEnv(["SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL"]),
    requireEnv(["SUPABASE_SERVICE_ROLE_KEY"]),
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}

export function createAnonSupabaseClient(): Client {
  return createClient<Database>(
    requireEnv(["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_URL"]),
    requireEnv(["NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_ANON_KEY"]),
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}
