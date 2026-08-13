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

type DeadLetterAction = "retry" | "dismiss";
type BusyAction = { msgId: number; action: DeadLetterAction };
type PendingConfirmation = BusyAction & { reason: string };

export function DeadLetterActions({ jobs }: { jobs: DeadLetterRow[] }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<BusyAction | null>(null);
  const [confirming, setConfirming] = useState<PendingConfirmation | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function actionLabel(action: DeadLetterAction): string {
    return action === "retry" ? "Retry" : "Dismiss";
  }

  function isBusy(msgId: number, action: DeadLetterAction): boolean {
    return busy?.msgId === msgId && busy.action === action;
  }

  function beginConfirm(msgId: number, action: DeadLetterAction): void {
    setMessage(null);
    setError(null);
    setConfirming(null);
    const actionReason = reason.trim();
    if (!actionReason) {
      setError("A reason is required.");
      return;
    }
    setConfirming({ msgId, action, reason: actionReason });
  }

  async function act(confirmation: PendingConfirmation): Promise<void> {
    setBusy({ msgId: confirmation.msgId, action: confirmation.action });
    setMessage(null);
    setError(null);
    try {
      if (!password) throw new Error("Enter your password to confirm.");
      await stepUpAndMutate(
        `/api/v1/admin/dead-letters/${confirmation.msgId}/${confirmation.action}`,
        { reason: confirmation.reason },
        password,
      );
      setMessage(`Job ${confirmation.msgId} ${confirmation.action === "retry" ? "re-queued" : "dismissed"}.`);
      setPassword("");
      setReason("");
      setConfirming(null);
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
                    onClick={() => beginConfirm(j.msg_id, "retry")}
                  >
                    {isBusy(j.msg_id, "retry") ? "Retrying..." : "Retry"}
                  </button>{" "}
                  <button
                    className="btn btn-secondary"
                    type="button"
                    disabled={busy !== null}
                    onClick={() => beginConfirm(j.msg_id, "dismiss")}
                  >
                    {isBusy(j.msg_id, "dismiss") ? "Dismissing..." : "Dismiss"}
                  </button>
                  {confirming?.msgId === j.msg_id ? (
                    <div style={{ marginTop: 8 }}>
                      <p className="diagnosis-muted">
                        Confirm {actionLabel(confirming.action).toLowerCase()} for msg {confirming.msgId}. Reason:{" "}
                        {confirming.reason}
                      </p>
                      <button
                        className="btn btn-secondary"
                        type="button"
                        disabled={busy !== null}
                        onClick={() => act(confirming)}
                      >
                        Confirm {actionLabel(confirming.action)}
                      </button>{" "}
                      <button
                        className="btn btn-secondary"
                        type="button"
                        disabled={busy !== null}
                        onClick={() => setConfirming(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : null}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </section>
  );
}
