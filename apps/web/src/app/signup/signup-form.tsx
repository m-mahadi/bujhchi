"use client";

import Link from "next/link";
import { useState } from "react";

export function SignupForm({ role }: { role: "teacher" | "student" }) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage(null);
    setError(null);

    try {
      const response = await fetch(`/api/v1/auth/${role}/signup`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({
          full_name: fullName.trim(),
          email: email.trim().toLowerCase(),
          password,
        }),
      });

      const body = (await response.json()) as {
        email?: string;
        error?: { message?: string };
      };

      if (!response.ok) {
        setError(body.error?.message ?? "Signup is temporarily unavailable.");
        return;
      }

      setMessage(`Account created for ${body.email ?? email}. You can sign in now.`);
      setFullName("");
      setEmail("");
      setPassword("");
    } catch {
      setError("Signup is temporarily unavailable.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="auth-form">
      {message ? <div className="success-banner">{message}</div> : null}
      {error ? <div className="error-banner">{error}</div> : null}

      <label className="field">
        <span className="field-label">Full name</span>
        <input
          className="field-input"
          type="text"
          name="full_name"
          value={fullName}
          onChange={(event) => setFullName(event.target.value)}
          autoComplete="name"
          required
          minLength={2}
        />
      </label>

      <label className="field">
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

      <label className="field">
        <span className="field-label">Password</span>
        <input
          className="field-input"
          type="password"
          name="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete="new-password"
          required
          minLength={8}
        />
      </label>

      <button className="btn btn-primary" type="submit" disabled={pending}>
        {pending ? "Creating account…" : "Create account"}
      </button>

      {message ? (
        <Link href="/login" className="auth-inline-link">
          Sign in →
        </Link>
      ) : (
        <Link href="/login" className="auth-secondary-link">
          Already have an account? Sign in
        </Link>
      )}
    </form>
  );
}
