"use client";

import { createBrowserSupabaseClient } from "../supabase/browser";

// Client-side helpers for admin dashboard mutations (Block 39). All admin
// mutations go through the Block 35 security boundary: bearer admin JWT +
// X-Step-Up-Token (minted from a password re-auth) + Idempotency-Key.

async function getAccessToken(): Promise<string> {
  const supabase = createBrowserSupabaseClient();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new Error("Your session has expired. Please sign in again.");
  }
  return token;
}

function messageFromBody(body: unknown, status: number): string {
  if (body && typeof body === "object") {
    const error = (body as { error?: { message?: unknown } }).error;
    if (error && typeof error.message === "string") return error.message;
  }
  return `Request failed (${status}).`;
}

/** Re-authenticate with the password and return a short-lived step-up token. */
export async function mintStepUpToken(password: string): Promise<string> {
  const token = await getAccessToken();
  const res = await fetch("/api/v1/admin/step-up", {
    method: "POST",
    headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ password }),
  });
  const body = (await res.json().catch(() => ({}))) as { step_up_token?: string };
  if (!res.ok || !body.step_up_token) {
    throw new Error(messageFromBody(body, res.status));
  }
  return body.step_up_token;
}

/** POST a JSON body to an admin endpoint with the bearer + step-up + idempotency headers. */
export async function adminMutate<T = unknown>(
  path: string,
  body: unknown,
  stepUpToken: string,
): Promise<T> {
  const token = await getAccessToken();
  const res = await fetch(path, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      Authorization: `Bearer ${token}`,
      "X-Step-Up-Token": stepUpToken,
      "Idempotency-Key": crypto.randomUUID(),
    },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T;
  if (!res.ok) {
    throw new Error(messageFromBody(data, res.status));
  }
  return data;
}

/** Mint a step-up from the password then run a single mutation (the common case). */
export async function stepUpAndMutate<T = unknown>(
  path: string,
  body: unknown,
  password: string,
): Promise<T> {
  const stepUp = await mintStepUpToken(password);
  return adminMutate<T>(path, body, stepUp);
}
