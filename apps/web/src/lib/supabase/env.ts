export function getSupabaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_URL ??
    process.env.SUPABASE_URL ??
    "http://127.0.0.1:54321"
  );
}

export function getSupabaseAnonKey(): string {
  return process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY ?? "";
}

export function requireSupabaseAnonKey(context: string): string {
  const anonKey = getSupabaseAnonKey();
  if (!anonKey) {
    throw new Error(`${context}: NEXT_PUBLIC_SUPABASE_ANON_KEY is required.`);
  }
  return anonKey;
}
