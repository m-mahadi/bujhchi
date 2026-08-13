import Link from "next/link";

import { loadFulfillmentsNeedingAttention } from "../../../lib/admin/support-views";

function taka(paisa: number): string {
  return `৳${(paisa / 100).toFixed(2)}`;
}

function date(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString() : "—";
}

export default async function AdminFulfillmentsPage() {
  const data = await loadFulfillmentsNeedingAttention();

  return (
    <div>
      <div className="results-header">
        <div className="section-kicker">Operations</div>
        <h1 className="serif results-title">Fulfillments needing attention</h1>
      </div>

      <section className="section-card">
        <div className="section-kicker">Paid orders without a fulfillment</div>
        <p className="diagnosis-muted">
          These teachers paid but no credits/plan was granted. Look up the teacher to grant manually.
        </p>
        <table className="data-table">
          <thead><tr><th>Order</th><th>Teacher</th><th>Account</th><th>Type</th><th>Amount</th><th>Paid</th></tr></thead>
          <tbody>
            {data.paid_orders_without_fulfillment.length === 0 ? (
              <tr><td colSpan={6} className="diagnosis-muted">None — all paid orders are fulfilled.</td></tr>
            ) : (
              data.paid_orders_without_fulfillment.map((o) => (
                <tr key={o.id}>
                  <td><code style={{ userSelect: "all" }}>{o.id}</code></td>
                  <td>
                    {o.teacher_full_name ?? "Unknown teacher"}
                    <br />
                    <span className="diagnosis-muted">{o.teacher_email ?? o.teacher_id ?? "—"}</span>
                  </td>
                  <td>
                    {o.teacher_email ? (
                      <Link href={`/admin/teachers?email=${encodeURIComponent(o.teacher_email)}`}>Open teacher</Link>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td>{o.purchase_type}</td>
                  <td>{taka(o.amount_paisa)}</td>
                  <td>{date(o.paid_at)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>

      <section className="section-card">
        <div className="section-kicker">Fulfillments pending or failed</div>
        <table className="data-table">
          <thead><tr><th>Fulfillment</th><th>Order</th><th>Type</th><th>Status</th><th>Created</th></tr></thead>
          <tbody>
            {data.failed_fulfillments.length === 0 ? (
              <tr><td colSpan={5} className="diagnosis-muted">None.</td></tr>
            ) : (
              data.failed_fulfillments.map((f) => (
                <tr key={f.id}>
                  <td>{f.id.slice(0, 8)}</td>
                  <td>{f.purchase_order_id.slice(0, 8)}</td>
                  <td>{f.fulfillment_type}</td>
                  <td>{f.status}</td>
                  <td>{date(f.created_at)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
