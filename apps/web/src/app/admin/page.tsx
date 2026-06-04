import Link from "next/link";

// Block 39 — admin dashboard home. Entry point with lookups + quick links.
export default function AdminHomePage() {
  return (
    <div>
      <div className="results-header">
        <div className="section-kicker">Support</div>
        <h1 className="serif results-title">Admin dashboard</h1>
      </div>

      <div className="home-grid">
        <section className="section-card">
          <div className="section-kicker">Find a teacher</div>
          <form method="get" action="/admin/teachers" className="auth-form">
            <input className="field-input" type="email" name="email" placeholder="teacher@example.com" required />
            <button className="btn btn-primary" type="submit">Look up teacher</button>
          </form>
        </section>

        <section className="section-card">
          <div className="section-kicker">Find a student</div>
          <form method="get" action="/admin/students" className="auth-form">
            <input className="field-input" type="email" name="email" placeholder="student@example.com" required />
            <button className="btn btn-primary" type="submit">Look up student</button>
          </form>
        </section>
      </div>

      <section className="section-card">
        <div className="section-kicker">Operations</div>
        <ul>
          <li><Link href="/admin/fulfillments">Fulfillments needing attention</Link> — paid orders with no credits granted.</li>
          <li><Link href="/admin/dead-letters">Dead-lettered grading jobs</Link> — retry or dismiss.</li>
          <li><Link href="/admin/audit">Audit log</Link> — recent admin actions.</li>
          <li><Link href="/admin/users">Admins</Link> — create a new admin.</li>
        </ul>
      </section>
    </div>
  );
}
