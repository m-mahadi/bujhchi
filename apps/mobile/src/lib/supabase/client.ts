import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@bujhchi/db";

import { getSupabaseAnonKey, getSupabaseUrl, requireSupabaseAnonKey } from "./env";
import { secureStoreAdapter } from "./secure-store-adapter";

let client: SupabaseClient<Database> | null = null;

export function getSupabaseClient(): SupabaseClient<Database> {
  if (client) {
    return client;
  }

  requireSupabaseAnonKey("mobile Supabase client");
  client = createClient<Database>(getSupabaseUrl(), getSupabaseAnonKey(), {
    auth: {
      storage: secureStoreAdapter,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  });

  return client;
}
