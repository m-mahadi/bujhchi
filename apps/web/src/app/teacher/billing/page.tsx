import Link from "next/link";
import { redirect } from "next/navigation";

import { TeacherTopBar } from "../../../components/teacher-top-bar";
import { requireSession } from "../../../lib/auth/require-session";
import { loadTeacherBilling } from "../../../lib/teacher/billing";
import styles from "./billing.module.css";

export default async function TeacherSettingsPage() {
  const { supabase, session } = await requireSession({ allow: ["teacher", "admin"] });
  const teacher = await supabase
    .from("teachers")
    .select("id, full_name, email")
    .eq("auth_user_id", session.userId)
    .maybeSingle();
  if (teacher.error || !teacher.data?.id) redirect("/login");

  const result = await loadTeacherBilling(teacher.data.id);
  if (result.status === "not_found") redirect("/login");
  const active = Boolean(result.data.active_plan_expires_at);

  return (
    <div className="page-shell teacher-shell">
      <TeacherTopBar teacherName={teacher.data.full_name} active="settings" />
      <main className="app-content teacher-page">
        <div className={styles.page}>
          <header className="teacher-page-header">
            <div className="teacher-page-header-copy">
              <div className="teacher-page-kicker">Settings</div>
              <h1 className="serif teacher-page-title">Workspace</h1>
              <p className="teacher-page-subtitle">Your teacher account and beta access.</p>
            </div>
          </header>

          <section className={`section-card ${styles.card}`}>
            <div className="set-card-head">
              <div>
                <div className="section-kicker">Teacher account</div>
                <h2 className="serif section-title">{teacher.data.full_name}</h2>
                <p className="diagnosis-muted">{teacher.data.email}</p>
              </div>
              <span className={`status-pill ${active ? "status-completed" : "status-held"}`}>
                {active ? "Beta access active" : "Access inactive"}
              </span>
            </div>
          </section>

          <section className={`section-card ${styles.card}`}>
            <div className="section-kicker">Workspace</div>
            <h2 className="serif section-title">Answer checks</h2>
            <p className="diagnosis-muted">
              {result.data.spendable_balance.toLocaleString()} checks are available for this workspace.
              Manual rubric grading does not use them.
            </p>
          </section>

          <section className={`section-card ${styles.card}`}>
            <div className="section-kicker">Notifications</div>
            <h2 className="serif section-title">Results and class updates</h2>
            <p className="diagnosis-muted">See grading results, held work, and class activity.</p>
            <Link href="/teacher/notifications" className="btn btn-secondary">Open notifications</Link>
          </section>
        </div>
      </main>
    </div>
  );
}
