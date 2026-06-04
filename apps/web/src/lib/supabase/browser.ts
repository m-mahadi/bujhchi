"use client";

import { createBrowserClient } from "@supabase/ssr";

import type { Database } from "@bujhchi/db";

// Browser Supabase client (Block 39). Reads the same @supabase/ssr cookie
// session the server uses, so admin dashboard widgets can mint a bearer token
// for the Block 35 admin mutation endpoints (which require Authorization +
// X-Step-Up-Token). Used only by client components.
export function createBrowserSupabaseClient() {
  return createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321",
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
  );
}
