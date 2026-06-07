"use client";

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
  const [confirmState, setConfirmState] = useState<ConfirmQuestionsActionState | null>(null);
  const [pending, startTransition] = useTransition();
  const [refreshPending, startRefresh] = useTransition();

  const canConfirm = useMemo(() => {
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
  }, [questions]);

  function updateQuestion(clientId: string, patch: Partial<EditableQuestion>): void {
    setQuestions((current) =>
      current.map((question) =>
        question.client_id === clientId ? { ...question, ...patch } : question,
      ),
    );
    setConfirmState(null);
  }

  function addQuestion(): void {
    setQuestions((current) => [
      ...current,
      {
        client_id: newQuestionId(),
        question_number: String(current.length + 1),
        question_text: "",
        max_marks: 1,
        mark_scheme_text: "",
        is_selected: true,
        context_page_numbers: [],
      },
    ]);
  }

  function refreshPdfUrls(): void {
    startRefresh(async () => {
      const result = await refreshMaterialReadUrlsAction(assignmentId);
      if (result.ok) {
        setMaterialUrls(result.urls);
      }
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
      const result = await confirmQuestionsAction(assignmentId, payload);
      setConfirmState(result);
    });
  }

  return (
    <div className="review-layout">
      <section className="review-main">
        <div className="section-head">
          <div>
            <div className="section-kicker">Confirm questions</div>
            <h1 className="serif section-title">{initialReview.title}</h1>
            <p className="home-lede">
              Edit each question beside its mark scheme. Confirm only when every selected question
              is correct — empty fields block locking.
            </p>
          </div>
          <button type="button" className="btn btn-ghost" onClick={addQuestion}>
            + Add question
          </button>
        </div>

        <div className="review-question-list">
          {questions.map((question) => (
            <article
              key={question.client_id}
              className={`review-question-card ${question.is_selected ? "" : "review-question-card-muted"}`}
            >
              <div className="review-question-toolbar">
                <label className="review-toggle">
                  <input
                    type="checkbox"
                    checked={question.is_selected}
                    onChange={(event) =>
                      updateQuestion(question.client_id, { is_selected: event.target.checked })
                    }
                  />
                  <span>Include</span>
                </label>
                <label className="field review-field-inline">
                  <span className="field-label">Q#</span>
                  <input
                    className="field-input"
                    value={question.question_number}
                    onChange={(event) =>
                      updateQuestion(question.client_id, { question_number: event.target.value })
                    }
                  />
                </label>
                <label className="field review-field-inline">
                  <span className="field-label">Marks</span>
                  <input
                    className="field-input"
                    type="number"
                    min={1}
                    value={question.max_marks}
                    onChange={(event) =>
                      updateQuestion(question.client_id, {
                        max_marks: Number.parseInt(event.target.value, 10) || 0,
                      })
                    }
                  />
                </label>
              </div>

              {materialUrls && question.context_page_numbers.length > 0 ? (
                <div className="review-question-pages">
                  <div className="review-pdf-label">
                    Question paper — page
                    {question.context_page_numbers.length > 1 ? "s " : " "}
                    {question.context_page_numbers.join(", ")}
                  </div>
                  <iframe
                    title={`Question ${question.question_number} on the question paper`}
                    className="review-question-pdf"
                    loading="lazy"
                    src={qpPageUrl(
                      materialUrls.question_paper.signed_url,
                      question.context_page_numbers,
                    )}
                  />
                </div>
              ) : null}

              <div className="review-question-columns">
                <label className="field">
                  <span className="field-label">Question text (from OCR — correct if needed)</span>
                  <textarea
                    className="field-input review-textarea"
                    rows={8}
                    value={question.question_text}
                    onChange={(event) =>
                      updateQuestion(question.client_id, { question_text: event.target.value })
                    }
                  />
                </label>
                <label className="field">
                  <span className="field-label">Mark scheme text</span>
                  <textarea
                    className="field-input review-textarea"
                    rows={8}
                    value={question.mark_scheme_text}
                    onChange={(event) =>
                      updateQuestion(question.client_id, { mark_scheme_text: event.target.value })
                    }
                  />
                </label>
              </div>
            </article>
          ))}
        </div>

        <div className="review-actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={!canConfirm || pending}
            onClick={onConfirm}
          >
            {pending ? "Confirming…" : "Confirm and Lock"}
          </button>
          {!canConfirm ? (
            <p className="form-error">
              Every included question needs a number, question text, mark scheme, and positive
              marks.
            </p>
          ) : null}
          {confirmState?.ok ? (
            <p className="form-success">
              Locked {confirmState.confirmedQuestionCount} questions (
              {confirmState.totalMaxMarks} marks total). Assignment is ready for delivery.
            </p>
          ) : null}
          {confirmState && !confirmState.ok ? (
            <p className="form-error">{confirmState.message}</p>
          ) : null}
        </div>
      </section>

      <aside className="review-pdf-panel section-card">
        <div className="section-head">
          <div>
            <div className="section-kicker">Reference PDFs</div>
            <h2 className="serif section-title">Question paper & mark scheme</h2>
          </div>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={refreshPending}
            onClick={refreshPdfUrls}
          >
            {refreshPending ? "Refreshing…" : "Refresh links"}
          </button>
        </div>
        {materialUrls ? (
          <>
            <p className="review-pdf-hint">
              Links expire in {materialUrls.question_paper.expires_in_seconds}s — refresh if the
              viewer stops loading.
            </p>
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
          </>
        ) : (
          <p className="empty-state">Upload both PDFs to open reference documents here.</p>
        )}
      </aside>
    </div>
  );
}
