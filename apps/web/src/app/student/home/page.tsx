import Link from "next/link";

import { Logo } from "../../../components/logo";
import { SignOutButton } from "../../../components/sign-out-button";
import { requireSession } from "../../../lib/auth/require-session";
import { listStudentDeliveries } from "../../../lib/student/deliveries";

function firstName(fullName: string | null | undefined): string {
  if (!fullName) return "there";
  return fullName.trim().split(/\s+/)[0] ?? fullName;
}

function statusMeta(status: string): { label: string; tone: string; active: boolean; graded: boolean } {
  switch (status) {
    case "results_ready":
      return { label: "Results ready", tone: "sage", active: false, graded: true };
    case "submitted":
    case "locked_for_processing":
      return { label: "Submitted · grading", tone: "straw", active: false, graded: false };
    case "in_progress":
      return { label: "In progress", tone: "accent", active: true, graded: false };
    case "missed_not_submitted":
      return { label: "Missed", tone: "clay", active: false, graded: false };
    default:
      return { label: "Not started", tone: "accent", active: true, graded: false };
  }
}

function dueLabel(deadline: string): string {
  const ms = Date.parse(deadline);
  if (!Number.isFinite(ms)) return "";
  const days = Math.ceil((ms - Date.now()) / 86_400_000);
  if (days < 0) return "Past due";
  if (days === 0) return "Due today";
  if (days === 1) return "1 day left";
  return `${days} days left`;
}

export default async function StudentHomePage() {
  const { supabase } = await requireSession({ allow: ["student"] });

  const { data: student } = await supabase
    .from("students")
    .select("id, full_name, email")
    .maybeSingle();

  const deliveries = student?.id ? await listStudentDeliveries(student.id) : [];
  const active = deliveries.filter((d) => statusMeta(d.submission_status).active);
  const graded = deliveries.filter((d) => statusMeta(d.submission_status).graded);
  const submitted = deliveries.filter((d) => {
    const m = statusMeta(d.submission_status);
    return !m.active && !m.graded && d.submission_status !== "missed_not_submitted";
  });

  const headline =
    active.length > 0
      ? `You have ${active.length} assignment${active.length === 1 ? "" : "s"} to do.`
      : graded.length > 0
        ? "You're all caught up — new feedback is ready."
        : "Nothing due right now.";

  return (
    <div className="page-shell bj-dark">
      <header className="app-topbar student-topbar">
        <Logo size={17} />
        <div className="app-topbar-end">
          <span className="app-topbar-name">{student?.full_name ?? "Student"}</span>
          <SignOutButton />
        </div>
      </header>

      <main className="app-content stu-main">
        <header className="stu-hero">
          <h1 className="serif stu-hero-title">Hi {firstName(student?.full_name)} — {headline}</h1>
          <p className="stu-hero-lede">
            {graded.length > 0
              ? "See what you got and where you can improve below."
              : "Your assignments, deadlines, and feedback all live here. Submit your work from the Bujhchi mobile app."}
          </p>
        </header>

        {/* Active assignments */}
        <section className="section-card stu-card">
          <div className="section-kicker">To do</div>
          <h2 className="serif section-title">Active assignments</h2>
          {active.length === 0 ? (
            <div className="empty-state">No assignments to do right now. Nicely done.</div>
          ) : (
            <div className="stu-list">
              {active.map((d) => (
                <Link key={d.delivery_id} href={`/student/deliveries/${d.delivery_id}`} className="stu-row">
                  <div className="stu-cover" aria-hidden="true">{d.question_count}Q</div>
                  <div className="stu-row-copy">
                    <span className="stu-row-batch">{d.batch_name}</span>
                    <span className="serif stu-row-title">{d.assignment_title}</span>
                    <span className="stu-row-meta">
                      {d.question_count} questions · {d.total_max_marks} marks
                    </span>
                  </div>
                  <div className="stu-row-end">
                    <span className="stu-due">{dueLabel(d.deadline)}</span>
                    <span className="btn btn-ghost btn-sm stu-open">Open →</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* Feedback ready */}
        {graded.length > 0 ? (
          <section className="section-card stu-card">
            <div className="section-kicker">Feedback ready</div>
            <h2 className="serif section-title">Your marked work</h2>
            <div className="stu-list">
              {graded.map((d) => (
                <Link key={d.delivery_id} href={`/student/deliveries/${d.delivery_id}`} className="stu-row">
                  <div className="stu-cover stu-cover-sage" aria-hidden="true">✓</div>
                  <div className="stu-row-copy">
                    <span className="stu-row-batch">{d.batch_name}</span>
                    <span className="serif stu-row-title">{d.assignment_title}</span>
                    <span className="stu-row-meta">{d.total_max_marks} marks · marked</span>
                  </div>
                  <div className="stu-row-end">
                    <span className="btn btn-ghost btn-sm stu-open">Read feedback →</span>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        {/* Submitted / grading */}
        {submitted.length > 0 ? (
          <section className="section-card stu-card">
            <div className="section-kicker">Submitted</div>
            <h2 className="serif section-title">Waiting on results</h2>
            <div className="stu-list">
              {submitted.map((d) => (
                <div key={d.delivery_id} className="stu-row stu-row-static">
                  <div className="stu-cover" aria-hidden="true">{d.question_count}Q</div>
                  <div className="stu-row-copy">
                    <span className="stu-row-batch">{d.batch_name}</span>
                    <span className="serif stu-row-title">{d.assignment_title}</span>
                  </div>
                  <span className={`status-pill status-${d.submission_status}`}>
                    {statusMeta(d.submission_status).label}
                  </span>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        <p className="student-home-footnote">
          Submitting answers? Photograph and upload them in the <strong>Bujhchi mobile app</strong>{" "}
          after you open an assignment.
        </p>
      </main>
    </div>
  );
}
