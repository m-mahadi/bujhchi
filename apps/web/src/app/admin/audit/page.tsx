import Link from "next/link";

import { loadAuditLog, type AuditLogEntry } from "../../../lib/admin/support-views";

const LIMIT_OPTIONS = [25, 50, 100, 200];

function date(iso: string): string {
  return new Date(iso).toLocaleString();
}

function parseLimit(raw: string | undefined): number {
  const value = Number(raw);
  return LIMIT_OPTIONS.includes(value) ? value : 50;
}

function parsePage(raw: string | undefined): number {
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : 1;
}

function auditHref(params: { target?: string; admin?: string; limit: number; page: number }): string {
  const query = new URLSearchParams();
  if (params.target) query.set("target", params.target);
  if (!params.target && params.admin) query.set("admin", params.admin);
  query.set("limit", String(params.limit));
  query.set("page", String(params.page));
  return `/admin/audit?${query.toString()}`;
}

function CopyableId({ id }: { id: string }) {
  return <code style={{ userSelect: "all" }}>{id}</code>;
}

function targetLookupHref(entry: AuditLogEntry): string | null {
  if (!entry.target_entity_id) return null;
  if (entry.target_entity_type === "teacher" && entry.target_email) {
    return `/admin/teachers?email=${encodeURIComponent(entry.target_email)}`;
  }
  if (entry.target_entity_type === "student" && entry.target_email) {
    return `/admin/students?email=${encodeURIComponent(entry.target_email)}`;
  }
  if (["admin", "admin_user"].includes(entry.target_entity_type ?? "")) {
    return auditHref({ admin: entry.target_entity_id, limit: 50, page: 1 });
  }
  return null;
}

export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<{ target?: string; admin?: string; limit?: string; page?: string }>;
}) {
  const { target, admin, limit: limitRaw, page: pageRaw } = await searchParams;
  const limit = parseLimit(limitRaw);
  const page = parsePage(pageRaw);
  const entries = await loadAuditLog({
    ...(target ? { targetId: target } : {}),
    ...(!target && admin ? { adminId: admin } : {}),
    limit,
    offset: (page - 1) * limit,
  });
  const hasPrevious = page > 1;
  const hasNext = entries.length === limit;

  return (
    <div>
      <div className="results-header">
        <div className="section-kicker">Operations</div>
        <h1 className="serif results-title">Audit log</h1>
        <p className="diagnosis-muted">
          Showing latest {entries.length} row{entries.length === 1 ? "" : "s"} on page {page}, {limit} per page.
        </p>
        {target ? <p className="diagnosis-muted">Filtered to entity <CopyableId id={target} /></p> : null}
        {!target && admin ? <p className="diagnosis-muted">Filtered to admin <CopyableId id={admin} /></p> : null}
      </div>

      <section className="section-card">
        <form method="get" action="/admin/audit" className="auth-form" style={{ marginBottom: 16 }}>
          <input className="field-input" type="text" name="target" placeholder="Target entity ID" defaultValue={target ?? ""} />
          <input className="field-input" type="text" name="admin" placeholder="Admin user ID" defaultValue={admin ?? ""} />
          <select className="field-input" name="limit" defaultValue={String(limit)}>
            {LIMIT_OPTIONS.map((option) => (
              <option key={option} value={option}>Latest {option}</option>
            ))}
          </select>
          <button className="btn btn-primary" type="submit">Filter</button>
          <Link className="btn btn-secondary" href="/admin/audit">Clear</Link>
        </form>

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
                  <td>
                    {e.target_entity_type ?? "—"}
                    {e.target_entity_id ? (
                      <>
                        <br />
                        <CopyableId id={e.target_entity_id} />
                      </>
                    ) : null}
                    {e.target_full_name || e.target_email ? (
                      <>
                        <br />
                        {e.target_full_name ?? "Unknown name"} · {e.target_email ?? "no email"}
                      </>
                    ) : null}
                    {targetLookupHref(e) ? (
                      <>
                        <br />
                        <Link href={targetLookupHref(e) ?? "#"}>Open target</Link>
                      </>
                    ) : null}
                  </td>
                  <td>
                    {e.admin_user_id ? (
                      <>
                        <CopyableId id={e.admin_user_id} />
                        {e.admin_full_name || e.admin_email ? (
                          <>
                            <br />
                            {e.admin_full_name ?? "Unknown admin"} · {e.admin_email ?? "no email"}
                          </>
                        ) : null}
                        <br />
                        <Link href={auditHref({ admin: e.admin_user_id, limit, page: 1 })}>Admin audit</Link>
                      </>
                    ) : (
                      "system/teacher"
                    )}
                  </td>
                  <td>{e.notes ?? "—"}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        <div style={{ display: "flex", gap: 12, marginTop: 16 }}>
          {hasPrevious ? (
            <Link className="btn btn-secondary" href={auditHref({ target, admin, limit, page: page - 1 })}>Previous</Link>
          ) : null}
          {hasNext ? (
            <Link className="btn btn-secondary" href={auditHref({ target, admin, limit, page: page + 1 })}>Next</Link>
          ) : null}
        </div>
      </section>
    </div>
  );
}
