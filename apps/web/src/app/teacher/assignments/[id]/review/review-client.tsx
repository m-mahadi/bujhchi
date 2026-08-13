"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";

import type {
  ConfirmQuestionItem,
  QuestionReviewItem,
  QuestionReviewResponse,
} from "@bujhchi/contracts";
import type { MaterialReadUrlsResponse } from "@bujhchi/contracts";

import {
  confirmQuestionsAction,
  refreshMaterialReadUrlsAction,
  type ConfirmQuestionsActionState,
} from "./actions";

type EditableQuestion = ConfirmQuestionItem & {
  client_id: string;
  context_page_numbers: number[];
};

function newQuestionId(): string {
  return `new-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function toEditable(questions: QuestionReviewItem[]): EditableQuestion[] {
  return questions.map((question, index) => ({
    client_id: `draft-${index}`,
    question_number: question.question_number,
    question_text: question.question_text,
    max_marks: question.max_marks,
    mark_scheme_text: question.mark_scheme_text,
    is_selected: question.is_selected,
    context_page_numbers: question.context_page_numbers,
  }));
}

/** A signed QP URL jumped to the question's first page via the PDF viewer fragment. */
function qpPageUrl(signedUrl: string, pages: number[]): string {
  const page = pages[0] ?? 1;
  return `${signedUrl}#page=${page}&view=FitH`;
}

function selectedQuestionValid(question: EditableQuestion): boolean {
  if (!question.is_selected) {
    return true;
  }
  return (
    question.question_number.trim().length > 0 &&
    question.question_text.trim().length > 0 &&
    question.mark_scheme_text.trim().length > 0 &&
    question.max_marks > 0
  );
}

type Props = {
  assignmentId: string;
  initialReview: QuestionReviewResponse;
  initialMaterialUrls: MaterialReadUrlsResponse | null;
};

export function AssignmentReviewClient({
  assignmentId,
  initialReview,
  initialMaterialUrls,
}: Props) {
  const [questions, setQuestions] = useState<EditableQuestion[]>(() =>
    toEditable(initialReview.questions),
  );
  const [materialUrls, setMaterialUrls] = useState<MaterialReadUrlsResponse | null>(
    initialMaterialUrls,
  );
  const [activeId, setActiveId] = useState<string | null>(
    () => toEditable(initialReview.questions)[0]?.client_id ?? null,
  );
  const [confirmState, setConfirmState] = useState<ConfirmQuestionsActionState | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [refreshPending, startRefresh] = useTransition();
  const router = useRouter();

  // QP↔MS guard: when the extractor flags that the mark scheme may not match the
  // question paper, the teacher must consciously acknowledge before locking, so a
  // mismatched pair can never reach students silently.
  const matchReview = initialReview.match_assessment;
  const needsMatchReview = matchReview?.status === "needs_review";
  const [overrideMismatch, setOverrideMismatch] = useState(false);

  const selectedCount = useMemo(() => questions.filter((q) => q.is_selected).length, [questions]);
  const selectedMarks = useMemo(
    () => questions.filter((q) => q.is_selected).reduce((sum, q) => sum + (q.max_marks || 0), 0),
    [questions],
  );
  const active = useMemo(
    () => questions.find((q) => q.client_id === activeId) ?? null,
    [questions, activeId],
  );

  const canConfirm = useMemo(() => {
    // Block locking a flagged mismatch until the teacher acknowledges it.
    if (needsMatchReview && !overrideMismatch) {
      return false;
    }
    const selected = questions.filter((q) => q.is_selected);
    if (selected.length === 0) {
      return false;
    }
    const numbers = new Set<string>();
    for (const question of selected) {
      if (!selectedQuestionValid(question)) {
        return false;
      }
      if (numbers.has(question.question_number.trim())) {
        return false;
      }
      numbers.add(question.question_number.trim());
    }
    return true;
  }, [questions, needsMatchReview, overrideMismatch]);

  function updateQuestion(clientId: string, patch: Partial<EditableQuestion>): void {
    if (pending) {
      return;
    }
    setQuestions((current) =>
      current.map((question) =>
        question.client_id === clientId ? { ...question, ...patch } : question,
      ),
    );
    setConfirmState(null);
  }

  function setAllSelected(selected: boolean): void {
    if (pending) {
      return;
    }
    setQuestions((current) => current.map((q) => ({ ...q, is_selected: selected })));
    setConfirmState(null);
  }

  function addQuestion(): void {
    if (pending) {
      return;
    }
    const id = newQuestionId();
    setQuestions((current) => [
      ...current,
      {
        client_id: id,
        question_number: String(current.length + 1),
        question_text: "",
        max_marks: 1,
        mark_scheme_text: "",
        is_selected: true,
        context_page_numbers: [],
      },
    ]);
    setActiveId(id);
  }

  function refreshPdfUrls(): void {
    startRefresh(async () => {
      setRefreshError(null);
      const result = await refreshMaterialReadUrlsAction(assignmentId);
      if (result.ok) {
        setMaterialUrls(result.urls);
        return;
      }
      setRefreshError(result.message);
    });
  }

  function onConfirm(): void {
    startTransition(async () => {
      const payload: ConfirmQuestionItem[] = questions.map((question) => ({
        question_number: question.question_number.trim(),
        question_text: question.question_text.trim(),
        max_marks: question.max_marks,
        mark_scheme_text: question.mark_scheme_text.trim(),
        is_selected: question.is_selected,
      }));
      const result = await confirmQuestionsAction(assignmentId, payload, overrideMismatch);
      setConfirmState(result);
      if (result.ok) {
        // Locking is step 2 of 3 — carry the teacher straight to delivery
        // instead of dead-ending on a success message.
        router.push(`/teacher/assignments/${assignmentId}/deliver`);
      }
    });
  }

  return (
    <div className="review-shell">
      <div className="section-head">
        <div>
          <div className="section-kicker">Confirm questions</div>
          <h1 className="serif section-title">{initialReview.title}</h1>
          <p className="home-lede">
            Tick the questions to include, click one to check its text and mark scheme, then lock.
          </p>
        </div>
        <button type="button" className="btn btn-ghost" disabled={pending} onClick={addQuestion}>
          + Add question
        </button>
      </div>

      {needsMatchReview && matchReview ? (
        <section className="section-card review-mismatch">
          <div className="review-mismatch-title">⚠ This mark scheme may not match this question paper</div>
          <p className="review-mismatch-reason">{matchReview.reason}</p>
          <p className="review-mismatch-help">
            Open the reference PDFs below and check they are the same paper. If they don&rsquo;t
            match, go back and re-upload the correct files — otherwise students will be graded
            against the wrong mark scheme.
          </p>
          <label className="review-mismatch-ack">
            <input
              type="checkbox"
              checked={overrideMismatch}
              disabled={pending}
              onChange={(event) => setOverrideMismatch(event.target.checked)}
            />
            <span>I&rsquo;ve checked the documents — this mark scheme is correct for this question paper.</span>
          </label>
        </section>
      ) : null}

      {/* Compact question grid — one small card per question */}
      <div className="review-qgrid">
        {questions.map((question) => {
          const invalid = question.is_selected && !selectedQuestionValid(question);
          const isActive = question.client_id === activeId;
          return (
            <div
              key={question.client_id}
              role="button"
              tabIndex={0}
              onClick={() => setActiveId(question.client_id)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") setActiveId(question.client_id);
              }}
              className={[
                "review-qcard",
                isActive ? "review-qcard-active" : "",
                !question.is_selected ? "review-qcard-off" : "",
                invalid ? "review-qcard-invalid" : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <div className="review-qcard-top">
                <label
                  className="review-qcard-check"
                  onClick={(event) => event.stopPropagation()}
                >
                  <input
                    type="checkbox"
                    checked={question.is_selected}
                    disabled={pending}
                    onChange={(event) =>
                      updateQuestion(question.client_id, { is_selected: event.target.checked })
                    }
                  />
                </label>
                <span className="serif review-qcard-num">
                  Q{question.question_number || "?"}
                </span>
                <span className="results-mono review-qcard-marks">
                  {question.max_marks || 0}m
                </span>
              </div>
              <p className="review-qcard-text">
                {question.question_text.trim() || (
                  <span className="review-qcard-missing">No question text</span>
                )}
              </p>
              {invalid ? <span className="review-qcard-flag">needs attention</span> : null}
            </div>
          );
        })}
      </div>

      {/* Editor for the active question */}
      {active ? (
        <section className="section-card review-editor">
          <div className="review-editor-toolbar">
            <span className="serif review-editor-title">Question {active.question_number || "?"}</span>
            <label className="review-toggle">
              <input
                type="checkbox"
                checked={active.is_selected}
                disabled={pending}
                onChange={(event) =>
                  updateQuestion(active.client_id, { is_selected: event.target.checked })
                }
              />
              <span>Include in assignment</span>
            </label>
            <div className="review-editor-fields">
              <label className="field review-field-inline">
                <span className="field-label">Q#</span>
                <input
                  className="field-input"
                  value={active.question_number}
                  disabled={pending}
                  onChange={(event) =>
                    updateQuestion(active.client_id, { question_number: event.target.value })
                  }
                />
              </label>
              <label className="field review-field-inline">
                <span className="field-label">Marks</span>
                <input
                  className="field-input"
                  type="number"
                  min={1}
                  value={active.max_marks}
                  disabled={pending}
                  onChange={(event) =>
                    updateQuestion(active.client_id, {
                      max_marks: Number.parseInt(event.target.value, 10) || 0,
                    })
                  }
                />
              </label>
            </div>
          </div>

          <div className="review-question-columns">
            <label className="field">
              <span className="field-label">Question text (from OCR — correct if needed)</span>
              <textarea
                className="field-input review-textarea"
                rows={9}
                value={active.question_text}
                disabled={pending}
                onChange={(event) =>
                  updateQuestion(active.client_id, { question_text: event.target.value })
                }
              />
            </label>
            <label className="field">
              <span className="field-label">Mark scheme text</span>
              <textarea
                className="field-input review-textarea"
                rows={9}
                value={active.mark_scheme_text}
                disabled={pending}
                onChange={(event) =>
                  updateQuestion(active.client_id, { mark_scheme_text: event.target.value })
                }
              />
            </label>
          </div>

          {materialUrls && active.context_page_numbers.length > 0 ? (
            <details className="review-editor-pdf">
              <summary>
                Question paper — page
                {active.context_page_numbers.length > 1 ? "s " : " "}
                {active.context_page_numbers.join(", ")}
              </summary>
              <iframe
                title={`Question ${active.question_number} on the question paper`}
                className="review-question-pdf"
                loading="lazy"
                src={qpPageUrl(materialUrls.question_paper.signed_url, active.context_page_numbers)}
              />
            </details>
          ) : null}
        </section>
      ) : null}

      {/* Reference PDFs (collapsed by default — the per-question page above is
          usually enough) */}
      <details className="section-card review-reference">
        <summary className="review-reference-summary">
          <span>
            <span className="section-kicker">Reference PDFs</span>
            <span className="serif review-reference-title">Question paper &amp; mark scheme</span>
          </span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={refreshPending}
            onClick={(event) => {
              event.preventDefault();
              refreshPdfUrls();
            }}
          >
            {refreshPending ? "Refreshing…" : "Refresh links"}
          </button>
        </summary>
        {refreshError ? <p className="form-error">{refreshError}</p> : null}
        {materialUrls ? (
          <div className="review-reference-frames">
            <div className="review-pdf-frame">
              <div className="review-pdf-label">Question paper</div>
              <iframe
                title="Question paper PDF"
                className="review-pdf-embed"
                src={materialUrls.question_paper.signed_url}
              />
            </div>
            <div className="review-pdf-frame">
              <div className="review-pdf-label">Mark scheme (teacher only)</div>
              <iframe
                title="Mark scheme PDF"
                className="review-pdf-embed"
                src={materialUrls.mark_scheme.signed_url}
              />
            </div>
          </div>
        ) : (
          <p className="empty-state">Upload both PDFs to open reference documents here.</p>
        )}
      </details>

      {/* Sticky: lock is always reachable without scrolling to the bottom. */}
      <div className="review-actionbar">
        <div className="review-actionbar-info">
          <span className="review-actionbar-count">
            {selectedCount} of {questions.length} included · {selectedMarks} marks
          </span>
          <span className="review-actionbar-links">
            <button type="button" className="link-btn" disabled={pending} onClick={() => setAllSelected(true)}>
              Include all
            </button>
            <span aria-hidden> · </span>
            <button type="button" className="link-btn" disabled={pending} onClick={() => setAllSelected(false)}>
              Clear
            </button>
          </span>
        </div>
        <div className="review-actionbar-cta">
          {!canConfirm ? (
            <span className="review-actionbar-hint">
              {needsMatchReview && !overrideMismatch
                ? "Check the paper / mark-scheme warning above, then tick the box to continue."
                : selectedCount === 0
                  ? "Include at least one question."
                  : "A flagged question is missing text, mark scheme, marks, or has a duplicate number."}
            </span>
          ) : null}
          {confirmState?.ok ? (
            <span className="form-success">
              Locked {confirmState.confirmedQuestionCount} questions — taking you to delivery…
            </span>
          ) : null}
          {confirmState && !confirmState.ok ? (
            <span className="form-error">{confirmState.message}</span>
          ) : null}
          <button
            type="button"
            className="btn btn-primary"
            disabled={!canConfirm || pending}
            onClick={onConfirm}
          >
            {pending ? "Confirming…" : "Confirm and Lock"}
          </button>
        </div>
      </div>
    </div>
  );
}
