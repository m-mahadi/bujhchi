"use client";

import Link from "next/link";
import { useState } from "react";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const fieldErrorStyle = {
  color: "var(--clay)",
  fontSize: 12,
  lineHeight: 1.4,
  margin: 0,
};

type PasswordResetError = {
  code?: string;
  message?: string;
};

function emailError(email: string): string | null {
  const normalizedEmail = email.trim();

  if (!normalizedEmail) {
    return "Enter your email.";
  }

  if (!emailPattern.test(normalizedEmail)) {
    return "Enter a valid email address.";
  }

  return null;
}

function passwordResetErrorMessage(error: PasswordResetError | undefined): string {
  if (error?.code === "RATE_LIMIT_EXCEEDED") {
    return "Too many reset attempts. Please wait a minute and try again.";
  }

  if (error?.code === "VALIDATION_FAILED") {
    return "Enter a valid email address.";
  }

  return "Password reset is temporarily unavailable. Please try again later.";
}

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [touched, setTouched] = useState(false);
  const inlineEmailError = emailError(email);
  const showEmailError = Boolean((submitted || touched) && inlineEmailError);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) {
      return;
    }

    setSubmitted(true);
    if (inlineEmailError) {
      return;
    }

    setPending(true);
    setMessage(null);
    setError(null);

    try {
      const response = await fetch("/api/v1/auth/password-reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });

      const body = (await response.json()) as { accepted?: boolean; error?: { message?: string } };

      if (!response.ok) {
        setError(passwordResetErrorMessage(body.error));
        return;
      }

      setMessage("If that email is registered, a reset link is on its way.");
    } catch {
      setError("We could not reach password reset. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="auth-form" noValidate>
      {message ? (
        <div className="success-banner" role="status">
          {message}
        </div>
      ) : null}
      {error ? (
        <div className="error-banner" role="alert">
          {error}
        </div>
      ) : null}

      <div className="field">
        <label className="field-label" htmlFor="forgot-password-email">
          Email
        </label>
        <input
          id="forgot-password-email"
          className="field-input"
          type="email"
          name="email"
          value={email}
          onBlur={() => setTouched(true)}
          onChange={(event) => {
            setEmail(event.target.value);
            setError(null);
            setMessage(null);
          }}
          autoComplete="email"
          aria-describedby={showEmailError ? "forgot-password-email-error" : undefined}
          aria-invalid={showEmailError}
          required
        />
        {showEmailError ? (
          <p id="forgot-password-email-error" style={fieldErrorStyle}>
            {inlineEmailError}
          </p>
        ) : null}
      </div>

      <button className="btn btn-primary" type="submit" disabled={pending}>
        {pending ? "Sending…" : "Send reset link"}
      </button>

      <Link href="/login" style={{ fontSize: 13 }}>
        ← Back to sign in
      </Link>
      <span className="auth-secondary-link">
        Need an account?{" "}
        <Link href="/signup/teacher">Teacher signup</Link> ·{" "}
        <Link href="/signup/student">Student signup</Link>
      </span>
    </form>
  );
}
