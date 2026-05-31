"use client";

import Link from "next/link";
import { useState } from "react";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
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
        setError("Password reset is temporarily unavailable.");
        return;
      }

      setMessage("If that email is registered, a reset link is on its way.");
    } catch {
      setError("Password reset is temporarily unavailable.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="auth-form">
      {message ? <div className="success-banner">{message}</div> : null}
      {error ? <div className="error-banner">{error}</div> : null}

      <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <span className="field-label">Email</span>
        <input
          className="field-input"
          type="email"
          name="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          autoComplete="email"
          required
        />
      </label>

      <button className="btn btn-primary" type="submit" disabled={pending}>
        {pending ? "Sending…" : "Send reset link"}
      </button>

      <Link href="/login" style={{ fontSize: 13 }}>
        ← Back to sign in
      </Link>
    </form>
  );
}
