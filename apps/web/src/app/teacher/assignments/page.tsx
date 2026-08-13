import Link from "next/link";
import { redirect } from "next/navigation";
import type { CSSProperties } from "react";

import { TeacherTopBar } from "../../../components/teacher-top-bar";
import { requireSession } from "../../../lib/auth/require-session";
import { loadTeacherHomeData } from "../../../lib/teacher/home-data";
import {
  ArchiveAssignmentButton,
  ArchiveDeliveryButton,
  CancelDeliveryButton,
  DeliveryDeadlineForm,
  DuplicateAssignmentButton,
  RestoreDeliveryForm,
} from "./archive-button";
import styles from "./assignments.module.css";

type Row = {
  key: string;
  title: string;
  context: string;
  meta: string;
  stateLabel: string;
  stateClass: string;
  href: string;
  rank: number;
  accent: string;
  tint: string;
  assignmentId?: string;
  deliveryId?: string;
  deliveryStatus?: string;
  deadline?: string | null;
  actionMeta: string;
};

function deliveryRow(delivery: {
  id: string;
  assignment_title: string;
  batch_name: string;
  status: string;
  deadline?: string | null;
}): Row {
  const base = {
    key: `delivery-${delivery.id}`,
    title: delivery.assignment_title,
    context: delivery.batch_name,
    deliveryId: delivery.id,
    deliveryStatus: delivery.status,
    deadline: delivery.deadline ?? null,
  };

  switch (delivery.status) {
    case "cancelled":
      return {
        ...base,
        meta: "Cancelled by teacher",
        actionMeta: "Hidden from students",
        stateLabel: "Cancelled",
        stateClass: "status-draft",
        href: "",
        rank: 6,
        accent: "var(--ink-3)",
        tint: "var(--surface-2)",
      };
    case "completed":
      return {
        ...base,
        meta: "Results released",
        actionMeta: "View diagnosis",
        stateLabel: "Completed",
        stateClass: "status-completed",
        href: `/teacher/deliveries/${delivery.id}/diagnosis`,
        rank: 1,
        accent: "var(--sage)",
        tint: "var(--sage-soft)",
      };
    case "held":
      return {
        ...base,
        meta: "Awaiting more checks",
        actionMeta: "View results",
        stateLabel: "Held",
        stateClass: "status-held",
        href: `/teacher/deliveries/${delivery.id}/results`,
        rank: 0,
        accent: "var(--clay)",
        tint: "var(--clay-soft)",
      };
    case "processing":
      return {
        ...base,
        meta: "Grading in progress",
        actionMeta: "Track grading",
        stateLabel: "Grading",
        stateClass: "status-processing",
        href: `/teacher/deliveries/${delivery.id}/results`,
        rank: 2,
        accent: "var(--straw)",
        tint: "var(--straw-soft)",
      };
    default:
      return {
        ...base,
        meta: "Collecting submissions",
        actionMeta: "View results",
        stateLabel: "Open",
        stateClass: "status-open",
        href: `/teacher/deliveries/${delivery.id}/results`,
        rank: 3,
        accent: "var(--accent)",
        tint: "var(--accent-soft)",
      };
  }
}

function assignmentRow(assignment: {
  id: string;
  title: string;
  subject: string;
  status: string;
}): Row {
  const ready = assignment.status === "ready" || assignment.status === "ready_to_deliver";
  return {
    key: `assignment-${assignment.id}`,
    title: assignment.title,
    context: assignment.subject,
    meta: ready ? "Ready to deliver" : "Needs question review",
    actionMeta: ready ? "Set delivery" : "Resume review",
    stateLabel: ready ? "Ready" : "Draft",
    stateClass: ready ? "status-ready" : "status-draft",
    href: ready
      ? `/teacher/assignments/${assignment.id}/deliver`
      : `/teacher/assignments/${assignment.id}/review`,
    rank: ready ? 4 : 5,
    accent: ready ? "var(--sage)" : "var(--straw)",
    tint: ready ? "var(--sage-soft)" : "var(--straw-soft)",
    assignmentId: assignment.id,
  };
}

export default async function AssignmentsListPage() {
  const { supabase, session } = await requireSession({ allow: ["teacher", "admin"] });
  const homeResult = await loadTeacherHomeData(supabase, session.userId);
  if (homeResult.status === "not_found") {
    redirect("/login");
  }
  if (homeResult.status === "error") {
    return (
      <div className="page-shell teacher-shell">
        <TeacherTopBar teacherName="Teacher" active="assignments" />

        <main className="app-content teacher-page">
          <div className={styles.page}>
            <section className={`teacher-card ${styles.emptyCard}`}>
              <div className="teacher-empty">
                <div className="serif teacher-empty-title">Assignments could not load.</div>
                <div className="teacher-empty-copy">{homeResult.message}</div>
                <Link href="/teacher/assignments" className="btn btn-primary">
                  Try again
                </Link>
              </div>
            </section>
          </div>
        </main>
      </div>
    );
  }
  const home = homeResult.data;

  const rows: Row[] = [
    ...home.deliveries.map(deliveryRow),
    ...home.assignments.map(assignmentRow),
  ].sort((left, right) => left.rank - right.rank);

  const completed = home.deliveries.filter((delivery) => delivery.status === "completed").length;
  const held = home.deliveries.filter((delivery) => delivery.status === "held").length;

  return (
    <div className="page-shell teacher-shell">
      <TeacherTopBar teacherName={home.teacher.full_name} active="assignments" />

      <main className="app-content teacher-page">
        <div className={styles.page}>
          <header className={`teacher-page-header ${styles.header}`}>
            <div className="teacher-page-header-copy">
              <div className="teacher-page-kicker">Assignments</div>
              <h1 className="serif teacher-page-title">Everything you've built</h1>
              <p className="teacher-page-subtitle">
                Jump between delivered work, drafts, and anything still waiting on release.
              </p>
              <div className={styles.summaryRow}>
                <span className={styles.summaryChip}>
                  <span className={styles.summaryMono}>{rows.length}</span>
                  total
                </span>
                <span className={styles.summaryChip}>
                  <span className={styles.summaryMono}>{completed}</span>
                  released
                </span>
                <span className={styles.summaryChip}>
                  <span className={styles.summaryMono}>{held}</span>
                  held
                </span>
              </div>
            </div>
            <div className="teacher-page-actions">
              <Link href="/teacher/assignments/new" className="btn btn-primary">
                New assignment
              </Link>
            </div>
          </header>

          {rows.length === 0 ? (
            <div className={`teacher-card ${styles.emptyCard}`}>
              <div className="teacher-empty">
                <div className="serif teacher-empty-title">No assignments yet.</div>
                <div className="teacher-empty-copy">
                  Start with a new assignment, then review and deliver it to a batch when ready.
                </div>
                <Link href="/teacher/assignments/new" className="btn btn-primary">
                  New assignment
                </Link>
              </div>
            </div>
          ) : (
            <section className={styles.list} aria-label="Assignments and deliveries">
              {rows.map((row) => (
                <div
                  key={row.key}
                  className={styles.rowShell}
                  style={
                    {
                      "--row-accent": row.accent,
                      "--row-tint": row.tint,
                    } as CSSProperties
                  }
                >
                  {row.href ? (
                  <Link href={row.href} className={styles.row}>
                    <div className={styles.rowMain}>
                      <div className={styles.rowContext}>{row.context}</div>
                      <div className={`serif ${styles.rowTitle}`}>{row.title}</div>
                      <div className={styles.rowMeta}>
                        <span>{row.meta}</span>
                        <span className={styles.metaDot} aria-hidden="true" />
                        <span className={styles.rowMetaMono}>{row.actionMeta}</span>
                      </div>
                    </div>
                    <div className={styles.rowRight}>
                      <span className={`status-pill ${row.stateClass}`}>{row.stateLabel}</span>
                      <span className={styles.rowOpen}>Open -&gt;</span>
                    </div>
                  </Link>
                  ) : (
                  <div className={styles.row} aria-disabled="true">
                    <div className={styles.rowMain}>
                      <div className={styles.rowContext}>{row.context}</div>
                      <div className={`serif ${styles.rowTitle}`}>{row.title}</div>
                      <div className={styles.rowMeta}>
                        <span>{row.meta}</span>
                        <span className={styles.metaDot} aria-hidden="true" />
                        <span className={styles.rowMetaMono}>{row.actionMeta}</span>
                      </div>
                    </div>
                    <div className={styles.rowRight}>
                      <span className={`status-pill ${row.stateClass}`}>{row.stateLabel}</span>
                    </div>
                  </div>
                  )}
                  {row.assignmentId ? (
                    <div className={styles.rowTools}>
                      <DuplicateAssignmentButton assignmentId={row.assignmentId} />
                      <ArchiveAssignmentButton assignmentId={row.assignmentId} title={row.title} />
                    </div>
                  ) : row.deliveryId ? (
                    <div className={styles.rowTools}>
                      {row.deliveryStatus === "published" || row.deliveryStatus === "open" ? (
                        <>
                          <DeliveryDeadlineForm deliveryId={row.deliveryId} deadline={row.deadline ?? null} />
                          <CancelDeliveryButton deliveryId={row.deliveryId} title={row.title} />
                        </>
                      ) : null}
                      {row.deliveryStatus === "cancelled" ? (
                        <RestoreDeliveryForm
                          deliveryId={row.deliveryId}
                          deadline={row.deadline ?? null}
                        />
                      ) : null}
                      <ArchiveDeliveryButton deliveryId={row.deliveryId} title={row.title} />
                    </div>
                  ) : null}
                </div>
              ))}
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
