import Link from "next/link";
import { redirect } from "next/navigation";

import { TeacherTopBar } from "../../../components/teacher-top-bar";
import { CreateBatchForm } from "../../../components/create-batch-form";
import { formatHomeDate, teacherGreeting } from "../../../lib/auth/greeting";
import { requireSession } from "../../../lib/auth/require-session";
import { loadTeacherHomeData } from "../../../lib/teacher/home-data";

function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? fullName;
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
    default:
      return status;
  }
}

function assignmentStatusLabel(status: string): string {
  switch (status) {
    case "draft":
      return "Draft";
    case "ready":
    case "ready_to_deliver":
      return "Ready";
    default:
      return status;
  }
}

export default async function TeacherHomePage() {
  const { supabase, session } = await requireSession({ allow: ["teacher", "admin"] });
  const home = await loadTeacherHomeData(supabase, session.userId);
  if (!home) {
    redirect("/login");
  }

  const greeting = teacherGreeting(firstName(home.teacher.full_name));
  const today = formatHomeDate();
  const completed = home.deliveries.filter((d) => d.status === "completed");
  const lede =
    completed.length > 0
      ? "Your latest class results are ready to read below."
      : home.batches.length === 0
        ? "Create your first batch, then build and deliver an assignment to start collecting work."
        : "Create an assignment and deliver it to a batch to start collecting work.";

  return (
    <div className="page-shell">
      <TeacherTopBar teacherName={home.teacher.full_name} />

      <div className="app-layout">
        <aside className="app-sidebar">
          <div className="section-kicker sidebar-kicker">Your batches</div>
          {home.batches.length === 0 ? (
            <div className="sidebar-empty">No batches yet.</div>
          ) : (
            home.batches.map((batch) => (
              <Link key={batch.id} href={`/teacher/batches/${batch.id}`} className="batch-row batch-row-link">
                <div className="batch-row-copy">
                  <span className="batch-row-name batch-row-name-active">{batch.name}</span>
                  <span className="batch-row-meta">
                    {batch.subject} · {batch.active_enrollment_count} students
                  </span>
                </div>
                <span className="batch-row-chevron" aria-hidden="true">›</span>
              </Link>
            ))
          )}
          <div className="sidebar-footer">
            <CreateBatchForm />
          </div>

          {home.plan ? (
            <div className="plan-card">
              <div className="section-kicker">Plan</div>
              <div className="plan-row">
                <span className="plan-label">Status</span>
                <span className="plan-value">Active</span>
              </div>
              <div className="plan-row">
                <span className="plan-label">Included checks</span>
                <span className="plan-value">{home.plan.included_credits}</span>
              </div>
              <div className="plan-row">
                <span className="plan-label">Renews in</span>
                <span className="plan-value">{home.plan.days_left} days</span>
              </div>
            </div>
          ) : null}
        </aside>

        <main className="app-content">
          <div className="home-hero home-hero-row">
            <div>
              <div className="home-date">{today}</div>
              <h1 className="serif home-greeting">{greeting}</h1>
              <p className="home-lede">{lede}</p>
            </div>
            <Link href="/teacher/assignments/new" className="btn btn-primary home-hero-cta">
              + New assignment
            </Link>
          </div>

          {/* Mobile-only batches + create (sidebar hidden on small screens) */}
          <section className="section-card home-mobile-batches">
            <div className="section-head">
              <div>
                <div className="section-kicker">Your batches</div>
                <h2 className="serif section-title">Batches</h2>
              </div>
            </div>
            {home.batches.length === 0 ? (
              <div className="empty-state">No batches yet. Create your first below.</div>
            ) : (
              <div className="home-list">
                {home.batches.map((batch) => (
                  <Link key={batch.id} href={`/teacher/batches/${batch.id}`} className="list-row list-row-link">
                    <div className="batch-row-copy">
                      <span className="batch-row-name batch-row-name-active">{batch.name}</span>
                      <span className="batch-row-meta">
                        {batch.subject} · {batch.active_enrollment_count} students
                      </span>
                    </div>
                    <span className="batch-row-chevron" aria-hidden="true">›</span>
                  </Link>
                ))}
              </div>
            )}
            <div className="home-mobile-create">
              <CreateBatchForm />
            </div>
          </section>

          <div className="home-grid home-grid-hero">
            <section className="section-card">
              <div className="section-head">
                <div>
                  <div className="section-kicker">Class Diagnosis</div>
                  <h2 className="serif section-title">Latest from your batches</h2>
                </div>
              </div>
              {home.deliveries.length === 0 ? (
                <div className="empty-state">
                  Nothing delivered yet. When you deliver an assignment, its results and class
                  diagnosis appear here.
                </div>
              ) : (
                <div className="diag-feed">
                  {home.deliveries.map((d) => {
                    const done = d.status === "completed";
                    const href = `/teacher/deliveries/${d.id}/${done ? "diagnosis" : "results"}`;
                    return (
                      <Link key={d.id} href={href} className="diag-row">
                        <div className="diag-copy">
                          <div className="diag-head">
                            <span className="diag-title">{d.assignment_title}</span>
                            <span className="diag-batch">{d.batch_name}</span>
                          </div>
                          {d.diagnosis_summary ? (
                            <p className="serif diag-insight">{d.diagnosis_summary}</p>
                          ) : (
                            <p className="diag-pending">
                              {done ? "Diagnosis ready." : "Awaiting results."}
                            </p>
                          )}
                        </div>
                        <span className={`status-pill status-${d.status}`}>
                          {deliveryStatusLabel(d.status)}
                        </span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="section-card">
              <div className="section-head">
                <div>
                  <div className="section-kicker">Coming up</div>
                  <h2 className="serif section-title">Your assignments</h2>
                </div>
                <Link href="/teacher/assignments/new" className="btn btn-ghost btn-sm">
                  + New
                </Link>
              </div>
              {home.assignments.length === 0 ? (
                <div className="empty-state">
                  No assignments yet. Create one — enter the questions and mark schemes, then deliver
                  it to a batch.
                </div>
              ) : (
                <div className="home-list">
                  {home.assignments.map((a) => {
                    const ready = a.status === "ready" || a.status === "ready_to_deliver";
                    return (
                      <Link
                        key={a.id}
                        href={`/teacher/assignments/${a.id}/${ready ? "deliver" : "review"}`}
                        className="list-row list-row-link"
                      >
                        <div className="batch-row-copy">
                          <span className="batch-row-name batch-row-name-active">{a.title}</span>
                          <span className="batch-row-meta">
                            {a.subject} · {ready ? "ready to deliver" : "needs questions"}
                          </span>
                        </div>
                        <span className={`status-pill status-${a.status}`}>
                          {assignmentStatusLabel(a.status)}
                        </span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </main>
      </div>
    </div>
  );
}
