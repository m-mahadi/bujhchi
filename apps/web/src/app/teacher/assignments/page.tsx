import Link from "next/link";
import { redirect } from "next/navigation";

import { TeacherTopBar } from "../../../components/teacher-top-bar";
import { requireSession } from "../../../lib/auth/require-session";
import { loadTeacherHomeData } from "../../../lib/teacher/home-data";

type Row = {
  key: string;
  title: string;
  context: string;
  meta: string;
  stateLabel: string;
  stateTone: string;
  actionLabel: string;
  href: string;
  rank: number;
};

function deliveryRow(d: {
  id: string;
  assignment_title: string;
  batch_name: string;
  status: string;
}): Row {
  const base = { key: `d-${d.id}`, title: d.assignment_title, context: d.batch_name };
  switch (d.status) {
    case "completed":
      return { ...base, meta: "Results released", stateLabel: "Diagnosis ready", stateTone: "sage", actionLabel: "Read →", href: `/teacher/deliveries/${d.id}/diagnosis`, rank: 1 };
    case "held":
      return { ...base, meta: "Awaiting credits", stateLabel: "Held · needs credits", stateTone: "straw", actionLabel: "Process →", href: `/teacher/deliveries/${d.id}/results`, rank: 0 };
    case "processing":
      return { ...base, meta: "Grading in progress", stateLabel: "Grading", stateTone: "ink", actionLabel: "Manage →", href: `/teacher/deliveries/${d.id}/results`, rank: 2 };
    case "closed":
      return { ...base, meta: "Closed", stateLabel: "Closed", stateTone: "ink", actionLabel: "View →", href: `/teacher/deliveries/${d.id}/results`, rank: 4 };
    default:
      return { ...base, meta: "Collecting submissions", stateLabel: "Open", stateTone: "ink", actionLabel: "Manage →", href: `/teacher/deliveries/${d.id}/results`, rank: 2 };
  }
}

function assignmentRow(a: { id: string; title: string; subject: string; status: string }): Row {
  const ready = a.status === "ready" || a.status === "ready_to_deliver";
  return {
    key: `a-${a.id}`,
    title: a.title,
    context: a.subject,
    meta: ready ? "Ready to deliver" : "Needs questions",
    stateLabel: ready ? "Ready" : "Draft",
    stateTone: ready ? "sage" : "ink",
    actionLabel: ready ? "Deliver →" : "Edit →",
    href: ready ? `/teacher/assignments/${a.id}/deliver` : `/teacher/assignments/${a.id}/review`,
    rank: ready ? 3 : 5,
  };
}

export default async function AssignmentsListPage() {
  const { supabase, session } = await requireSession({ allow: ["teacher", "admin"] });
  const home = await loadTeacherHomeData(supabase, session.userId);
  if (!home) {
    redirect("/login");
  }

  const rows: Row[] = [
    ...home.deliveries.map(deliveryRow),
    ...home.assignments.map(assignmentRow),
  ].sort((a, b) => a.rank - b.rank);

  const toRead = home.deliveries.filter((d) => d.status === "completed").length;
  const held = home.deliveries.filter((d) => d.status === "held").length;

  return (
    <div className="page-shell">
      <TeacherTopBar teacherName={home.teacher.full_name} active="assignments" />
      <main className="app-content">
        <div className="results-header asgn-list-head">
          <div>
            <div className="section-kicker">Assignments</div>
            <h1 className="serif results-title">Everything you&apos;ve built</h1>
            <p className="detail-sub">
              {rows.length} total
              {toRead > 0 ? ` · ${toRead} with results to read` : ""}
              {held > 0 ? ` · ${held} held` : ""}
            </p>
          </div>
          <Link href="/teacher/assignments/new" className="btn btn-primary btn-sm">
            + New assignment
          </Link>
        </div>

        {rows.length === 0 ? (
          <div className="empty-state">
            No assignments yet. Create one — enter the questions and mark schemes, then deliver it to
            a batch.
          </div>
        ) : (
          <div className="section-card asgn-table">
            <div className="asgn-table-head">
              <div className="asgn-col-main">Assignment</div>
              <div className="asgn-col-ctx">Batch / subject</div>
              <div className="asgn-col-state">State</div>
              <div className="asgn-col-action" />
            </div>
            {rows.map((r) => (
              <Link key={r.key} href={r.href} className="asgn-table-row">
                <div className="asgn-col-main">
                  <span className="asgn-row-title">{r.title}</span>
                  <span className="asgn-row-meta">{r.meta}</span>
                </div>
                <div className="asgn-col-ctx">{r.context}</div>
                <div className="asgn-col-state">
                  <span className={`status-pill asgn-pill-${r.stateTone}`}>{r.stateLabel}</span>
                </div>
                <div className="asgn-col-action">{r.actionLabel}</div>
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
