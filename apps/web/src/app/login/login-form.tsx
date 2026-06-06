"use client";

import Link from "next/link";
import { useActionState } from "react";

import { loginAction, type LoginState } from "./actions";

const initialState: LoginState = {};

export function LoginForm({ nextPath }: { nextPath?: string }) {
  const [state, formAction, pending] = useActionState(loginAction, initialState);

  return (
    <form action={formAction} className="auth-form">
      {nextPath ? <input type="hidden" name="next" value={nextPath} /> : null}

      {state.error ? <div className="error-banner">{state.error}</div> : null}

      <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <span className="field-label">Email</span>
        <input
          className="field-input"
          type="email"
          name="email"
          autoComplete="email"
          required
        />
      </label>

      <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span className="field-label">Password</span>
          <Link href="/forgot-password" style={{ fontSize: 12 }}>
            Forgot?
          </Link>
        </div>
        <input
          className="field-input"
          type="password"
          name="password"
          autoComplete="current-password"
          required
        />
      </label>

      <label className="checkbox-row">
        <input
          type="checkbox"
          name="keep_signed_in"
          defaultChecked
          className="checkbox-input"
        />
        <span>Keep me signed in</span>
      </label>

      <button className="btn btn-primary" type="submit" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
