"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { stepUpAndMutate } from "../../../lib/admin/admin-client";

export type DeadLetterRow = {
  msg_id: number;
  enqueued_at: string;
  read_ct: number;
  code: string | null;
  run_id: string | null;
  answer_upload_id: string | null;
};

export function DeadLetterActions({ jobs }: { jobs: DeadLetterRow[] }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function act(msgId: number, action: "retry" | "dismiss"): Promise<void> {
    setBusy(msgId);
    setMessage(null);
    setError(null);
    try {
      if (!password) throw new Error("Enter your password to confirm.");
      if (!reason.trim()) throw new Error("A reason is required.");
      await stepUpAndMutate(
        `/api/v1/admin/dead-letters/${msgId}/${action}`,
        { reason: reason.trim() },
        password,
      );
      setMessage(`Job ${msgId} ${action === "retry" ? "re-queued" : "dismissed"}.`);
      setPassword("");
      setReason("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="section-card">
      <div className="section-kicker">Dead-lettered grading jobs</div>
      {message ? <div className="info-banner">{message}</div> : null}
      {error ? <div className="error-banner">{error}</div> : null}

      <label className="field-label" htmlFor="dl-password">Your password (required for each action)</label>
      <input
        id="dl-password"
        className="field-input"
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <input
        className="field-input"
        type="text"
        placeholder="Reason"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />

      <table className="data-table" style={{ marginTop: 16 }}>
        <thead><tr><th>Msg</th><th>Code</th><th>Run</th><th>Answer</th><th>Reads</th><th>Enqueued</th><th /></tr></thead>
        <tbody>
          {jobs.length === 0 ? (
            <tr><td colSpan={7} className="diagnosis-muted">No dead-lettered jobs.</td></tr>
          ) : (
            jobs.map((j) => (
              <tr key={j.msg_id}>
                <td>{j.msg_id}</td>
                <td>{j.code ?? "—"}</td>
                <td>{j.run_id ? j.run_id.slice(0, 8) : "—"}</td>
                <td>{j.answer_upload_id ? j.answer_upload_id.slice(0, 8) : "—"}</td>
                <td>{j.read_ct}</td>
                <td>{new Date(j.enqueued_at).toLocaleString()}</td>
                <td>
                  <button
                    className="btn btn-primary"
                    type="button"
                    disabled={busy !== null}
                    onClick={() => act(j.msg_id, "retry")}
                  >
                    {busy === j.msg_id ? "…" : "Retry"}
                  </button>{" "}
                  <button
                    className="btn btn-secondary"
                    type="button"
                    disabled={busy !== null}
                    onClick={() => act(j.msg_id, "dismiss")}
                  >
                    Dismiss
                  </button>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </section>
  );
}
