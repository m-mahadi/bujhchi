import Link from "next/link";

import { loadStudentSupportView } from "../../../lib/admin/support-views";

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
        <p className="diagnosis-muted">{data.student.email} · {data.student.account_status}</p>
      </div>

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
