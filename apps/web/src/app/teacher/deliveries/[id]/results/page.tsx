import Link from "next/link";
import { forbidden, notFound, redirect } from "next/navigation";

import { TeacherTopBar } from "../../../../../components/teacher-top-bar";
import { requireSession } from "../../../../../lib/auth/require-session";
import {
  loadDeliveryFullResults,
  type ResultCell,
  type ResultRow,
} from "../../../../../lib/teacher/full-results";

type PageProps = { params: Promise<{ id: string }> };

function rowStatusLabel(row: ResultRow): string {
  switch (row.row_status) {
    case "graded":
      return "Graded";
    case "missed":
      return "Did not submit";
    case "processing":
      return "Processing";
    case "in_progress":
      return "In progress";
    default:
      return "Not started";
  }
}

function CellContent({ cell }: { cell: ResultCell }) {
  switch (cell.kind) {
    case "graded": {
      const pct = cell.max > 0 ? cell.awarded / cell.max : 0;
      const tone = pct >= 0.85 ? "results-cell-high" : pct >= 0.4 ? "results-cell-mid" : "results-cell-low";
      return (
        <span className={`results-cell-mark ${tone}`}>
          {cell.awarded}
          <span className="results-cell-max">/{cell.max}</span>
        </span>
      );
    }
    case "blank":
      return <span className="results-cell-flag">BLK</span>;
    case "unreadable":
      return <span className="results-cell-flag results-cell-flag-ur">UR</span>;
    case "failed":
      return <span className="results-cell-flag results-cell-flag-err">ERR</span>;
    case "missed":
      return <span className="results-cell-dash">—</span>;
    default:
      return <span className="results-cell-dash">·</span>;
  }
}

function Cell({ cell }: { cell: ResultCell }) {
  // Resolved answers link to the evidence viewer (Block 31); pending/missed don't.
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
    <div className="page-shell">
      <TeacherTopBar teacherName={teacher.data.full_name} />
      <main className="app-content">
        <div className="results-header">
          <div className="section-kicker">Full Results</div>
          <h1 className="serif results-title">{data.assignment_title}</h1>
          <div className="results-meta">
            {data.batch_name ? <span>{data.batch_name}</span> : null}
            <span>
              {data.submitted_count} of {data.student_count} submitted
            </span>
            {data.graded_average !== null ? (
              <span>
                Average{" "}
                <span className="results-mono">
                  {data.graded_average}/{data.total_max_marks}
                </span>
              </span>
            ) : null}
          </div>
        </div>

        <nav className="delivery-tabs" aria-label="Delivery views">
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

        <div className="results-legend">
          <span>
            <span className="results-swatch results-swatch-high" /> Full / high
          </span>
          <span>
            <span className="results-swatch results-swatch-mid" /> Partial
          </span>
          <span>
            <span className="results-swatch results-swatch-low" /> Low
          </span>
          <span>BLK left blank</span>
          <span>UR unreadable</span>
          <span>ERR grading failed</span>
          <span>— did not submit</span>
        </div>

        {data.rows.length === 0 ? (
          <div className="empty-state">No students have a submission slot for this delivery yet.</div>
        ) : (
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
                  <span className="results-mono results-q-num">Q{column.question_number}</span>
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
              <div
                key={row.student_id}
                className={`results-row ${row.row_status === "missed" ? "results-row-missed" : ""}`}
                role="row"
              >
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
                    <span className="results-cell-dash">—</span>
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
                  <span
                    className={`results-status ${row.row_status === "missed" ? "results-status-missed" : ""}`}
                  >
                    {rowStatusLabel(row)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
