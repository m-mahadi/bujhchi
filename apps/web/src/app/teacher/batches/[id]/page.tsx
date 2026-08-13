import Link from "next/link";
import { notFound } from "next/navigation";

import { TeacherTopBar } from "../../../../components/teacher-top-bar";
import { requireSession } from "../../../../lib/auth/require-session";
import { loadBatchDetail } from "../../../../lib/teacher/batch-detail";
import {
  CancelDeliveryButton,
  DeliveryDeadlineForm,
  RestoreDeliveryForm,
} from "../../assignments/archive-button";
import { ArchiveBatchButton } from "../archive-batch-button";
import { JoinCodeInline, PendingRequests } from "./batch-client";
import styles from "./batch-detail.module.css";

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
      return status;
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

function batchStatusLabel(status: string): string {
  switch (status) {
    case "active":
      return "Active";
    case "archived":
      return "Archived";
    default:
      return status;
  }
}

function batchStatusClass(status: string): string {
  switch (status) {
    case "active":
      return "status-open";
    case "archived":
      return "status-draft";
    default:
      return "status-draft";
  }
}

function formatDate(iso: string | null): string {
  if (!iso) return "--";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "--";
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

  const batchResult = await loadBatchDetail(teacher.data.id, id);
  if (batchResult.status !== "ok") {
    notFound();
  }
  const batch = batchResult.data;
  const enrollmentLoadFailed = batchResult.partial_errors.includes("enrollments");
  const deliveryLoadFailed = batchResult.partial_errors.includes("deliveries");

  return (
    <div className="page-shell teacher-shell">
      <TeacherTopBar teacherName={teacher.data.full_name} active="home" />

      <main className="app-content teacher-page teacher-page--wide">
        <div className={styles.page}>
          <div className="teacher-page-backlink">
            <Link href="/teacher/home">Back to home</Link>
          </div>

          <div className={styles.stack}>
            <header className={styles.hero}>
              <div className={styles.heroTop}>
                <div className={styles.heroCopy}>
                  <div className="teacher-page-kicker">Batch report hub</div>
                  <h1 className={`serif ${styles.heroTitle}`}>{batch.name}</h1>
                  <p className={styles.heroSubtitle}>
                    {batch.subject}
                    {batch.pending.length > 0
                      ? `, ${batch.pending.length} pending join request${
                          batch.pending.length === 1 ? "" : "s"
                        }`
                      : ", ready for reports and student follow-up."}
                  </p>
                </div>

                <div className={styles.heroActions}>
                  <Link href={`/teacher/batches/${batch.id}/progress`} className="btn btn-primary">
                    View trend
                  </Link>
                  <ArchiveBatchButton batchId={batch.id} name={batch.name} />
                </div>
              </div>

              <div className={styles.heroMeta}>
                <div className={styles.joinCard}>
                  <JoinCodeInline batchId={batch.id} joinCode={batch.join_code} />
                </div>
                <div className={styles.metaChip}>
                  <span className={styles.metaLabel}>Students</span>
                  <span className={styles.metaMono}>{batch.roster.length}</span>
                </div>
                <div className={styles.metaChip}>
                  <span className={styles.metaLabel}>Pending</span>
                  <span className={styles.metaMono}>{batch.pending.length}</span>
                </div>
                <span className={`status-pill ${batchStatusClass(batch.status)}`}>
                  {batchStatusLabel(batch.status)}
                </span>
              </div>

              {batch.description ? <p className={styles.heroDescription}>{batch.description}</p> : null}
            </header>

            <div className={styles.grid}>
              <section className={`teacher-card ${styles.panel} ${styles.panelAccent}`}>
                <div className={styles.sectionHead}>
                  <div>
                    <div className="teacher-page-kicker">Assignments delivered</div>
                    <h2 className="serif section-title">Everything this batch has worked on</h2>
                  </div>
                </div>
                <p className={styles.sectionHint}>
                  Results and diagnosis stay one click away for every delivery in this batch.
                </p>

                {deliveryLoadFailed ? (
                  <div className="teacher-empty">
                    <div className="serif teacher-empty-title">
                      Delivered assignments could not load.
                    </div>
                    <div className="teacher-empty-copy">
                      Refresh this page before assuming nothing has been delivered.
                    </div>
                  </div>
                ) : batch.deliveries.length === 0 ? (
                  <div className="teacher-empty">
                    <div className="serif teacher-empty-title">Nothing delivered yet.</div>
                    <div className="teacher-empty-copy">
                      Create an assignment, then deliver it here to start collecting answers and
                      reports.
                    </div>
                    <Link href="/teacher/assignments/new" className="btn btn-primary">
                      New assignment
                    </Link>
                  </div>
                ) : (
                  <div className={styles.reportList}>
                    {batch.deliveries.map((delivery) => (
                      <article key={delivery.delivery_id} className={styles.reportRow}>
                        <div className={styles.reportCopy}>
                          <div className={styles.reportMetaLine}>
                            <span className={styles.reportMetaMono}>
                              Delivered {formatDate(delivery.created_at)}
                            </span>
                            <span className={styles.metaDot} aria-hidden="true" />
                            <span className={styles.reportMetaMono}>
                              Deadline {formatDate(delivery.deadline)}
                            </span>
                          </div>
                          <div className={`serif ${styles.reportTitle}`}>
                            {delivery.assignment_title}
                          </div>
                        </div>

                        <div className={styles.reportActions}>
                          <span className={`status-pill ${deliveryStatusClass(delivery.status)}`}>
                            {deliveryStatusLabel(delivery.status)}
                          </span>
                          <div className={styles.reportLinks}>
                            {delivery.status === "published" || delivery.status === "open" ? (
                              <>
                                <DeliveryDeadlineForm
                                  deliveryId={delivery.delivery_id}
                                  deadline={delivery.deadline}
                                  batchId={batch.id}
                                />
                                <CancelDeliveryButton
                                  deliveryId={delivery.delivery_id}
                                  title={delivery.assignment_title}
                                  batchId={batch.id}
                                />
                              </>
                            ) : null}
                            {delivery.status === "cancelled" ? (
                              <RestoreDeliveryForm
                                deliveryId={delivery.delivery_id}
                                deadline={delivery.deadline}
                                batchId={batch.id}
                              />
                            ) : null}
                            {delivery.status !== "cancelled" ? (
                              <>
                                <Link
                                  href={`/teacher/deliveries/${delivery.delivery_id}/results`}
                                  className={styles.reportLink}
                                >
                                  Results
                                </Link>
                                <Link
                                  href={`/teacher/deliveries/${delivery.delivery_id}/diagnosis`}
                                  className={styles.reportLink}
                                >
                                  Diagnosis
                                </Link>
                              </>
                            ) : null}
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>

              <div className={styles.sideStack}>
                <section className={`teacher-card ${styles.panel}`}>
                  <div className={styles.sectionHead}>
                    <div>
                      <div className="teacher-page-kicker">Students</div>
                      <h2 className="serif section-title">Progress drill-downs</h2>
                    </div>
                  </div>
                  <p className={styles.sectionHint}>
                    Open a student to read trends, weak points, and answer evidence.
                  </p>

                  {enrollmentLoadFailed ? (
                    <div className="teacher-empty">
                      <div className="serif teacher-empty-title">Students could not load.</div>
                      <div className="teacher-empty-copy">
                        Refresh this page before assuming the roster is empty.
                      </div>
                    </div>
                  ) : batch.roster.length === 0 ? (
                    <div className="teacher-empty">
                      <div className="serif teacher-empty-title">No students yet.</div>
                      <div className="teacher-empty-copy">
                        Share the join code above. Student progress links appear here as soon as
                        they join.
                      </div>
                    </div>
                  ) : (
                    <div className={styles.studentList}>
                      {batch.roster.map((student) =>
                        student.student_id ? (
                          <Link
                            key={student.enrollment_id}
                            href={`/teacher/students/${student.student_id}/batches/${batch.id}`}
                            className={styles.studentRow}
                          >
                            <div className={styles.studentCopy}>
                              <span className={`serif ${styles.studentName}`}>
                                {student.student_name}
                              </span>
                              <span className={styles.studentMeta}>
                                Joined <span className={styles.studentMetaMono}>{formatDate(student.joined_at)}</span>
                              </span>
                            </div>
                            <span className={styles.studentHint}>View progress -&gt;</span>
                          </Link>
                        ) : (
                          <div key={student.enrollment_id} className={styles.studentRowStatic}>
                            <div className={styles.studentCopy}>
                              <span className={`serif ${styles.studentName}`}>
                                {student.student_name}
                              </span>
                              <span className={styles.studentMeta}>
                                Joined <span className={styles.studentMetaMono}>{formatDate(student.joined_at)}</span>
                              </span>
                            </div>
                          </div>
                        ),
                      )}
                    </div>
                  )}
                </section>

                <section className={`teacher-card ${styles.panel} ${styles.pendingPanel}`}>
                  <div className={styles.sectionHead}>
                    <div>
                      <div className="teacher-page-kicker">Join requests</div>
                      <h2 className="serif section-title">Students waiting to be accepted</h2>
                    </div>
                  </div>
                  <p className={styles.sectionHint}>
                    Accept requests here before students appear in the live roster.
                  </p>
                  {enrollmentLoadFailed ? (
                    <div className="teacher-empty">
                      <div className="serif teacher-empty-title">Join requests could not load.</div>
                      <div className="teacher-empty-copy">
                        Refresh this page before assuming there are no pending requests.
                      </div>
                    </div>
                  ) : (
                    <PendingRequests batchId={batch.id} pending={batch.pending} />
                  )}
                </section>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
