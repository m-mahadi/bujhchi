"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { stepUpAndMutate } from "../../../lib/admin/admin-client";

type RefundableOrder = { id: string; label: string };

export function TeacherActions({
  teacherId,
  refundableOrders,
  realGradingEnabled,
}: {
  teacherId: string;
  refundableOrders: RefundableOrder[];
  realGradingEnabled: boolean;
}) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [amount, setAmount] = useState("");
  const [grantReason, setGrantReason] = useState("");
  const [orderId, setOrderId] = useState(refundableOrders[0]?.id ?? "");
  const [refundReason, setRefundReason] = useState("");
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
      <div className="section-kicker">Admin actions</div>
      {message ? <div className="info-banner">{message}</div> : null}
      {error ? <div className="error-banner">{error}</div> : null}

      <label className="field-label" htmlFor="admin-password">Your password (required for each action)</label>
      <input
        id="admin-password"
        className="field-input"
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />

      <div className="home-grid" style={{ marginTop: 16 }}>
        <div>
          <div className="section-kicker">Grant credits</div>
          <input
            className="field-input"
            type="number"
            min={1}
            placeholder="Amount"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
          <input
            className="field-input"
            type="text"
            placeholder="Reason"
            value={grantReason}
            onChange={(e) => setGrantReason(e.target.value)}
          />
          <button
            className="btn btn-primary"
            type="button"
            disabled={busy !== null}
            onClick={() =>
              run("grant", async () => {
                const value = Number(amount);
                if (!Number.isInteger(value) || value <= 0) throw new Error("Amount must be a positive integer.");
                if (!grantReason.trim()) throw new Error("A reason is required.");
                const res = await stepUpAndMutate<{ granted_amount: number }>(
                  "/api/v1/admin/credit-grants",
                  { teacher_id: teacherId, amount: value, reason: grantReason.trim() },
                  password,
                );
                setMessage(`Granted ${res.granted_amount} credits.`);
                setAmount("");
                setGrantReason("");
              })
            }
          >
            {busy === "grant" ? "Granting…" : "Grant"}
          </button>
        </div>

        <div>
          <div className="section-kicker">Refund an order</div>
          {refundableOrders.length === 0 ? (
            <p className="diagnosis-muted">No refundable (paid) orders.</p>
          ) : (
            <>
              <select className="field-input" value={orderId} onChange={(e) => setOrderId(e.target.value)}>
                {refundableOrders.map((o) => (
                  <option key={o.id} value={o.id}>{o.label}</option>
                ))}
              </select>
              <input
                className="field-input"
                type="text"
                placeholder="Reason"
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
              />
              <button
                className="btn btn-secondary"
                type="button"
                disabled={busy !== null}
                onClick={() =>
                  run("refund", async () => {
                    if (!orderId) throw new Error("Choose an order to refund.");
                    if (!refundReason.trim()) throw new Error("A reason is required.");
                    await stepUpAndMutate(
                      "/api/v1/admin/refunds",
                      { purchase_order_id: orderId, reason: refundReason.trim() },
                      password,
                    );
                    setMessage("Order refunded.");
                    setRefundReason("");
                  })
                }
              >
                {busy === "refund" ? "Refunding…" : "Refund"}
              </button>
            </>
          )}
        </div>

        <div>
          <div className="section-kicker">Real grading</div>
          <p className="diagnosis-muted">
            Currently {realGradingEnabled ? "enabled" : "disabled"} for this teacher.
          </p>
          <button
            className="btn btn-secondary"
            type="button"
            disabled={busy !== null}
            onClick={() =>
              run("flag", async () => {
                const next = !realGradingEnabled;
                await stepUpAndMutate(
                  "/api/v1/admin/feature-flags",
                  { teacher_id: teacherId, flag_key: "real_grading", enabled: next },
                  password,
                );
                setMessage(`Real grading ${next ? "enabled" : "disabled"}.`);
              })
            }
          >
            {busy === "flag" ? "Saving…" : realGradingEnabled ? "Disable real grading" : "Enable real grading"}
          </button>
        </div>
      </div>
    </section>
  );
}
