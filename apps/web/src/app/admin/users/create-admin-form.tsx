"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { stepUpAndMutate } from "../../../lib/admin/admin-client";

export function CreateAdminForm() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit(): Promise<void> {
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      if (!fullName.trim()) throw new Error("Full name is required.");
      if (!email.trim()) throw new Error("Email is required.");
      if (newPassword.length < 8) throw new Error("New admin password must be at least 8 characters.");
      if (!password) throw new Error("Enter your own password to confirm.");
      const res = await stepUpAndMutate<{ admin_user_id: string }>(
        "/api/v1/admin/users",
        { full_name: fullName.trim(), email: email.trim(), password: newPassword },
        password,
      );
      setMessage(`Created admin ${res.admin_user_id}.`);
      setFullName("");
      setEmail("");
      setNewPassword("");
      setPassword("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create admin.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="section-card">
      <div className="section-kicker">Create a new admin</div>
      {message ? <div className="info-banner">{message}</div> : null}
      {error ? <div className="error-banner">{error}</div> : null}

      <input className="field-input" type="text" placeholder="Full name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
      <input className="field-input" type="email" placeholder="New admin email" value={email} onChange={(e) => setEmail(e.target.value)} />
      <input className="field-input" type="password" placeholder="New admin password (min 8)" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />

      <label className="field-label" htmlFor="confirm-password" style={{ marginTop: 12 }}>Your password (to confirm)</label>
      <input id="confirm-password" className="field-input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />

      <button className="btn btn-primary" type="button" disabled={busy} onClick={submit} style={{ marginTop: 12 }}>
        {busy ? "Creating…" : "Create admin"}
      </button>
    </section>
  );
}
