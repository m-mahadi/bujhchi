import { getSupabaseClient } from "../supabase/client";
import { loginErrorMessage, networkErrorMessage } from "./errors";

export async function restoreSession() {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.auth.getSession();
  if (error) {
    await supabase.auth.signOut();
    return null;
  }
  return data.session;
}

export async function signInWithPassword(email: string, password: string): Promise<{ error?: string }> {
  try {
    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });

    if (error) {
      return { error: loginErrorMessage(error.code) };
    }

    return {};
  } catch (cause) {
    if (cause instanceof TypeError) {
      return { error: networkErrorMessage() };
    }
    return { error: loginErrorMessage(undefined) };
  }
}

export async function signOut(): Promise<void> {
  const supabase = getSupabaseClient();
  await supabase.auth.signOut();
}

export async function getCurrentUserEmail(): Promise<string | null> {
  try {
    const supabase = getSupabaseClient();
    const { data } = await supabase.auth.getSession();
    return data.session?.user?.email ?? null;
  } catch {
    return null;
  }
}

export async function getAccessToken(): Promise<string | null> {
  try {
    const supabase = getSupabaseClient();
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

export function subscribeToAuthChanges(
  listener: (event: string) => void,
): () => void {
  const supabase = getSupabaseClient();
  const { data } = supabase.auth.onAuthStateChange((event) => {
    listener(event);
  });
  return () => {
    data.subscription.unsubscribe();
  };
}
