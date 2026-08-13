"use client";

import Link from "next/link";
import { useState } from "react";

import { loginAction } from "../login/actions";

const PASSWORD_MIN_LENGTH = 6;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const fieldErrorStyle = {
  color: "var(--clay)",
  fontSize: 12,
  lineHeight: 1.4,
  margin: 0,
};

type FieldErrors = {
  fullName?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
};

type SignupError = {
  code?: string;
  message?: string;
};

type SignupResponseBody = {
  email?: string;
  error?: SignupError;
};

function validateSignupFields(
  fullName: string,
  email: string,
  password: string,
  confirmPassword: string,
): FieldErrors {
  const errors: FieldErrors = {};
  const normalizedEmail = email.trim();

  if (fullName.trim().length < 2) {
    errors.fullName = "Enter your full name.";
  }

  if (!normalizedEmail) {
    errors.email = "Enter your email.";
  } else if (!emailPattern.test(normalizedEmail)) {
    errors.email = "Enter a valid email address.";
  }

  if (!password) {
    errors.password = "Create a password.";
  } else if (password.length < PASSWORD_MIN_LENGTH) {
    errors.password = `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
  }

  if (!confirmPassword) {
    errors.confirmPassword = "Confirm your password.";
  } else if (confirmPassword !== password) {
    errors.confirmPassword = "Passwords do not match.";
  }

  return errors;
}

function signupErrorMessage(error: SignupError | undefined): string {
  if (error?.code === "EMAIL_ALREADY_REGISTERED" || /already|exists/i.test(error?.message ?? "")) {
    return "An account with this email already exists. Sign in instead.";
  }

  if (error?.code === "RATE_LIMIT_EXCEEDED") {
    return "Too many signup attempts. Please wait a minute and try again.";
  }

  if (error?.code === "VALIDATION_FAILED") {
    return "Check the fields and try again.";
  }

  if (error?.code === "IDEMPOTENCY_IN_PROGRESS") {
    return "This signup is already being processed. Please wait a moment.";
  }

  return "Signup is temporarily unavailable. Please try again later.";
}

export function SignupForm({ role }: { role: "teacher" | "student" }) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [touched, setTouched] = useState<Record<keyof FieldErrors, boolean>>({
    fullName: false,
    email: false,
    password: false,
    confirmPassword: false,
  });
  const fieldErrors = validateSignupFields(fullName, email, password, confirmPassword);
  const showFullNameError = Boolean((submitted || touched.fullName) && fieldErrors.fullName);
  const showEmailError = Boolean((submitted || touched.email) && fieldErrors.email);
  const showPasswordError = Boolean((submitted || touched.password) && fieldErrors.password);
  const showConfirmPasswordError = Boolean(
    (submitted || touched.confirmPassword) && fieldErrors.confirmPassword,
  );

  function markTouched(field: keyof FieldErrors) {
    setTouched((current) => ({ ...current, [field]: true }));
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) {
      return;
    }

    setSubmitted(true);
    if (
      fieldErrors.fullName ||
      fieldErrors.email ||
      fieldErrors.password ||
      fieldErrors.confirmPassword
    ) {
      return;
    }

    setPending(true);
    setMessage(null);
    setError(null);

    let body: SignupResponseBody;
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
      body = (await response.json()) as SignupResponseBody;
      if (!response.ok) {
        setError(signupErrorMessage(body.error));
        setPending(false);
        return;
      }
    } catch {
      setError("We could not reach signup. Check your connection and try again.");
      setPending(false);
      return;
    }

    // Account created — sign in automatically via the same server action the
    // login page uses (sets the SSR session cookie and redirects by role).
    // This runs OUTSIDE the try/catch so the action's redirect isn't swallowed.
    // It only returns here if the sign-in errored — fall back to manual sign-in.
    const loginData = new FormData();
    loginData.set("email", email.trim().toLowerCase());
    loginData.set("password", password);
    const loginResult = await loginAction({}, loginData);
    if (loginResult?.error) {
      setMessage(`Account created for ${body.email ?? email}. Please sign in.`);
      setPassword("");
      setConfirmPassword("");
    }
    setPending(false);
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
        <label className="field-label" htmlFor={`signup-${role}-full-name`}>
          Full name
        </label>
        <input
          id={`signup-${role}-full-name`}
          className="field-input"
          type="text"
          name="full_name"
          value={fullName}
          onBlur={() => markTouched("fullName")}
          onChange={(event) => {
            setFullName(event.target.value);
            setError(null);
          }}
          autoComplete="name"
          aria-describedby={showFullNameError ? `signup-${role}-full-name-error` : undefined}
          aria-invalid={showFullNameError}
          required
          minLength={2}
        />
        {showFullNameError ? (
          <p id={`signup-${role}-full-name-error`} style={fieldErrorStyle}>
            {fieldErrors.fullName}
          </p>
        ) : null}
      </div>

      <div className="field">
        <label className="field-label" htmlFor={`signup-${role}-email`}>
          Email
        </label>
        <input
          id={`signup-${role}-email`}
          className="field-input"
          type="email"
          name="email"
          value={email}
          onBlur={() => markTouched("email")}
          onChange={(event) => {
            setEmail(event.target.value);
            setError(null);
          }}
          autoComplete="email"
          aria-describedby={showEmailError ? `signup-${role}-email-error` : undefined}
          aria-invalid={showEmailError}
          required
        />
        {showEmailError ? (
          <p id={`signup-${role}-email-error`} style={fieldErrorStyle}>
            {fieldErrors.email}
          </p>
        ) : null}
      </div>

      <div className="field">
        <label className="field-label" htmlFor={`signup-${role}-password`}>
          Password
        </label>
        <input
          id={`signup-${role}-password`}
          className="field-input"
          type="password"
          name="password"
          value={password}
          onBlur={() => markTouched("password")}
          onChange={(event) => {
            setPassword(event.target.value);
            setError(null);
          }}
          autoComplete="new-password"
          aria-describedby={showPasswordError ? `signup-${role}-password-error` : undefined}
          aria-invalid={showPasswordError}
          required
          minLength={PASSWORD_MIN_LENGTH}
        />
        {showPasswordError ? (
          <p id={`signup-${role}-password-error`} style={fieldErrorStyle}>
            {fieldErrors.password}
          </p>
        ) : null}
      </div>

      <div className="field">
        <label className="field-label" htmlFor={`signup-${role}-confirm-password`}>
          Confirm password
        </label>
        <input
          id={`signup-${role}-confirm-password`}
          className="field-input"
          type="password"
          name="confirm_password"
          value={confirmPassword}
          onBlur={() => markTouched("confirmPassword")}
          onChange={(event) => {
            setConfirmPassword(event.target.value);
            setError(null);
          }}
          autoComplete="new-password"
          aria-describedby={
            showConfirmPasswordError ? `signup-${role}-confirm-password-error` : undefined
          }
          aria-invalid={showConfirmPasswordError}
          required
          minLength={PASSWORD_MIN_LENGTH}
        />
        {showConfirmPasswordError ? (
          <p id={`signup-${role}-confirm-password-error`} style={fieldErrorStyle}>
            {fieldErrors.confirmPassword}
          </p>
        ) : null}
      </div>

      <button className="btn btn-primary" type="submit" disabled={pending}>
        {pending ? "Creating account…" : "Create account"}
      </button>

      {message ? (
        <Link href="/login" className="auth-inline-link">
          Sign in →
        </Link>
      ) : (
        <>
          <Link href="/login" className="auth-secondary-link">
            Already have an account? Sign in
          </Link>
          <Link href="/forgot-password" className="auth-secondary-link">
            Forgot password?
          </Link>
        </>
      )}
    </form>
  );
}
