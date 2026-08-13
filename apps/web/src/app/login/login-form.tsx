"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { loginAction, type LoginState } from "./actions";

const initialState: LoginState = {};
const PASSWORD_MIN_LENGTH = 6;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const fieldErrorStyle = {
  color: "var(--clay)",
  fontSize: 12,
  lineHeight: 1.4,
  margin: 0,
};

type FieldErrors = {
  email?: string;
  password?: string;
};

function validateLogin(email: string, password: string): FieldErrors {
  const errors: FieldErrors = {};
  const normalizedEmail = email.trim();

  if (!normalizedEmail) {
    errors.email = "Enter your email.";
  } else if (!emailPattern.test(normalizedEmail)) {
    errors.email = "Enter a valid email address.";
  }

  if (!password) {
    errors.password = "Enter your password.";
  } else if (password.length < PASSWORD_MIN_LENGTH) {
    errors.password = `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
  }

  return errors;
}

export function LoginForm({ nextPath }: { nextPath?: string }) {
  const [state, formAction, pending] = useActionState(loginAction, initialState);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [touched, setTouched] = useState<{ email?: boolean; password?: boolean }>({});
  const [submitted, setSubmitted] = useState(false);
  const [hideServerError, setHideServerError] = useState(false);
  const errors = validateLogin(email, password);
  const showEmailError = Boolean((submitted || touched.email) && errors.email);
  const showPasswordError = Boolean((submitted || touched.password) && errors.password);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    if (pending) {
      event.preventDefault();
      return;
    }

    setSubmitted(true);
    setHideServerError(false);
    if (errors.email || errors.password) {
      event.preventDefault();
    }
  }

  return (
    <form action={formAction} className="auth-form" noValidate onSubmit={onSubmit}>
      {nextPath ? <input type="hidden" name="next" value={nextPath} /> : null}

      {state.error && !hideServerError && !pending ? (
        <div className="error-banner" role="alert">
          {state.error}
        </div>
      ) : null}

      <div className="field">
        <label className="field-label" htmlFor="login-email">
          Email
        </label>
        <Input
          id="login-email"
          type="email"
          name="email"
          value={email}
          onBlur={() => setTouched((current) => ({ ...current, email: true }))}
          onChange={(event) => {
            setEmail(event.target.value);
            setHideServerError(true);
          }}
          autoComplete="email"
          aria-describedby={showEmailError ? "login-email-error" : undefined}
          aria-invalid={showEmailError}
          required
        />
        {showEmailError ? (
          <p id="login-email-error" style={fieldErrorStyle}>
            {errors.email}
          </p>
        ) : null}
      </div>

      <div className="field">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <label className="field-label" htmlFor="login-password">
            Password
          </label>
          <Link href="/forgot-password" style={{ fontSize: 12 }}>
            Forgot?
          </Link>
        </div>
        <Input
          id="login-password"
          type="password"
          name="password"
          value={password}
          onBlur={() => setTouched((current) => ({ ...current, password: true }))}
          onChange={(event) => {
            setPassword(event.target.value);
            setHideServerError(true);
          }}
          autoComplete="current-password"
          aria-describedby={showPasswordError ? "login-password-error" : undefined}
          aria-invalid={showPasswordError}
          required
          minLength={PASSWORD_MIN_LENGTH}
        />
        {showPasswordError ? (
          <p id="login-password-error" style={fieldErrorStyle}>
            {errors.password}
          </p>
        ) : null}
      </div>

      <label className="checkbox-row">
        <input
          type="checkbox"
          name="keep_signed_in"
          defaultChecked
          className="checkbox-input"
        />
        <span>Keep me signed in</span>
      </label>

      <Button type="submit" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
