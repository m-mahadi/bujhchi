"use client";

import { useState } from "react";

import { Button } from "../../../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../../components/ui/card";
import { Input } from "../../../components/ui/input";
import { stepUpAndMutate } from "../../../lib/admin/admin-client";

export function PlatformSettingsForm({ initialEnabled }: { initialEnabled: boolean }) {
  const [enabled, setEnabled] = useState(initialEnabled);
  const [password, setPassword] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const next = !enabled;

  async function save() {
    setMessage(null);
    setError(null);
    if (!password) return setError("Enter your password to confirm.");
    if (!confirmed) return setError("Confirm the student-facing change first.");

    setBusy(true);
    try {
      const result = await stepUpAndMutate<{ self_practice_enabled: boolean }>(
        "/api/v1/admin/platform-settings",
        { self_practice_enabled: next },
        password,
      );
      setEnabled(result.self_practice_enabled);
      setPassword("");
      setConfirmed(false);
      setMessage(result.self_practice_enabled ? "Self-practice is now open to students." : "Students now see the Coming Soon screen.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "The setting could not be changed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="max-w-3xl">
      <CardHeader>
        <div className="section-kicker">Student release gate</div>
        <CardTitle><h2>Self-practice</h2></CardTitle>
        <CardDescription>Current student experience: <strong>{enabled ? "Self-practice open" : "Coming Soon"}</strong>.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {message ? <div className="info-banner" role="status">{message}</div> : null}
        {error ? <div className="error-banner" role="alert">{error}</div> : null}
        <label className="grid gap-2 text-sm font-medium" htmlFor="platform-setting-password">
          Your password
          <Input id="platform-setting-password" type="password" autoComplete="current-password" value={password} disabled={busy} onChange={(event) => setPassword(event.target.value)} />
        </label>
        <label className="checkbox-row">
          <input type="checkbox" checked={confirmed} disabled={busy} onChange={(event) => setConfirmed(event.target.checked)} />
          {next ? "I understand this opens self-practice for every student." : "I understand this replaces self-practice with Coming Soon for every student."}
        </label>
        <Button className="w-fit" type="button" disabled={busy} onClick={() => void save()}>
          {busy ? "Saving…" : next ? "Open self-practice" : "Show Coming Soon"}
        </Button>
      </CardContent>
    </Card>
  );
}
