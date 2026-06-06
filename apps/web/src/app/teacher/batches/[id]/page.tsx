import Link from "next/link";
import { notFound } from "next/navigation";

import { TeacherTopBar } from "../../../../components/teacher-top-bar";
import { requireSession } from "../../../../lib/auth/require-session";
import { loadBatchDetail } from "../../../../lib/teacher/batch-detail";
import { JoinCodePanel, PendingRequests } from "./batch-client";

function deliveryStatusLabel(status: string): string {
  switch (status) {
    case "open":
    case "published":
      return "Open";
    case "processing":
      return "Grading";
    case "held":
      return "Held";
    case "completed":
      return "Completed";
    case "closed":
      return "Closed";
    default:
      return status;
  }
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "—";
  return new Date(ms).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default async function BatchDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { supabase, session } = await requireSession({ allow: ["teacher", "admin"] });

  const teacher = await supabase
    .from("teachers")
    .select("id, full_name")
    .eq("auth_user_id", session.userId)
    .maybeSingle();

  if (teacher.error || !teacher.data?.id) {
    notFound();
  }

  const batch = await loadBatchDetail(teacher.data.id, id);
  if (!batch) {
    notFound();
  }

  return (
    <div className="page-shell">
      <TeacherTopBar teacherName={teacher.data.full_name} />

      <main className="app-content detail-content">
        <div className="detail-breadcrumb">
          <Link href="/teacher/home">← Home</Link>
        </div>

        <header className="detail-header detail-header-row">
          <div>
            <div className="section-kicker">Batch</div>
            <h1 className="serif detail-title">{batch.name}</h1>
            <p className="detail-sub">
              {batch.subject} · {batch.roster.length} student{batch.roster.length === 1 ? "" : "s"}
              {batch.pending.length > 0 ? ` · ${batch.pending.length} pending` : ""}
            </p>
            {batch.description ? <p className="detail-desc">{batch.description}</p> : null}
          </div>
          <Link href={`/teacher/batches/${batch.id}/progress`} className="btn btn-ghost btn-sm">
            Batch progress →
          </Link>
        </header>

        <div className="detail-grid">
          <div className="detail-col">
            <section className="section-card">
              <JoinCodePanel batchId={batch.id} joinCode={batch.join_code} />
            </section>

            <section className="section-card">
              <div className="section-head">
                <div>
                  <div className="section-kicker">Join requests</div>
                  <h2 className="serif section-title">Students waiting to be accepted</h2>
                </div>
              </div>
              <PendingRequests batchId={batch.id} pending={batch.pending} />
            </section>

            <section className="section-card">
              <div className="section-head">
                <div>
                  <div className="section-kicker">Roster</div>
                  <h2 className="serif section-title">Active students</h2>
                </div>
              </div>
              {batch.roster.length === 0 ? (
                <div className="empty-state">No students yet. Share the join code above.</div>
              ) : (
                <div className="roster-list">
                  {batch.roster.map((s) =>
                    s.student_id ? (
                      <Link
                        key={s.enrollment_id}
                        href={`/teacher/students/${s.student_id}/batches/${batch.id}`}
                        className="roster-row roster-row-link"
                      >
                        <span className="roster-name">{s.student_name}</span>
                        <span className="roster-meta">
                          joined {formatDate(s.joined_at)}
                          <span className="roster-chevron" aria-hidden="true">›</span>
                        </span>
                      </Link>
                    ) : (
                      <div key={s.enrollment_id} className="roster-row">
                        <span className="roster-name">{s.student_name}</span>
                        <span className="roster-meta">joined {formatDate(s.joined_at)}</span>
                      </div>
                    ),
                  )}
                </div>
              )}
            </section>
          </div>

          <div className="detail-col">
            <section className="section-card">
              <div className="section-head">
                <div>
                  <div className="section-kicker">Deliveries</div>
                  <h2 className="serif section-title">Assignments sent to this batch</h2>
                </div>
              </div>
              {batch.deliveries.length === 0 ? (
                <div className="empty-state">
                  Nothing delivered yet. Create an assignment, then deliver it to this batch.
                </div>
              ) : (
                <div className="delivery-list">
                  {batch.deliveries.map((d) => (
                    <Link
                      key={d.delivery_id}
                      href={`/teacher/deliveries/${d.delivery_id}/results`}
                      className="delivery-row"
                    >
                      <div className="delivery-copy">
                        <span className="delivery-title">{d.assignment_title}</span>
                        <span className="delivery-meta">due {formatDate(d.deadline)}</span>
                      </div>
                      <span className={`status-pill status-${d.status}`}>
                        {deliveryStatusLabel(d.status)}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
