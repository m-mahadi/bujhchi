import { redirect } from "next/navigation";

import { TeacherTopBar } from "../../../components/teacher-top-bar";
import { CreateBatchForm } from "../../../components/create-batch-form";
import { formatHomeDate, teacherGreeting } from "../../../lib/auth/greeting";
import { requireSession } from "../../../lib/auth/require-session";
import { loadTeacherHomeData } from "../../../lib/teacher/home-data";

function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? fullName;
}

function batchSubtitle(batchCount: number): string {
  if (batchCount === 0) {
    return "Create your first batch to start collecting assignments and class diagnosis.";
  }
  if (batchCount === 1) {
    return "Your batch is ready. Assignments and recent deliveries will appear here as you publish work.";
  }
  return `${batchCount} batches on your account. Assignments and recent deliveries will appear here as you publish work.`;
}

export default async function TeacherHomePage() {
  const { supabase, session } = await requireSession({ allow: ["teacher", "admin"] });
  const home = await loadTeacherHomeData(supabase, session.userId);

  if (!home) {
    redirect("/login");
  }

  const greeting = teacherGreeting(firstName(home.teacher.full_name));
  const today = formatHomeDate();

  return (
    <div className="page-shell">
      <TeacherTopBar teacherName={home.teacher.full_name} />

      <div className="app-layout">
        <aside className="app-sidebar">
          <div className="section-kicker sidebar-kicker">Your batches</div>
          {home.batches.length === 0 ? (
            <div className="sidebar-empty">No batches yet.</div>
          ) : (
            home.batches.map((batch, index) => (
              <div
                key={batch.id}
                className={`batch-row ${index === 0 ? "batch-row-active" : ""}`}
              >
                <div className="batch-row-copy">
                  <span className={`batch-row-name ${index === 0 ? "batch-row-name-active" : ""}`}>
                    {batch.name}
                  </span>
                  <span className="batch-row-meta">
                    {batch.subject} · {batch.active_enrollment_count} students
                  </span>
                </div>
              </div>
            ))
          )}
          <div className="sidebar-footer">
            <CreateBatchForm />
          </div>
        </aside>

        <main className="app-content">
          <div className="home-hero">
            <div className="home-date">{today}</div>
            <h1 className="serif home-greeting">{greeting}</h1>
            <p className="home-lede">{batchSubtitle(home.batches.length)}</p>
          </div>

          <div className="home-grid">
            <section className="section-card">
              <div className="section-head">
                <div>
                  <div className="section-kicker">Assignments</div>
                  <h2 className="serif section-title">Reusable assignment library</h2>
                </div>
              </div>
              <div className="empty-state">
                No assignments yet. Once you create assignments for a batch, they will show up here
                for reuse across classes.
              </div>
            </section>

            <section className="section-card">
              <div className="section-head">
                <div>
                  <div className="section-kicker">Recent deliveries</div>
                  <h2 className="serif section-title">Published work across batches</h2>
                </div>
              </div>
              <div className="empty-state">
                Nothing published recently. When you send an assignment to a batch, delivery status
                will appear here — open, processing, held, or completed.
              </div>
            </section>
          </div>
        </main>
      </div>
    </div>
  );
}
