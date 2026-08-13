"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { stepUpAndMutate } from "../../../lib/admin/admin-client";

type RefundableOrder = { id: string; label: string };

export function TeacherActions({
  teacherId,
  teacherName,
  teacherEmail,
  refundableOrders,
  realGradingEnabled,
}: {
  teacherId: string;
  teacherName: string;
  teacherEmail: string;
  refundableOrders: RefundableOrder[];
  realGradingEnabled: boolean;
}) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [amount, setAmount] = useState("");
  const [grantReason, setGrantReason] = useState("");
  const [planDays, setPlanDays] = useState("30");
  const [planReason, setPlanReason] = useState("");
  const [orderId, setOrderId] = useState(refundableOrders[0]?.id ?? "");
  const [refundReason, setRefundReason] = useState("");
  const [refundConfirmed, setRefundConfirmed] = useState(false);
  const [flagEnabled, setFlagEnabled] = useState(realGradingEnabled);
  const [flagConfirmed, setFlagConfirmed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setFlagEnabled(realGradingEnabled);
    setFlagConfirmed(false);
  }, [realGradingEnabled]);

  useEffect(() => {
    if (refundableOrders.length === 0) {
      if (orderId) setOrderId("");
      setRefundConfirmed(false);
      return;
    }
    if (!refundableOrders.some((order) => order.id === orderId)) {
      setOrderId(refundableOrders[0]?.id ?? "");
      setRefundConfirmed(false);
    }
  }, [orderId, refundableOrders]);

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

  const selectedOrder = refundableOrders.find((order) => order.id === orderId) ?? null;
  const nextFlagEnabled = !flagEnabled;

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
          <div className="section-kicker">Grant beta access</div>
          <p className="diagnosis-muted">Activates the plan gate (create assignments) without bundling credits.</p>
          <input
            className="field-input"
            type="number"
            min={1}
            max={365}
            placeholder="Days (default 30)"
            value={planDays}
            onChange={(e) => setPlanDays(e.target.value)}
          />
          <input
            className="field-input"
            type="text"
            placeholder="Reason"
            value={planReason}
            onChange={(e) => setPlanReason(e.target.value)}
          />
          <button
            className="btn btn-primary"
            type="button"
            disabled={busy !== null}
            onClick={() =>
              run("plan", async () => {
                const days = Number(planDays);
                if (!Number.isInteger(days) || days <= 0 || days > 365) throw new Error("Days must be 1–365.");
                if (!planReason.trim()) throw new Error("A reason is required.");
                const res = await stepUpAndMutate<{ expires_at: string }>(
                  "/api/v1/admin/plan-grants",
                  { teacher_id: teacherId, validity_days: days, reason: planReason.trim() },
                  password,
                );
                setMessage(`Beta access granted until ${new Date(res.expires_at).toLocaleString()}.`);
                setPlanReason("");
              })
            }
          >
            {busy === "plan" ? "Granting…" : "Grant access"}
          </button>
        </div>

        <div>
          <div className="section-kicker">Refund an order</div>
          {refundableOrders.length === 0 ? (
            <p className="diagnosis-muted">No refundable (paid) orders.</p>
          ) : (
            <>
              <select
                className="field-input"
                value={orderId}
                onChange={(e) => {
                  setOrderId(e.target.value);
                  setRefundConfirmed(false);
                }}
              >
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
              <label className="field-label">
                <input
                  type="checkbox"
                  checked={refundConfirmed}
                  onChange={(e) => setRefundConfirmed(e.target.checked)}
                  disabled={busy !== null || !selectedOrder}
                />{" "}
                Confirm refund for {selectedOrder?.label ?? "the selected order"}.
              </label>
              <button
                className="btn btn-secondary"
                type="button"
                disabled={busy !== null || !refundConfirmed}
                onClick={() =>
                  run("refund", async () => {
                    if (!selectedOrder) throw new Error("Choose an order to refund.");
                    if (!refundReason.trim()) throw new Error("A reason is required.");
                    await stepUpAndMutate(
                      "/api/v1/admin/refunds",
                      { purchase_order_id: selectedOrder.id, reason: refundReason.trim() },
                      password,
                    );
                    setMessage(`Order ${selectedOrder.id.slice(0, 8)} refunded.`);
                    setRefundReason("");
                    setRefundConfirmed(false);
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
            Currently {flagEnabled ? "enabled" : "disabled"} for this teacher.
          </p>
          <label className="field-label">
            <input
              type="checkbox"
              checked={flagConfirmed}
              onChange={(e) => setFlagConfirmed(e.target.checked)}
              disabled={busy !== null}
            />{" "}
            Confirm {nextFlagEnabled ? "enabling" : "disabling"} real grading for {teacherName} ({teacherEmail}).
            {nextFlagEnabled ? " Future grading may use paid AI." : ""}
          </label>
          <button
            className="btn btn-secondary"
            type="button"
            disabled={busy !== null || !flagConfirmed}
            onClick={() =>
              run("flag", async () => {
                await stepUpAndMutate(
                  "/api/v1/admin/feature-flags",
                  { teacher_id: teacherId, flag_key: "real_grading", enabled: nextFlagEnabled },
                  password,
                );
                setFlagEnabled(nextFlagEnabled);
                setFlagConfirmed(false);
                setMessage(`Real grading ${nextFlagEnabled ? "enabled" : "disabled"}.`);
              })
            }
          >
            {busy === "flag" ? "Saving…" : flagEnabled ? "Disable real grading" : "Enable real grading"}
          </button>
        </div>
      </div>
    </section>
  );
}
