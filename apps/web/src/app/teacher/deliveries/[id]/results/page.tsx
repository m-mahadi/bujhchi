import Link from "next/link";
import { forbidden, notFound, redirect } from "next/navigation";

import { TeacherTopBar } from "../../../../../components/teacher-top-bar";
import { requireSession } from "../../../../../lib/auth/require-session";
import {
  loadDeliveryFullResults,
  type ResultCell,
  type ResultRow,
} from "../../../../../lib/teacher/full-results";
import styles from "./results.module.css";
import { GradeActions } from "./grade-actions";

type PageProps = { params: Promise<{ id: string }> };

function rowStatusLabel(row: ResultRow, gradingMode: string): string {
  switch (row.row_status) {
    case "graded":
      return "Released";
    case "graded_unpublished":
      return "Graded \u2014 not published";
    case "missed":
      return "Did not submit";
    case "processing":
      return gradingMode === "ai" ? "Grading" : "Awaiting grading";
    case "in_progress":
      return "In progress";
    default:
      return "Not started";
  }
}

function rowStatusClass(row: ResultRow): string {
  switch (row.row_status) {
    case "graded":
      return "status-completed";
    case "graded_unpublished":
      return "status-open";
    case "missed":
      return "status-held";
    case "processing":
      return "status-processing";
    case "in_progress":
      return "status-open";
    default:
      return "status-draft";
  }
}

function CellContent({ cell }: { cell: ResultCell }) {
  switch (cell.kind) {
    case "graded": {
      const toneClass =
        cell.awarded === cell.max
          ? "results-cell-perfect"
          : cell.awarded === 0
            ? "results-cell-zero"
            : "";
      return (
        <span className={`results-cell-mark ${toneClass}`}>
          {cell.awarded}
          <span className="results-cell-max">/{cell.max}</span>
        </span>
      );
    }
    case "blank":
      return <span className="results-cell-flag" title="Blank scan">BLK</span>;
    case "unreadable":
      return <span className="results-cell-flag results-cell-flag-ur" title="Unreadable scan">UR</span>;
    case "failed":
      return <span className="results-cell-flag results-cell-flag-err" title="Processing failed \u2014 ask the student to rescan">ERR</span>;
    case "missed":
      return <span className="results-cell-dash">--</span>;
    default:
      return <span className="results-cell-dash">..</span>;
  }
}

function Cell({ cell }: { cell: ResultCell }) {
  if ("answer_id" in cell) {
    return (
      <Link className="results-cell-link" href={`/teacher/answers/${cell.answer_id}/evidence`}>
        <CellContent cell={cell} />
      </Link>
    );
  }
  return <CellContent cell={cell} />;
}

export default async function FullResultsPage({ params }: PageProps) {
  const { id: deliveryId } = await params;
  const { supabase, session } = await requireSession({ allow: ["teacher"] });

  const teacher = await supabase
    .from("teachers")
    .select("id, full_name")
    .eq("auth_user_id", session.userId)
    .maybeSingle();

  if (teacher.error || !teacher.data?.id) {
    redirect("/login");
  }

  const result = await loadDeliveryFullResults(deliveryId, teacher.data.id);
  if (result.status === "forbidden") {
    forbidden();
  }
  if (result.status === "not_found") {
    notFound();
  }

  const { data } = result;

  return (
    <div className="page-shell teacher-shell">
      <TeacherTopBar teacherName={teacher.data.full_name} active="assignments" />

      <main className="app-content teacher-page teacher-page--wide">
        <div className={styles.page}>
          <header className={`teacher-page-header ${styles.header}`}>
            <div className="teacher-page-header-copy">
              <div className="teacher-page-kicker">Full results</div>
              <h1 className="serif teacher-page-title">{data.assignment_title}</h1>
              <p className="teacher-page-subtitle">
                Read the full grid, then jump into diagnosis or question-level patterns.
              </p>
              <div className={styles.metaRow}>
                {data.batch_name ? <span className={styles.metaChip}>{data.batch_name}</span> : null}
                <span className={styles.metaChip}>
                  <span className={styles.metaMono}>{data.submitted_count}</span> of{" "}
                  <span className={styles.metaMono}>{data.student_count}</span> submitted
                </span>
                {data.graded_average !== null ? (
                  <span className={styles.metaChip}>
                    Average <span className={styles.metaMono}>{data.graded_average}</span>/
                    <span className={styles.metaMono}>{data.total_max_marks}</span>
                  </span>
                ) : null}
              </div>
            </div>

            <div className="teacher-page-actions">
              <Link href={`/teacher/deliveries/${deliveryId}/grade`} className="btn btn-primary">
                Grade submissions
              </Link>
              {data.grading_mode === "manual" || data.grading_mode === "ai_assist" ? (
                <GradeActions
                  deliveryId={deliveryId}
                  canPublish={data.all_answers_graded}
                  published={data.grades_published_at !== null}
                />
              ) : null}
              <Link href={`/teacher/deliveries/${deliveryId}/diagnosis`} className="btn btn-ghost">Class diagnosis</Link>
              <Link href={`/teacher/deliveries/${deliveryId}/regrade-requests`} className="btn btn-ghost">Regrade requests</Link>
              {data.columns.length > 0 ? (
                <Link
                  href={`/teacher/deliveries/${deliveryId}/questions/${data.columns[0]!.assignment_question_id}`}
                  className="btn btn-ghost"
                >
                  Per question
                </Link>
              ) : null}
            </div>
          </header>

          <nav className="delivery-tabs" aria-label="Delivery views">
            <Link href={`/teacher/deliveries/${deliveryId}/grade`} className="delivery-tab">Grade</Link>
            <span className="delivery-tab delivery-tab-active" aria-current="page">
              Full results
            </span>
            <Link href={`/teacher/deliveries/${deliveryId}/diagnosis`} className="delivery-tab">
              Class diagnosis
            </Link>
            {data.columns.length > 0 ? (
              <Link
                href={`/teacher/deliveries/${deliveryId}/questions/${data.columns[0]!.assignment_question_id}`}
                className="delivery-tab"
              >
                Per question
              </Link>
            ) : null}
          </nav>

          <div className={styles.legendCard}>
            <div className="results-legend">
              <span>
                <span className="results-swatch results-swatch-high" /> perfect
              </span>
              <span>
                <span className="results-swatch results-swatch-mid" /> partial
              </span>
              <span>
                <span className="results-swatch results-swatch-low" /> zero / unreadable
              </span>
              <span>BLK blank</span>
              <span>ERR failed</span>
              <span>-- missed</span>
            </div>
          </div>

          {data.rows.length === 0 ? (
            <div className={`section-card ${styles.emptyCard}`}>
              <div className="teacher-empty">
                <div className="serif teacher-empty-title">No submission slots yet.</div>
                <div className="teacher-empty-copy">
                  This delivery exists, but there are no student rows to render in the results grid.
                </div>
              </div>
            </div>
          ) : (
            <div className={styles.tableCard}>
              <div className={styles.tableWrap}>
                <div className="results-table" role="table" aria-label="Full results">
                  <div className="results-row results-row-head" role="row">
                    <div className="results-student-col" role="columnheader">
                      Student
                    </div>
                    {data.columns.map((column) => (
                      <Link
                        key={column.assignment_question_id}
                        href={`/teacher/deliveries/${deliveryId}/questions/${column.assignment_question_id}`}
                        className="results-q-col results-q-col-link"
                        role="columnheader"
                      >
                        <span className="results-q-num">Q{column.question_number}</span>
                        <span className="results-q-max">/{column.max_marks}</span>
                      </Link>
                    ))}
                    <div className="results-total-col" role="columnheader">
                      Total
                    </div>
                    <div className="results-status-col" role="columnheader">
                      Status
                    </div>
                  </div>

                  {data.rows.map((row) => (
                    <div key={row.student_id} className="results-row" role="row">
                      <div className="results-student-col" role="cell">
                        {row.student_name}
                      </div>
                      {row.cells.map((cell, index) => (
                        <div
                          key={data.columns[index]?.assignment_question_id ?? index}
                          className="results-q-col"
                          role="cell"
                        >
                          <Cell cell={cell} />
                        </div>
                      ))}
                      <div className="results-total-col" role="cell">
                        {row.total_awarded === null ? (
                          <span className="results-cell-dash">--</span>
                        ) : (
                          <span className="results-total-mark">
                            {row.total_awarded}
                            <span className="results-cell-max">/{data.total_max_marks}</span>
                            {row.percent !== null ? (
                              <span className="results-total-pct">{row.percent}%</span>
                            ) : null}
                          </span>
                        )}
                      </div>
                      <div className="results-status-col" role="cell">
                        <span className={`status-pill results-status-chip ${rowStatusClass(row)}`}>
                          {rowStatusLabel(row, data.grading_mode)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          <section className={styles.statistics} aria-label="Assignment statistics">
            <div><span className="teacher-page-kicker">Assignment statistics</span><h2 className="serif">Where the class lost marks</h2></div>
            <div className={styles.statGrid}>{data.question_statistics.map((question) => <article key={question.assignment_question_id} className="section-card"><h3>Question {question.question_number}</h3><p>{question.graded_count} graded answers</p><div className={styles.distribution} aria-label={`Question ${question.question_number} score distribution`}>{question.score_distribution.map((bucket) => <div key={bucket.score}><span>{bucket.score}</span><i style={{ width: `${bucket.percent}%` }} /><b>{bucket.count} · {bucket.percent}%</b></div>)}</div>{question.rubric_frequencies.length ? <ul className={styles.rubricStats}>{question.rubric_frequencies.map((item) => <li key={item.rubric_item_id}><span>{item.label}</span><b>{item.lost_percent}% of class lost this mark</b></li>)}</ul> : <p>No rubric data yet.</p>}</article>)}</div>
          </section>
        </div>
      </main>
    </div>
  );
}
