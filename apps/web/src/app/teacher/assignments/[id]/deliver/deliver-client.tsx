"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";

import { MathText } from "../../../../../components/question-content/math-text";
import { cleanQuestionTextForRender } from "../../../../../lib/question-content/question-text";
import { deliverAssignmentAction, type DeliverActionState } from "./actions";

type BatchOption = { id: string; name: string; subject: string; student_count: number };
type PreviewQuestion = { question_number: string; question_text: string; max_marks: number };

/** Local datetime-local string (yyyy-MM-ddTHH:mm) for "n days from now at 20:00". */
function presetValue(daysFromNow: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  d.setHours(20, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const PRESETS = [
  { label: "Tomorrow 8 PM", days: 1 },
  { label: "In 3 days", days: 3 },
  { label: "In a week", days: 7 },
] as const;

function deadlineDisplay(value: string): { date: string; time: string } | null {
  if (!value) return null;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms);
  return {
    date: d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" }),
    time: d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }),
  };
}

export function DeliverClient({
  assignmentId,
  assignmentTitle,
  subject,
  questions,
  totalMarks,
  batches,
  balance,
  gradingMode,
}: {
  assignmentId: string;
  assignmentTitle: string;
  subject: string;
  questions: PreviewQuestion[];
  totalMarks: number;
  batches: BatchOption[];
  balance: number;
  gradingMode: string;
}) {
  const [state, formAction, pending] = useActionState<DeliverActionState, FormData>(
    deliverAssignmentAction,
    null,
  );
  const [batchId, setBatchId] = useState(batches.length === 1 ? batches[0]!.id : "");
  const [deadline, setDeadline] = useState("");

  const chosen = useMemo(() => batches.find((b) => b.id === batchId) ?? null, [batches, batchId]);
  const estimatedChecks = gradingMode === "ai" && chosen ? questions.length * chosen.student_count : gradingMode === "ai" ? null : 0;
  // When the balance can't cover every student, show the concrete shortfall:
  // Show how much can be checked automatically; manual grading remains available for the rest.
  const coverage = useMemo(() => {
    if (!chosen || estimatedChecks === null || estimatedChecks <= balance) return null;
    const perStudent = questions.length;
    const covered = perStudent > 0 ? Math.floor(balance / perStudent) : 0;
    return { covered, uncovered: chosen.student_count - covered, total: chosen.student_count };
  }, [chosen, estimatedChecks, balance, questions.length]);
  const display = deadlineDisplay(deadline);
  const previewLimit = 4;

  if (state?.ok) {
    return (
      <section className="section-card deliver-success">
        <div className="section-kicker">Delivered</div>
        <h2 className="serif section-title">
          {state.submissionsCreated} student{state.submissionsCreated === 1 ? "" : "s"} can now
          start working
        </h2>
        <p className="diagnosis-muted">
          {gradingMode === "ai" ? "Answers are marked live as students scan them." : "Submissions enter your Gradescope-style manual grading queue."} Results appear in the delivery workspace.
        </p>
        <div className="deliver-success-actions">
          <Link href={`/teacher/deliveries/${state.deliveryId}/results`} className="btn btn-primary">
            View results
          </Link>
          <Link href="/teacher/home" className="btn btn-ghost">
            Back to home
          </Link>
        </div>
      </section>
    );
  }

  return (
    <div className="deliver-grid">
      {/* Student-facing preview */}
      <section>
        <div className="deliver-col-label">Student-facing preview</div>
        <div className="section-card deliver-preview">
          <div className="deliver-preview-head">
            <div className="deliver-preview-title">
              {subject ? <span className="deliver-preview-kicker">{subject}</span> : null}
              <span className="serif deliver-preview-name">{assignmentTitle}</span>
            </div>
            <span className="results-mono deliver-preview-meta">
              {questions.length} questions · {totalMarks} marks
            </span>
          </div>
          {questions.slice(0, previewLimit).map((q) => (
            <div key={q.question_number} className="deliver-preview-row">
              <span className="results-mono deliver-preview-qn">Q{q.question_number}</span>
              <div className="serif deliver-preview-text">
                <MathText text={cleanQuestionTextForRender(q.question_text)} clamp={2} />
              </div>
              <span className="serif deliver-preview-marks bj-num">[{q.max_marks}]</span>
            </div>
          ))}
          {questions.length > previewLimit ? (
            <div className="deliver-preview-more">
              + {questions
                .slice(previewLimit)
                .map((q) => `Q${q.question_number}`)
                .join(" · ")}
            </div>
          ) : null}
        </div>
      </section>

      {/* Batch, deadline, cost */}
      <form action={formAction} className="deliver-side">
        <input type="hidden" name="assignment_id" value={assignmentId} />
        <input type="hidden" name="batch_id" value={batchId} />

        <div>
          <div className="deliver-col-label">Deliver to batch</div>
          {batches.length === 0 ? (
            <div className="empty-state">
              You have no active batches yet. Create one from Home first.
            </div>
          ) : (
            <div className="deliver-batch-list">
              {batches.map((b) => {
                const on = b.id === batchId;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setBatchId(on ? "" : b.id)}
                    className={`deliver-batch${on ? " deliver-batch-on" : ""}`}
                  >
                    <span className={`deliver-check${on ? " deliver-check-on" : ""}`} aria-hidden>
                      ✓
                    </span>
                    <span className="deliver-batch-copy">
                      <span className="deliver-batch-name">{b.name}</span>
                      <span className="deliver-batch-meta">
                        {b.subject} · {b.student_count} student{b.student_count === 1 ? "" : "s"}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div>
          <div className="deliver-col-label">Deadline</div>
          <div className="section-card deliver-deadline">
            {display ? (
              <div className="deliver-deadline-display">
                <span className="serif deliver-deadline-date">{display.date}</span>
                <span className="results-mono deliver-deadline-time">{display.time}</span>
              </div>
            ) : (
              <div className="deliver-deadline-hint">Pick when students must hand in.</div>
            )}
            <input
              className="field-input"
              type="datetime-local"
              name="deadline"
              required
              value={deadline}
              onChange={(event) => setDeadline(event.target.value)}
            />
            <div className="deadline-presets">
              {PRESETS.map((p) => (
                <button
                  key={p.days}
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setDeadline(presetValue(p.days))}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <p className="deliver-deadline-note">
              Late uploads close at the deadline; unfinished work is handed in automatically.
            </p>
          </div>
        </div>

        {gradingMode === "ai" ? <div className="deliver-cost">
          <div className="section-kicker">Automatic-check capacity</div>
          <div className="deliver-cost-row">
            <span>Questions × students</span>
            <span className="bj-num">
              {chosen ? `${questions.length} × ${chosen.student_count}` : "—"}
            </span>
          </div>
          <div className="deliver-cost-row">
            <span>Estimated checks</span>
            <span className="serif deliver-cost-big bj-num">{estimatedChecks ?? "—"}</span>
          </div>
          <div className="deliver-cost-row deliver-cost-balance">
            <span>Your balance</span>
            <span className="bj-num">{balance} checks</span>
          </div>
          {coverage ? (
            <p className="deliver-cost-warn">
              Your {balance} check{balance === 1 ? "" : "s"} won&rsquo;t cover all {coverage.total}{" "}
              students — about {coverage.covered} can be checked automatically. The remaining {coverage.uncovered}
              stay available for manual mark-scheme grading.
            </p>
          ) : null}
        </div> : <div className="deliver-cost"><div className="section-kicker">Grading mode</div><div className="deliver-cost-row"><span>Teacher grading</span><span className="bj-num">Manual-first</span></div><div className="deliver-cost-row"><span>AI usage</span><span className="serif deliver-cost-big">Optional assist only</span></div></div>}

        {state && !state.ok ? <p className="form-error">{state.message}</p> : null}

        <button
          type="submit"
          className="btn btn-primary deliver-submit"
          disabled={pending || !batchId || !deadline}
        >
          {pending
            ? "Delivering…"
            : chosen
              ? `Deliver to ${chosen.name}`
              : "Deliver to batch"}
        </button>
      </form>
    </div>
  );
}
