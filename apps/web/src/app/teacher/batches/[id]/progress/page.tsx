import Link from "next/link";
import { notFound } from "next/navigation";

import { TeacherTopBar } from "../../../../../components/teacher-top-bar";
import { requireSession } from "../../../../../lib/auth/require-session";
import { loadBatchDetail } from "../../../../../lib/teacher/batch-detail";
import { loadDeliveryFullResults } from "../../../../../lib/teacher/full-results";

type PageProps = { params: Promise<{ id: string }> };

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "—";
  return new Date(ms).toLocaleString(undefined, { day: "numeric", month: "short" });
}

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
    case "cancelled":
      return "Cancelled";
    default:
      return "Not ready";
  }
}

function deliveryStatusClass(status: string): string {
  switch (status) {
    case "open":
    case "published":
      return "status-open";
    case "processing":
      return "status-processing";
    case "held":
    case "failed":
      return "status-held";
    case "completed":
      return "status-completed";
    case "cancelled":
      return "status-draft";
    default:
      return "status-draft";
  }
}

export default async function BatchProgressPage({ params }: PageProps) {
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

  const batchResult = await loadBatchDetail(teacher.data.id, id);
  if (batchResult.status !== "ok") {
    notFound();
  }
  const batch = batchResult.data;
  const deliveryLoadFailed = batchResult.partial_errors.includes("deliveries");

  // Oldest → newest, so the trend reads left-to-right over time.
  const ordered = batch.deliveries
    .slice()
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));

  const withResults = await Promise.all(
    ordered.map(async (d) => {
      if (d.status !== "completed") {
        return { ...d, percent: null as number | null, submitted: null as number | null };
      }
      const res = await loadDeliveryFullResults(d.delivery_id, teacher.data!.id);
      if (res.status !== "ok" || res.data.graded_average === null || res.data.total_max_marks === 0) {
        return { ...d, percent: null, submitted: res.status === "ok" ? res.data.submitted_count : null };
      }
      const percent = Math.round((res.data.graded_average / res.data.total_max_marks) * 100);
      return { ...d, percent, submitted: res.data.submitted_count };
    }),
  );

  const graded = withResults.filter((d) => d.percent !== null);
  const batchAverage =
    graded.length > 0
      ? Math.round(graded.reduce((s, d) => s + (d.percent ?? 0), 0) / graded.length)
      : null;

  return (
    <div className="page-shell teacher-shell">
      <TeacherTopBar teacherName={teacher.data.full_name} active="home" />
      <main className="app-content teacher-page teacher-page--wide">
        <div className="teacher-page-backlink">
          <Link href={`/teacher/batches/${batch.id}`}>← {batch.name}</Link>
        </div>

        <header className="detail-header detail-header-row bprog-head">
          <div>
            <span className="pill">{batch.subject}</span>
            <h1 className="serif detail-title bprog-title">{batch.name}</h1>
            <p className="detail-sub">Class average across delivered assignments, over time.</p>
          </div>
          <div className="bprog-stats">
            <div className="bprog-stat">
              <span className="serif bprog-stat-num">{batch.roster.length}</span>
              <span className="bprog-stat-label">Students</span>
            </div>
            <div className="bprog-stat">
              <span className="serif bprog-stat-num">{graded.length}</span>
              <span className="bprog-stat-label">Graded</span>
            </div>
            <div className="bprog-stat">
              <span className="serif bprog-stat-num">
                {batchAverage === null ? "—" : `${batchAverage}%`}
              </span>
              <span className="bprog-stat-label">Batch average</span>
            </div>
          </div>
        </header>

        <section className="section-card">
          <div className="section-kicker">Trend</div>
          <h2 className="serif section-title">Assignment averages over time</h2>
          {deliveryLoadFailed ? (
            <div className="empty-state">
              Delivered assignments could not load, so the trend is unavailable right now.
            </div>
          ) : graded.length === 0 ? (
            <div className="empty-state">
              No graded assignments yet. Once a delivery completes, its class average appears here.
            </div>
          ) : (
            <div className="bprog-trend" role="img" aria-label="Assignment averages over time">
              {withResults.map((d) => (
                <div key={d.delivery_id} className="bprog-trend-col">
                  <div className="bprog-trend-track">
                    {d.percent !== null ? (
                      <div
                        className="bprog-trend-fill"
                        style={{ height: `${Math.max(4, d.percent)}%` }}
                      />
                    ) : null}
                  </div>
                  <span className="bprog-trend-val">{d.percent !== null ? `${d.percent}%` : "—"}</span>
                  <span className="bprog-trend-date">{formatDate(d.created_at)}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="section-card">
          <div className="section-kicker">Assignments</div>
          <h2 className="serif section-title">Every delivery to this batch</h2>
          {deliveryLoadFailed ? (
            <div className="empty-state">
              Delivered assignments could not load. Refresh this page before assuming the list is
              empty.
            </div>
          ) : withResults.length === 0 ? (
            <div className="empty-state">
              Nothing delivered to this batch yet.{" "}
              <Link href="/teacher/assignments/new">Create an assignment</Link>.
            </div>
          ) : (
            <div className="bprog-list">
              {withResults
                .slice()
                .reverse()
                .map((d) => {
                  const row = (
                    <>
                      <div className="bprog-row-copy">
                        <span className="bprog-row-title">{d.assignment_title}</span>
                        <span className="bprog-row-meta">
                          {formatDate(d.created_at)}
                          {d.submitted !== null ? ` · ${d.submitted} submitted` : ""}
                        </span>
                      </div>
                      {d.percent !== null ? (
                        <div className="bprog-row-bar">
                          <div className="bprog-row-bar-track">
                            <div className="bprog-row-bar-fill" style={{ width: `${d.percent}%` }} />
                          </div>
                          <span className="results-mono bprog-row-pct">{d.percent}%</span>
                        </div>
                      ) : (
                        <span className={`status-pill ${deliveryStatusClass(d.status)}`}>
                          {deliveryStatusLabel(d.status)}
                        </span>
                      )}
                    </>
                  );

                  return d.status === "cancelled" ? (
                    <div key={d.delivery_id} className="bprog-row" aria-disabled="true">
                      {row}
                    </div>
                  ) : (
                    <Link
                      key={d.delivery_id}
                      href={`/teacher/deliveries/${d.delivery_id}/results`}
                      className="bprog-row"
                    >
                      {row}
                    </Link>
                  );
                })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
