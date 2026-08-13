import Link from "next/link";

import { loadTeacherSupportView } from "../../../lib/admin/support-views";
import { TeacherActions } from "./teacher-actions";

function taka(paisa: number): string {
  return `৳${(paisa / 100).toFixed(2)}`;
}

function date(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString() : "—";
}

export default async function AdminTeacherPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string }>;
}) {
  const { email } = await searchParams;

  if (!email) {
    return (
      <section className="section-card">
        <div className="section-kicker">Teacher lookup</div>
        <form method="get" action="/admin/teachers" className="auth-form">
          <input className="field-input" type="email" name="email" placeholder="teacher@example.com" required />
          <button className="btn btn-primary" type="submit">Look up teacher</button>
        </form>
      </section>
    );
  }

  const result = await loadTeacherSupportView(email);
  if (result.status === "not_found") {
    return (
      <section className="section-card">
        <div className="section-kicker">Teacher lookup</div>
        <p className="diagnosis-muted">No teacher found for <strong>{email}</strong>.</p>
        <Link href="/admin/teachers">Search again</Link>
      </section>
    );
  }

  const { data } = result;
  const realGradingEnabled = data.feature_flags.some(
    (f) => f.flag_key === "real_grading" && f.enabled,
  );
  const refundableOrders = data.orders
    .filter((o) => o.status === "paid")
    .map((o) => ({
      id: o.id,
      label: `Order ${o.id.slice(0, 8)} (${o.id}) · ${o.purchase_type} · ${taka(o.amount_paisa)} · ${date(o.paid_at)}`,
    }));

  return (
    <div>
      <div className="results-header">
        <div className="section-kicker">Teacher</div>
        <h1 className="serif results-title">{data.teacher.full_name}</h1>
        <p className="diagnosis-muted">
          {data.teacher.email} · {data.teacher.account_status} · spendable {data.spendable_balance}
        </p>
      </div>

      <section className="section-card">
        <div className="section-kicker">Orders</div>
        <table className="data-table">
          <thead>
            <tr><th>Type</th><th>Amount</th><th>Status</th><th>Paid</th><th>Credits granted?</th></tr>
          </thead>
          <tbody>
            {data.orders.length === 0 ? (
              <tr><td colSpan={5} className="diagnosis-muted">No orders.</td></tr>
            ) : (
              data.orders.map((o) => (
                <tr key={o.id}>
                  <td>{o.purchase_type}</td>
                  <td>{taka(o.amount_paisa)}</td>
                  <td>{o.status}</td>
                  <td>{date(o.paid_at)}</td>
                  <td>{o.status === "paid" ? (o.has_fulfillment ? "yes" : "NO — needs grant") : "—"}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>

      <section className="section-card">
        <div className="section-kicker">Plan periods</div>
        <table className="data-table">
          <thead><tr><th>Status</th><th>Started</th><th>Expires</th><th>Included</th><th>Revoked</th></tr></thead>
          <tbody>
            {data.plan_periods.length === 0 ? (
              <tr><td colSpan={5} className="diagnosis-muted">No plan periods.</td></tr>
            ) : (
              data.plan_periods.map((p) => (
                <tr key={p.id}>
                  <td>{p.status}</td><td>{date(p.started_at)}</td><td>{date(p.expires_at)}</td>
                  <td>{p.included_credits_granted}</td><td>{date(p.revoked_at)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>

      <section className="section-card">
        <div className="section-kicker">Credit lots</div>
        <table className="data-table">
          <thead><tr><th>Origin</th><th>Granted</th><th>Remaining</th><th>Status</th><th>Expires</th></tr></thead>
          <tbody>
            {data.credit_lots.length === 0 ? (
              <tr><td colSpan={5} className="diagnosis-muted">No credit lots.</td></tr>
            ) : (
              data.credit_lots.map((l) => (
                <tr key={l.id}>
                  <td>{l.origin}</td><td>{l.granted_amount}</td><td>{l.remaining_amount}</td>
                  <td>{l.status}</td><td>{date(l.expires_at)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>

      <section className="section-card">
        <div className="section-kicker">Recent deliveries</div>
        <table className="data-table">
          <thead><tr><th>Delivery</th><th>Status</th><th>Deadline</th></tr></thead>
          <tbody>
            {data.deliveries.length === 0 ? (
              <tr><td colSpan={3} className="diagnosis-muted">No deliveries.</td></tr>
            ) : (
              data.deliveries.map((d) => (
                <tr key={d.id}>
                  <td><Link href={`/teacher/deliveries/${d.id}/results`}>{d.id.slice(0, 8)}</Link></td>
                  <td>{d.status}</td><td>{date(d.deadline)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>

      <TeacherActions
        teacherId={data.teacher.id}
        teacherName={data.teacher.full_name}
        teacherEmail={data.teacher.email}
        refundableOrders={refundableOrders}
        realGradingEnabled={realGradingEnabled}
      />

      <p style={{ marginTop: 16 }}>
        <Link href={`/admin/audit?target=${data.teacher.id}`}>View audit log for this teacher →</Link>
      </p>
    </div>
  );
}
