import type { CSSProperties, ReactNode } from "react";

import Link from "next/link";
import { redirect } from "next/navigation";

import { TeacherTopBar } from "../../../components/teacher-top-bar";
import { formatHomeDate, teacherGreeting } from "../../../lib/auth/greeting";
import { requireSession } from "../../../lib/auth/require-session";
import { loadTeacherHomeData } from "../../../lib/teacher/home-data";

import styles from "./home.module.css";

function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? fullName;
}

function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return count === 1 ? singular : plural;
}

function heroSubtitle({
  batchCount,
  studentCount,
  openAssignments,
  completedCount,
  attentionCount,
}: {
  batchCount: number;
  studentCount: number;
  openAssignments: number;
  completedCount: number;
  attentionCount: number;
}): string {
  if (batchCount === 0) {
    return "Create your first batch, then deliver an assignment to start collecting work.";
  }

  const lead =
    openAssignments > 0
      ? `${openAssignments} ${pluralize(openAssignments, "assignment")} open`
      : `${studentCount} ${pluralize(studentCount, "student")} across your batches`;

  const follow =
    completedCount > 0
      ? "latest results ready"
      : attentionCount > 0
        ? `${attentionCount} ${pluralize(attentionCount, "item")} need attention`
        : "nothing urgent today";

  return `${lead} · ${follow}`;
}

function batchAccentColor(index: number): string {
  return ["var(--accent)", "var(--sage)", "var(--straw)"][index % 3] ?? "var(--accent)";
}

function BatchIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className={styles.statIcon} focusable="false">
      <rect
        x="3"
        y="4"
        width="8"
        height="8"
        rx="2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <rect
        x="9"
        y="8"
        width="8"
        height="8"
        rx="2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      />
    </svg>
  );
}

function AssignmentIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className={styles.statIcon} focusable="false">
      <path
        d="M6 3.75h5l3 3V15a1.25 1.25 0 0 1-1.25 1.25h-6.5A1.25 1.25 0 0 1 5 15V5A1.25 1.25 0 0 1 6.25 3.75Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M11 3.75V7h3.25M7.5 10h5M7.5 12.75h5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ResultsIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className={styles.statIcon} focusable="false">
      <path d="m4 10 3.5 3.5L16 5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function StatTile({
  className,
  valueClassName,
  label,
  value,
  note,
  icon,
  href,
}: {
  className?: string;
  valueClassName?: string;
  label: string;
  value: string | number;
  note: string;
  icon: ReactNode;
  href: string;
}) {
  return (
    <Link href={href} className={`${styles.statTile} ${className ?? ""}`}>
      <div className={styles.statIconWrap}>{icon}</div>
      <div className={styles.statLabel}>{label}</div>
      <div className={`${styles.statValue} ${valueClassName ?? ""}`}>{value}</div>
      <div className={styles.statNote}>{note}</div>
      <span className={styles.statOpen}>Open →</span>
    </Link>
  );
}

export default async function TeacherHomePage() {
  const { supabase, session } = await requireSession({ allow: ["teacher", "admin"] });
  const homeResult = await loadTeacherHomeData(supabase, session.userId);
  if (homeResult.status === "not_found") {
    redirect("/login");
  }
  if (homeResult.status === "error") {
    return (
      <div className="page-shell teacher-shell">
        <TeacherTopBar teacherName="Teacher" active="home" />

        <main className="app-content teacher-page">
          <section className={styles.sectionCard}>
            <div className={styles.emptyState}>
              <div className={styles.emptyTitle}>Home could not load.</div>
              <div className={styles.emptyCopy}>{homeResult.message}</div>
              <Link href="/teacher/home" className="btn btn-primary">
                Try again
              </Link>
            </div>
          </section>
        </main>
      </div>
    );
  }
  const home = homeResult.data;

  const greeting = teacherGreeting(firstName(home.teacher.full_name));
  const today = formatHomeDate();
  const completed = home.deliveries.filter((delivery) => delivery.status === "completed");
  const openAssignments = home.deliveries.filter(
    (delivery) => delivery.status === "open" || delivery.status === "published",
  ).length;
  const heldDeliveries = home.deliveries.filter((delivery) => delivery.status === "held");
  const draftAssignments = home.assignments.filter(
    (assignment) => assignment.status !== "ready" && assignment.status !== "ready_to_deliver",
  );
  const totalStudents = home.batches.reduce(
    (sum, batch) => sum + batch.active_enrollment_count,
    0,
  );

  const attentionItems = [
    ...heldDeliveries.map((delivery) => ({
      key: `held-${delivery.id}`,
      href: `/teacher/deliveries/${delivery.id}/results`,
      title: delivery.assignment_title,
      context: delivery.batch_name,
      note: "Grading is paused until you add more checks.",
      chipClass: "status-held",
      chipLabel: "Held",
      meta: "Delivery",
    })),
    ...draftAssignments.map((assignment) => ({
      key: `draft-${assignment.id}`,
      href: `/teacher/assignments/${assignment.id}/review`,
      title: assignment.title,
      context: assignment.subject,
      note: "Questions still need review before this can be delivered.",
      chipClass: "status-draft",
      chipLabel: "Draft",
      meta: "Assignment",
    })),
  ];

  return (
    <div className="page-shell teacher-shell">
      <TeacherTopBar teacherName={home.teacher.full_name} active="home" />

      <main className="app-content teacher-page teacher-page--wide">
        <div className={styles.page}>
          <section className={styles.hero}>
            <div className={styles.heroCopy}>
              <div className={styles.kicker}>Today · {today}</div>
              <h1 className={styles.heroTitle}>{greeting}</h1>
              <p className={styles.heroSubtitle}>
                {heroSubtitle({
                  batchCount: home.batches.length,
                  studentCount: totalStudents,
                  openAssignments,
                  completedCount: completed.length,
                  attentionCount: attentionItems.length,
                })}
              </p>
            </div>

            <div className={styles.heroAside}>
              <Link href="/teacher/assignments/new" className={`btn btn-primary ${styles.heroButton}`}>
                New assignment
              </Link>
            </div>
          </section>

          <section className={styles.statsGrid} aria-label="Teacher workspace summary">
            <StatTile
              className={styles.statTileAccent}
              valueClassName={styles.statValueAccent}
              label="Active batches"
              value={home.batches.length}
              note={`${totalStudents} ${pluralize(totalStudents, "student")} across your batches.`}
              icon={<BatchIcon />}
              href="#batches"
            />
            <StatTile
              className={styles.statTileStraw}
              valueClassName={styles.statValueStraw}
              label="Open assignments"
              value={openAssignments}
              note={
                openAssignments === 0
                  ? "Nothing is collecting answers right now."
                  : "Still collecting answers."
              }
              icon={<AssignmentIcon />}
              href="/teacher/assignments"
            />
            <StatTile
              className={styles.statTileSage}
              valueClassName={styles.statValueSage}
              label="Results ready"
              value={completed.length}
              note={completed.length === 0 ? "Released results will appear here." : "Open released results and class reports."}
              icon={<ResultsIcon />}
              href="/teacher/assignments"
            />
          </section>

          {attentionItems.length > 0 ? (
            <section className={styles.sectionCard}>
              <div className={styles.sectionHead}>
                <div>
                  <div className={styles.kicker}>Needs attention</div>
                  <p className={styles.sectionCopy}>
                    Held grading runs and unfinished assignment reviews — handle these first.
                  </p>
                </div>
                <div className={styles.sectionMeta}>
                  {attentionItems.length} {pluralize(attentionItems.length, "item")}
                </div>
              </div>

              <div className={styles.attentionList}>
                {attentionItems.map((item) => (
                  <Link key={item.key} href={item.href} className={styles.attentionRow}>
                    <div className={styles.attentionCopy}>
                      <div className={styles.attentionTitleRow}>
                        <h2 className={styles.attentionTitle}>{item.title}</h2>
                        <span className={`${styles.attentionChip} status-pill ${item.chipClass}`}>
                          {item.chipLabel}
                        </span>
                      </div>
                      <div className={styles.attentionContext}>{item.context}</div>
                      <div className={styles.attentionNote}>{item.note}</div>
                    </div>

                    <div className={styles.attentionMeta}>
                      <span className={styles.attentionKind}>{item.meta}</span>
                      <span className={styles.attentionOpen}>Open →</span>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          ) : null}

          <section className={styles.sectionCard} id="batches">
            <div className={styles.sectionHead}>
              <div>
                <div className={styles.kicker}>Your batches</div>
                <p className={styles.sectionCopy}>
                  Open a batch to check students, join codes, and reports.
                </p>
              </div>
              <Link href="/teacher/batches/new" className={styles.newBatchButton}>
                + New batch
              </Link>
            </div>

            {home.batches.length === 0 ? (
              <div className={styles.emptyState}>
                <div className={styles.emptyTitle}>No batches yet.</div>
                <div className={styles.emptyCopy}>
                  Create your first class so you have somewhere to deliver assignments and read
                  reports.
                </div>
              </div>
            ) : (
              <div className={styles.batchGrid}>
                {home.batches.map((batch, index) => {
                  const accentStyle = {
                    "--batch-accent": batchAccentColor(index),
                  } as CSSProperties;

                  return (
                    <Link
                      key={batch.id}
                      href={`/teacher/batches/${batch.id}`}
                      className={styles.batchCard}
                      style={accentStyle}
                    >
                      <div className={styles.batchTop}>
                        <div className={styles.batchCopy}>
                          <h2 className={styles.batchTitle}>{batch.name}</h2>
                          <span className={styles.subjectChip}>{batch.subject}</span>
                        </div>
                        <span className={styles.batchCount}>
                          {batch.active_enrollment_count}{" "}
                          {pluralize(batch.active_enrollment_count, "student")}
                        </span>
                      </div>

                      <div className={styles.batchLinkRow}>
                        <span>View reports</span>
                        <span aria-hidden="true">→</span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}

            {home.batches.length > 0 ? (
              <Link href="/teacher/batches/new" className={styles.createInline}>
                + Create another batch
              </Link>
            ) : (
              <Link href="/teacher/batches/new" className={`btn btn-primary ${styles.createCta}`}>
                Create your first batch
              </Link>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
