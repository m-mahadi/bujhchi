import { CreateAdminForm } from "./create-admin-form";

export default function AdminUsersPage() {
  return (
    <div>
      <div className="results-header">
        <div className="section-kicker">Operations</div>
        <h1 className="serif results-title">Admins</h1>
        <p className="diagnosis-muted">
          Creating an admin requires re-entering your password (step-up) and writes an audit row.
        </p>
      </div>
      <CreateAdminForm />
    </div>
  );
}
