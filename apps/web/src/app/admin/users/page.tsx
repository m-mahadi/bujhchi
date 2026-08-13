import Link from "next/link";
import { notFound } from "next/navigation";

import { loadAdminUsers } from "../../../lib/admin/support-views";
import { adminCreationEnabled } from "../../../lib/auth/founder-admin";
import { CreateAdminForm } from "./create-admin-form";

function date(iso: string): string {
  return new Date(iso).toLocaleString();
}

export default function AdminUsersPage() {
  if (!adminCreationEnabled()) {
    notFound();
  }

  return <AdminUsersContent />;
}

async function AdminUsersContent() {
  const admins = await loadAdminUsers();

  return (
    <div>
      <div className="results-header">
        <div className="section-kicker">Operations</div>
        <h1 className="serif results-title">Admins</h1>
        <p className="diagnosis-muted">
          Creating an admin requires re-entering your password (step-up) and writes an audit row.
        </p>
      </div>

      <section className="section-card">
        <div className="section-kicker">Existing admins</div>
        <table className="data-table">
          <thead><tr><th>Email</th><th>Name</th><th>Status</th><th>Created</th><th>Audit</th></tr></thead>
          <tbody>
            {admins.length === 0 ? (
              <tr><td colSpan={5} className="diagnosis-muted">No admins found.</td></tr>
            ) : (
              admins.map((admin) => (
                <tr key={admin.id}>
                  <td>{admin.email}</td>
                  <td>{admin.full_name}</td>
                  <td>{admin.status}</td>
                  <td>{date(admin.created_at)}</td>
                  <td><Link href={`/admin/audit?admin=${admin.id}`}>Recent audit</Link></td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>

      <CreateAdminForm />
    </div>
  );
}
