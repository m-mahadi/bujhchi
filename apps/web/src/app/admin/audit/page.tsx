import { loadAuditLog } from "../../../lib/admin/support-views";

function date(iso: string): string {
  return new Date(iso).toLocaleString();
}

export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<{ target?: string; admin?: string }>;
}) {
  const { target, admin } = await searchParams;
  const entries = await loadAuditLog({
    ...(target ? { targetId: target } : {}),
    ...(!target && admin ? { adminId: admin } : {}),
  });

  return (
    <div>
      <div className="results-header">
        <div className="section-kicker">Operations</div>
        <h1 className="serif results-title">Audit log</h1>
        {target ? <p className="diagnosis-muted">Filtered to entity {target}</p> : null}
      </div>

      <section className="section-card">
        <table className="data-table">
          <thead><tr><th>When</th><th>Action</th><th>Target</th><th>Admin</th><th>Notes</th></tr></thead>
          <tbody>
            {entries.length === 0 ? (
              <tr><td colSpan={5} className="diagnosis-muted">No audit entries.</td></tr>
            ) : (
              entries.map((e) => (
                <tr key={e.id}>
                  <td>{date(e.created_at)}</td>
                  <td>{e.action_type}</td>
                  <td>{e.target_entity_type ?? "—"} {e.target_entity_id ? e.target_entity_id.slice(0, 8) : ""}</td>
                  <td>{e.admin_user_id ? e.admin_user_id.slice(0, 8) : "system/teacher"}</td>
                  <td>{e.notes ?? "—"}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
