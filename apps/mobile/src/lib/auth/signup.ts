import { getApiBaseUrl } from "../api/env";
import { networkErrorMessage } from "./errors";
import { signInWithPassword } from "./session";

export type SignupRole = "teacher" | "student";

const makeKey = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/**
 * Creates an account via the unauthenticated signup API (which requires an
 * Idempotency-Key), then signs the new user in so the AuthGate can route them
 * to the right surface. Returns `{}` on success or `{ error }` for the UI.
 *
 * Note: signup is unauthenticated, so it can't go through `apiPost` (that
 * attaches a bearer token and 401s without a session) — we fetch directly.
 */
export async function signUpAndSignIn(input: {
  role: SignupRole;
  fullName: string;
  email: string;
  password: string;
}): Promise<{ error?: string }> {
  const email = input.email.trim().toLowerCase();
  const fullName = input.fullName.trim();

  if (fullName.length < 2) {
    return { error: "Enter your full name." };
  }
  if (!email) {
    return { error: "Enter your email address." };
  }
  if (input.password.length < 8) {
    return { error: "Password must be at least 8 characters." };
  }

  let response: Response;
  try {
    response = await fetch(`${getApiBaseUrl()}/api/v1/auth/${input.role}/signup`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "Idempotency-Key": makeKey(),
      },
      body: JSON.stringify({ full_name: fullName, email, password: input.password }),
    });
  } catch {
    return { error: networkErrorMessage() };
  }

  if (!response.ok) {
    let code: string | undefined;
    let message: string | undefined;
    try {
      const body = (await response.json()) as { error?: { code?: string; message?: string } };
      code = body.error?.code;
      message = body.error?.message;
    } catch {
      // fall through to the generic message
    }
    return { error: signupErrorMessage(code, message) };
  }

  // Account created — establish a session so AuthGate routes by role.
  return signInWithPassword(email, input.password);
}

function signupErrorMessage(code: string | undefined, fallback: string | undefined): string {
  switch (code) {
    case "EMAIL_ALREADY_REGISTERED":
      return "An account with this email already exists. Try signing in instead.";
    case "VALIDATION_FAILED":
      // The server sends a clear message here (e.g. disposable-email rejection).
      return fallback ?? "Please check your details and try again.";
    case "RATE_LIMIT_EXCEEDED":
      return "Too many attempts. Please wait a moment and try again.";
    case "SIGNUP_DISABLED":
      return "Sign-ups are temporarily paused. Please try again later.";
    default:
      return fallback ?? "Could not create your account. Please try again.";
  }
}
