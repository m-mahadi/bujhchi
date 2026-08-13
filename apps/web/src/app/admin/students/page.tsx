import Link from "next/link";

import { loadStudentSupportView } from "../../../lib/admin/support-views";
import { StudentActions } from "./student-actions";

function date(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString() : "—";
}

export default async function AdminStudentPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string }>;
}) {
  const { email } = await searchParams;

  if (!email) {
    return (
      <section className="section-card">
        <div className="section-kicker">Student lookup</div>
        <form method="get" action="/admin/students" className="auth-form">
          <input className="field-input" type="email" name="email" placeholder="student@example.com" required />
          <button className="btn btn-primary" type="submit">Look up student</button>
        </form>
      </section>
    );
  }

  const result = await loadStudentSupportView(email);
  if (result.status === "not_found") {
    return (
      <section className="section-card">
        <div className="section-kicker">Student lookup</div>
        <p className="diagnosis-muted">No student found for <strong>{email}</strong>.</p>
        <Link href="/admin/students">Search again</Link>
      </section>
    );
  }

  const { data } = result;

  return (
    <div>
      <div className="results-header">
        <div className="section-kicker">Student</div>
        <h1 className="serif results-title">{data.student.full_name}</h1>
        <p className="diagnosis-muted">
          {data.student.email} · {data.student.account_status} · {data.active_papers_remaining} active papers ·
          trial {data.student.has_used_trial ? "used" : "available"}
          {data.failed_self_practice_count > 0 ? ` · ${data.failed_self_practice_count} failed setup` : ""}
        </p>
      </div>

      <section className="section-card">
        <div className="section-kicker">Paper packs</div>
        <table className="data-table">
          <thead>
            <tr><th>Source</th><th>Purchased</th><th>Remaining</th><th>Status</th><th>Granted</th><th>Expires</th></tr>
          </thead>
          <tbody>
            {data.paper_packs.length === 0 ? (
              <tr><td colSpan={6} className="diagnosis-muted">No paper packs.</td></tr>
            ) : (
              data.paper_packs.map((p) => (
                <tr key={p.id}>
                  <td>{p.purchase_order_id ? "purchase" : "admin grant"}</td>
                  <td>{p.papers_purchased}</td>
                  <td>{p.papers_remaining}</td>
                  <td>{p.status}</td>
                  <td>{date(p.purchased_at)}</td>
                  <td>{date(p.expires_at)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>

      <section className="section-card">
        <div className="section-kicker">Self-practice sessions</div>
        <table className="data-table">
          <thead>
            <tr><th>Session</th><th>Funding</th><th>Setup</th><th>Status</th><th>Created</th></tr>
          </thead>
          <tbody>
            {data.self_practice_sessions.length === 0 ? (
              <tr><td colSpan={5} className="diagnosis-muted">No self-practice sessions.</td></tr>
            ) : (
              data.self_practice_sessions.map((s) => (
                <tr key={s.id}>
                  <td>{s.id.slice(0, 8)}</td>
                  <td>{s.funding_type}</td>
                  <td>{s.setup_status}</td>
                  <td>{s.status}</td>
                  <td>{date(s.created_at)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>

      <StudentActions studentId={data.student.id} hasUsedTrial={data.student.has_used_trial} />

      <section className="section-card">
        <div className="section-kicker">Enrollments</div>
        <table className="data-table">
          <thead><tr><th>Batch</th><th>Status</th><th>Joined</th></tr></thead>
          <tbody>
            {data.enrollments.length === 0 ? (
              <tr><td colSpan={3} className="diagnosis-muted">No enrollments.</td></tr>
            ) : (
              data.enrollments.map((e) => (
                <tr key={e.id}><td>{e.batch_name}</td><td>{e.status}</td><td>{date(e.joined_at)}</td></tr>
              ))
            )}
          </tbody>
        </table>
      </section>

      <section className="section-card">
        <div className="section-kicker">Submissions</div>
        <table className="data-table">
          <thead><tr><th>Submission</th><th>Status</th><th>Created</th></tr></thead>
          <tbody>
            {data.submissions.length === 0 ? (
              <tr><td colSpan={3} className="diagnosis-muted">No submissions.</td></tr>
            ) : (
              data.submissions.map((s) => (
                <tr key={s.id}><td>{s.id.slice(0, 8)}</td><td>{s.status}</td><td>{date(s.created_at)}</td></tr>
              ))
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
