"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { stepUpAndMutate } from "../../../lib/admin/admin-client";

// Founder-admin student support actions: grant free self-practice papers and
// restore the one-time self-practice trial. Both reuse the Block 35 step-up +
// idempotency boundary via stepUpAndMutate.
export function StudentActions({
  studentId,
  hasUsedTrial,
}: {
  studentId: string;
  hasUsedTrial: boolean;
}) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [papers, setPapers] = useState("10");
  const [validityDays, setValidityDays] = useState("365");
  const [paperReason, setPaperReason] = useState("");
  const [trialReason, setTrialReason] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(action: string, fn: () => Promise<void>): Promise<void> {
    setBusy(action);
    setMessage(null);
    setError(null);
    try {
      if (!password) throw new Error("Enter your password to confirm.");
      await fn();
      setPassword("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="section-card">
      <div className="section-kicker">Student support actions</div>
      {message ? <div className="info-banner">{message}</div> : null}
      {error ? <div className="error-banner">{error}</div> : null}

      <label className="field-label" htmlFor="student-password">Your password (required for each action)</label>
      <input
        id="student-password"
        className="field-input"
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />

      <div className="home-grid" style={{ marginTop: 16 }}>
        <div>
          <div className="section-kicker">Grant free papers</div>
          <label className="field-label" htmlFor="grant-papers">Papers</label>
          <input
            id="grant-papers"
            className="field-input"
            type="number"
            min={1}
            max={50}
            value={papers}
            onChange={(e) => setPapers(e.target.value)}
          />
          <label className="field-label" htmlFor="grant-validity">Validity (days)</label>
          <input
            id="grant-validity"
            className="field-input"
            type="number"
            min={1}
            max={3650}
            value={validityDays}
            onChange={(e) => setValidityDays(e.target.value)}
          />
          <input
            className="field-input"
            type="text"
            placeholder="Reason (e.g. free beta grant)"
            value={paperReason}
            onChange={(e) => setPaperReason(e.target.value)}
          />
          <button
            className="btn btn-primary"
            type="button"
            disabled={busy !== null}
            style={{ marginTop: 12 }}
            onClick={() =>
              run("papers", async () => {
                const papersValue = Number(papers);
                if (!Number.isInteger(papersValue) || papersValue <= 0 || papersValue > 50) {
                  throw new Error("Papers must be a whole number between 1 and 50.");
                }
                const validityValue = Number(validityDays);
                if (!Number.isInteger(validityValue) || validityValue <= 0 || validityValue > 3650) {
                  throw new Error("Validity must be a whole number of days between 1 and 3650.");
                }
                if (!paperReason.trim()) throw new Error("A reason is required.");
                const res = await stepUpAndMutate<{
                  papers_granted: number;
                  active_papers_remaining_after: number;
                }>(
                  "/api/v1/admin/paper-pack-grants",
                  { student_id: studentId, papers: papersValue, validity_days: validityValue, reason: paperReason.trim() },
                  password,
                );
                setMessage(`Granted ${res.papers_granted} papers. Active remaining: ${res.active_papers_remaining_after}.`);
                setPaperReason("");
              })
            }
          >
            {busy === "papers" ? "Granting…" : "Grant papers"}
          </button>
        </div>

        <div>
          <div className="section-kicker">Self-practice trial</div>
          <p className="diagnosis-muted">
            Trial currently {hasUsedTrial ? "used" : "available"}. Resetting lets the student retry the free trial
            (e.g. after a failed setup).
          </p>
          <input
            className="field-input"
            type="text"
            placeholder="Reason (e.g. setup failed, restore trial)"
            value={trialReason}
            onChange={(e) => setTrialReason(e.target.value)}
          />
          <button
            className="btn btn-secondary"
            type="button"
            disabled={busy !== null}
            style={{ marginTop: 12 }}
            onClick={() =>
              run("trial", async () => {
                if (!trialReason.trim()) throw new Error("A reason is required.");
                const res = await stepUpAndMutate<{ was_used: boolean }>(
                  "/api/v1/admin/trial-resets",
                  { student_id: studentId, reason: trialReason.trim() },
                  password,
                );
                setMessage(res.was_used ? "Trial restored (was used)." : "Trial reset (was already available).");
                setTrialReason("");
              })
            }
          >
            {busy === "trial" ? "Resetting…" : "Reset trial"}
          </button>
        </div>
      </div>
    </section>
  );
}
