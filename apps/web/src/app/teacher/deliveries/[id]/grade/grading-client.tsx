"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import type { AnswerAnnotation } from "@bujhchi/contracts";

import { AnswerAnnotationLayer } from "../../../../../components/answer-annotation-layer";
import { MathText } from "../../../../../components/question-content/math-text";
import { Button } from "../../../../../components/ui/button";
import { cleanQuestionTextForRender, formatMarkSchemeCriterion } from "../../../../../lib/question-content/question-text";
import { createBrowserSupabaseClient } from "../../../../../lib/supabase/browser";
import { graderShortcut, nextUngradedPosition } from "../../../../../lib/teacher/grader-shortcuts";
import type { ManualGradingAnswer, ManualGradingDelivery, ManualRubricItem } from "../../../../../lib/teacher/manual-grading-delivery";
import styles from "./grading.module.css";

async function bearer() {
  const session = await createBrowserSupabaseClient().auth.getSession();
  return session.data.session?.access_token ?? "";
}

async function mutate(url: string, method: string, body?: unknown) {
  const response = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${await bearer()}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw new Error("Save failed");
  return response.json();
}

export function GradingClient({ initial }: { initial: ManualGradingDelivery }) {
  const [data, setData] = useState(initial);
  const [first] = useState(() => {
    for (let q = 0; q < initial.questions.length; q += 1) {
      const a = initial.questions[q]!.answers.findIndex((answer) => answer.status !== "graded");
      if (a >= 0) return [q, a] as const;
    }
    return [0, 0] as const;
  });
  const [questionIndex, setQuestionIndex] = useState(first[0]);
  const [answerIndex, setAnswerIndex] = useState(first[1]);
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [scanUrl, setScanUrl] = useState("");
  const [questionPdfUrl, setQuestionPdfUrl] = useState("");
  const [questionPdfLoading, setQuestionPdfLoading] = useState(false);
  const [evidenceView, setEvidenceView] = useState<"answer" | "question">("answer");
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [newPoints, setNewPoints] = useState(0);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [editPoints, setEditPoints] = useState(0);
  const [mergeSource, setMergeSource] = useState("");
  const [annotationTool, setAnnotationTool] = useState<"none" | "pen" | "text">("none");
  const [zoom, setZoom] = useState(100);
  const [fitToScreen, setFitToScreen] = useState(true);
  const [rotation, setRotation] = useState(0);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [annotations, setAnnotations] = useState<AnswerAnnotation[]>([]);
  const [annotationsDirty, setAnnotationsDirty] = useState(false);
  const [mcqSelections, setMcqSelections] = useState<Record<number, string>>( {} );
  const [publishBusy, setPublishBusy] = useState(false);
  const [published, setPublished] = useState(initial.grades_published_at !== null);
  const [publishMessage, setPublishMessage] = useState("");
  const saveQueue = useRef(Promise.resolve());
  const questionPdfCache = useRef(new Map<string, { url: string; expiresAt: number }>());
  const question = data.questions[questionIndex];
  const answer = question?.answers[answerIndex];
  const questionId = question?.id;
  const answerId = answer?.id;
  const answerAnnotations = answer?.annotations;
  const answerMcqResponses = answer?.mcq_responses;
  const answerImageIdsKey = answer?.image_ids.join(",") ?? "";
  const answerScanSplitId = answer?.scan_split_id ?? null;

  useEffect(() => {
    setAnnotations(answerAnnotations ?? []);
    setAnnotationsDirty(false);
    setAnnotationTool("none");
    setFitToScreen(true);
    setZoom(100);
    setRotation(0);
    setMcqSelections(Object.fromEntries((answerMcqResponses ?? []).map((item) => [item.item_number, item.selected_choice ?? ""])));
  }, [answerId, answerAnnotations, answerMcqResponses]);

  useEffect(() => {
    let live = true;
    setImageUrls([]);
    setScanUrl("");
    if (!answerId) return;
    void (async () => {
      const token = await bearer();
      const imageIds = answerImageIdsKey ? answerImageIdsKey.split(",") : [];
      const urls = await Promise.all(imageIds.map(async (id) => {
        const response = await fetch(`/api/v1/evidence/answer-images/${id}`, { headers: { Authorization: `Bearer ${token}` } });
        if (!response.ok) return "";
        return ((await response.json()) as { signed_url: string }).signed_url;
      }));
      if (live) setImageUrls(urls.filter(Boolean));
      if (answerScanSplitId) {
        const scan = await fetch(`/api/v1/teacher/scan-splits/${answerScanSplitId}`, { headers: { Authorization: `Bearer ${token}` } });
        if (live && scan.ok) setScanUrl(((await scan.json()) as { signed_url: string }).signed_url);
      }
    })();
    return () => { live = false; };
  }, [answerId, answerImageIdsKey, answerScanSplitId]);

  useEffect(() => {
    let live = true;
    setQuestionPdfUrl("");
    setQuestionPdfLoading(false);
    if (!answerId || !questionId) return;
    const cached = questionPdfCache.current.get(questionId);
    if (cached && cached.expiresAt > Date.now()) {
      setQuestionPdfUrl(cached.url);
      return;
    }
    setQuestionPdfLoading(true);
    void (async () => {
      try {
        const response = await fetch(`/api/v1/student/question-pdf/${answerId}`, {
          headers: { Authorization: `Bearer ${await bearer()}` },
        });
        if (live && response.ok) {
          const body = (await response.json()) as { signed_url: string; expires_in_seconds: number };
          questionPdfCache.current.set(questionId, {
            url: body.signed_url,
            expiresAt: Date.now() + Math.max(30, body.expires_in_seconds - 20) * 1000,
          });
          setQuestionPdfUrl(body.signed_url);
        }
      } finally {
        if (live) setQuestionPdfLoading(false);
      }
    })().catch(() => undefined);
    return () => { live = false; };
  }, [answerId, questionId]);

  function replaceAnswer(answerId: string, next: Partial<ManualGradingAnswer>) {
    setData((current) => ({ ...current, questions: current.questions.map((q) => ({ ...q, answers: q.answers.map((a) => a.id === answerId ? { ...a, ...next } : a) })) }));
  }

  function saveAnswer(body: unknown) {
    if (!answer) return;
    const target = answer;
    setError("");
    saveQueue.current = saveQueue.current.catch(() => undefined).then(async () => {
      try {
        const result = await mutate(`/api/v1/answers/${target.id}/rubric-marks`, "POST", body) as { answer: ManualGradingAnswer; applied_rubric_item_ids?: string[] };
        replaceAnswer(target.id, {
          status: result.answer.status,
          awarded_marks: result.answer.awarded_marks,
          point_adjustment: result.answer.point_adjustment,
          teacher_comment: result.answer.teacher_comment ?? target.teacher_comment,
          ...(result.applied_rubric_item_ids ? { applied_rubric_item_ids: result.applied_rubric_item_ids } : {}),
        });
      } catch { setError("Could not save this grade. Try again."); }
    });
    return saveQueue.current;
  }

  function go(q: number, a: number) { setQuestionIndex(q); setAnswerIndex(a); setError(""); }
  function nextUngraded() {
    const position = nextUngradedPosition(data.questions, questionIndex, answerIndex);
    if (position) go(position[0], position[1]);
  }
  function previous() {
    if (answerIndex > 0) go(questionIndex, answerIndex - 1);
    else if (questionIndex > 0) go(questionIndex - 1, Math.max(0, data.questions[questionIndex - 1]!.answers.length - 1));
  }
  function next() {
    if (!question) return;
    if (answerIndex < question.answers.length - 1) go(questionIndex, answerIndex + 1);
    else if (questionIndex < data.questions.length - 1) go(questionIndex + 1, 0);
  }
  function toggleEvidenceView() {
    setEvidenceView((current) => current === "answer" ? "question" : "answer");
  }
  function changeZoom(amount: number) {
    setFitToScreen(false);
    setZoom((value) => Math.max(60, Math.min(160, (fitToScreen ? 100 : value) + amount)));
  }
  function fitAnswerToScreen() {
    setFitToScreen(true);
    setZoom(100);
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (event.key === "Escape" && showShortcuts) { setShowShortcuts(false); return; }
      if (showShortcuts) return;
      if (!question || !answer || event.repeat || target?.closest("input, textarea, select, button, a, [contenteditable=true]")) return;
      const action = graderShortcut(event);
      if (!action) return;
      event.preventDefault();
      if (action.type === "rubric") {
        const item = question.rubric_items[action.index];
        if (item) void saveAnswer({ rubric_item_id: item.id, applied: !answer.applied_rubric_item_ids.includes(item.id) });
      } else if (action.type === "next") next();
      else if (action.type === "previous") previous();
      else if (action.type === "next_ungraded") nextUngraded();
      else if (action.type === "zoom_in") changeZoom(10);
      else if (action.type === "zoom_out") changeZoom(-10);
      else if (action.type === "fit") fitAnswerToScreen();
      else if (action.type === "rotate") { setFitToScreen(false); setRotation((value) => (value + 90) % 360); }
      else if (action.type === "tool") setAnnotationTool(action.tool);
      else if (action.type === "view") toggleEvidenceView();
      else if (action.type === "help") setShowShortcuts(true);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  async function addItem() {
    if (!question || !newLabel.trim()) return;
    try {
      const item = await mutate(`/api/v1/assignment-questions/${question.id}/rubric-items`, "POST", { label: newLabel, points: newPoints }) as ManualRubricItem;
      setData((current) => ({ ...current, questions: current.questions.map((q, i) => i === questionIndex ? { ...q, rubric_items: [...q.rubric_items, item] } : q) }));
      setNewLabel(""); setNewPoints(0); setAdding(false);
    } catch { setError("Could not add the rubric item."); }
  }

  function beginEdit(item: ManualRubricItem) {
    setEditingItemId(item.id);
    setEditLabel(item.label);
    setEditPoints(item.points);
  }

  async function saveItem(itemId: string) {
    if (!question || !editLabel.trim()) return;
    try {
      await mutate(`/api/v1/assignment-questions/${question.id}/rubric-items/${itemId}`, "PATCH", { label: editLabel, points: editPoints });
      window.location.reload();
    } catch { setError("Could not update the rubric item."); }
  }

  async function deleteItem(item: ManualRubricItem) {
    if (!question) return;
    if (!window.confirm(`Delete “${item.label}”? Scores using it will be recalculated.`)) return;
    try {
      await mutate(`/api/v1/assignment-questions/${question.id}/rubric-items/${item.id}`, "DELETE");
      window.location.reload();
    } catch { setError("Could not delete the rubric item."); }
  }

  async function confirmAssist() {
    if (!answer?.suggestion) return;
    try {
      const result = await mutate(`/api/v1/answers/${answer.id}/grading-suggestion/confirm`, "POST") as { answer: ManualGradingAnswer; applied_rubric_item_ids: string[] };
      replaceAnswer(answer.id, { status: result.answer.status, awarded_marks: result.answer.awarded_marks, applied_rubric_item_ids: result.applied_rubric_item_ids, suggestion: { ...answer.suggestion, status: "confirmed" } });
    } catch { setError("Could not confirm the suggestion."); }
  }

  async function renameCurrentGroup() {
    const group = question?.groups.find((item) => item.id === answer?.suggestion?.group_id);
    if (!group || !question) return;
    const questionId = question.id;
    const name = window.prompt("Group name", group.name)?.trim(); if (!name) return;
    try {
      await mutate(`/api/v1/grading-groups/${group.id}`, "PATCH", { name });
      setData((current) => ({ ...current, questions: current.questions.map((q) => q.id === questionId ? { ...q, groups: q.groups.map((item) => item.id === group.id ? { ...item, name } : item) } : q) }));
    } catch { setError("Could not rename the group."); }
  }

  async function mergeCurrentGroup() {
    const targetId = answer?.suggestion?.group_id; if (!targetId || !mergeSource) return;
    try { await mutate(`/api/v1/grading-groups/${targetId}/merge`, "POST", { source_group_id: mergeSource }); window.location.reload(); }
    catch { setError("Could not merge the groups."); }
  }

  async function ungroupCurrentAnswer() {
    if (!answer) return;
    try { await mutate(`/api/v1/answers/${answer.id}/grading-group`, "DELETE"); window.location.reload(); }
    catch { setError("Could not ungroup this answer."); }
  }

  function changeAnnotations(next: AnswerAnnotation[]) {
    setAnnotations(next);
    setAnnotationsDirty(true);
  }

  async function saveAnnotations() {
    if (!answer) return;
    try {
      await mutate(`/api/v1/answers/${answer.id}/annotations`, "PUT", { annotations });
      replaceAnswer(answer.id, { annotations });
      setAnnotationsDirty(false);
      setError("");
    } catch { setError("Could not save the annotations."); }
  }

  async function configureMcq() {
    if (!question) return;
    const raw = window.prompt("Correct choices in order, separated by commas (example: B,D,A)")?.toUpperCase();
    if (!raw) return; const choices = raw.split(",").map((item) => item.trim()).filter(Boolean);
    if (!choices.length || choices.some((item) => !["A", "B", "C", "D", "E"].includes(item))) { setError("Use only A, B, C, D, or E choices."); return; }
    try {
      const result = await mutate(`/api/v1/assignment-questions/${question.id}/mcq-key`, "PUT", { key: choices.map((correct_choice, index) => ({ item_number: index + 1, correct_choice, points: 1 })) }) as { key: ManualGradingDelivery["questions"][number]["mcq_key"] };
      setData((current) => ({ ...current, questions: current.questions.map((item) => item.id === question.id ? { ...item, mcq_key: result.key } : item) }));
    } catch { setError("Could not save the MCQ key. Check that its marks fit this question."); }
  }

  async function gradeMcq() {
    if (!answer || !question.mcq_key.length) return;
    try {
      const result = await mutate(`/api/v1/answers/${answer.id}/mcq-grade`, "POST", { responses: question.mcq_key.map((item) => ({ item_number: item.item_number, selected_choice: mcqSelections[item.item_number] || null })) }) as { answer: ManualGradingAnswer; score: { items: Array<{ item_number: number; selected_choice: string | null; correct: boolean }> } };
      replaceAnswer(answer.id, { status: result.answer.status, awarded_marks: result.answer.awarded_marks, mcq_responses: result.score.items.map((item) => ({ item_number: item.item_number, selected_choice: item.selected_choice, is_correct: item.correct })) });
    } catch { setError("Could not grade the bubble responses."); }
  }

  async function publishGrades() {
    if (published || publishBusy || !window.confirm("Publish these grades to every student now?")) return;
    setPublishBusy(true); setPublishMessage("");
    try {
      const response = await fetch(`/api/v1/teacher/deliveries/${data.id}/publish-grades`, {
        method: "POST",
        headers: { Authorization: `Bearer ${await bearer()}` },
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: { message?: string } } | null;
        setPublishMessage(body?.error?.message ?? "Grades could not be published.");
        return;
      }
      setPublished(true);
      setPublishMessage("Grades published.");
    } catch {
      setPublishMessage("Grades could not be published.");
    } finally {
      setPublishBusy(false);
    }
  }

  if (!question || !answer) return <main className={styles.empty}>No submitted answers are ready to grade.</main>;
  const graded = question.answers.filter((a) => a.status === "graded").length;
  const allAnswersGraded = data.questions.every((item) => item.answers.every((itemAnswer) => itemAnswer.status === "graded"));
  const showPublishBanner = ["manual", "ai_assist"].includes(data.grading_mode) && initial.grades_published_at === null && allAnswersGraded;
  const currentGroup = question.groups.find((group) => group.id === answer.suggestion?.group_id);
  const groupConfirmed = currentGroup?.member_answer_ids.filter((id) => question.answers.find((item) => item.id === id)?.suggestion?.status === "confirmed").length ?? 0;

  return (
    <main className={styles.shell}>
      <header className={styles.header}>
        <div><span className={styles.kicker}>Manual grading</span><h1>{data.title}</h1></div>
        <div className={styles.headerLinks}><Link href={`/teacher/deliveries/${data.id}/scan`}>Scan papers</Link><Link href={`/teacher/deliveries/${data.id}/results`}>Full results</Link></div>
      </header>
      {showPublishBanner ? <section className="section-card" role="status"><strong>All answers graded.</strong> <Button disabled={published || publishBusy} onClick={() => void publishGrades()}>{published ? "Grades published" : publishBusy ? "Publishing\u2026" : "Publish grades"}</Button>{publishMessage ? <span>{publishMessage}</span> : null}</section> : null}
      <div className={styles.workspace}>
        <aside className={styles.rail} aria-label="Questions">
          <strong>Questions</strong>
          {data.questions.map((q, qIndex) => {
            const done = q.answers.filter((a) => a.status === "graded").length;
            return <button key={q.id} className={qIndex === questionIndex ? styles.activeQuestion : ""} onClick={() => go(qIndex, Math.max(0, q.answers.findIndex((a) => a.status !== "graded")))}><span>Q{q.number}</span><small>{done === q.answers.length && done > 0 ? "✓ " : ""}{done}/{q.answers.length}</small></button>;
          })}
          <strong className={styles.studentLabel}>Q{question.number} students</strong>
          {question.answers.map((a, i) => <button key={a.id} className={i === answerIndex ? styles.activeStudent : ""} onClick={() => go(questionIndex, i)}><span>{a.status === "graded" ? "✓" : "○"} {a.student_name}</span></button>)}
        </aside>

        <section className={styles.evidence}>
          <div className={styles.evidenceHead}><div><strong>{answer.student_name}</strong><span>Question {question.number}</span></div><div className={styles.evidenceActions}><button aria-keyshortcuts="v" onClick={(event) => { event.currentTarget.blur(); toggleEvidenceView(); }}><kbd>V</kbd> Show {evidenceView === "answer" ? "question" : "answer"}</button><span>{answer.awarded_marks ?? "—"}/{answer.max_marks}</span></div></div>
          {evidenceView === "question" ? questionPdfUrl ? (
            <section className={styles.questionPaper} aria-label="Original question paper">
              <div className={styles.documentLabel}>Original question paper</div>
              <iframe title={`Question ${question.number} paper`} src={`${questionPdfUrl}#view=FitH`} />
            </section>
          ) : questionPdfLoading ? (
            <div className={styles.questionLoading}>Loading original question paper…</div>
          ) : question.text ? <div className={styles.questionText}><MathText text={cleanQuestionTextForRender(question.text)} /></div> : <div className={styles.questionLoading}>No original question paper is available.</div> : <>
            {answer.online_response_text ? <article className={styles.onlineAnswer}><span>Online free response</span><p>{answer.online_response_text}</p></article> : null}
            {imageUrls.length || scanUrl ? <div className={styles.annotationTools} aria-label="Paper tools">
              <button aria-keyshortcuts="m" className={annotationTool === "none" ? styles.toolOn : ""} onClick={() => setAnnotationTool("none")}><kbd>M</kbd> Move</button>
              {imageUrls.length ? <><button aria-keyshortcuts="d" className={annotationTool === "pen" ? styles.toolOn : ""} onClick={() => setAnnotationTool("pen")}><kbd>D</kbd> Draw</button><button aria-keyshortcuts="c" className={annotationTool === "text" ? styles.toolOn : ""} onClick={() => setAnnotationTool("text")}><kbd>C</kbd> Comment</button></> : null}
              <span className={styles.toolDivider} />
              <button aria-keyshortcuts="0" className={fitToScreen ? styles.toolOn : ""} onClick={fitAnswerToScreen}><kbd>0</kbd> Fit</button><button aria-label="Zoom out" onClick={() => changeZoom(-10)}>−</button><output aria-label="Paper zoom">{fitToScreen ? "Fit" : `${zoom}%`}</output><button aria-label="Zoom in" onClick={() => changeZoom(10)}>+</button>
              <button aria-keyshortcuts="Shift+R" onClick={() => { setFitToScreen(false); setRotation((value) => (value + 90) % 360); }}>↻ Rotate</button>
              {imageUrls.length ? <><button disabled={!annotations.length} onClick={() => changeAnnotations(annotations.slice(0, -1))}>Undo</button><button disabled={!annotationsDirty} className={annotationsDirty ? styles.saveAnnotations : ""} onClick={() => void saveAnnotations()}>{annotationsDirty ? "Save marks" : "Saved"}</button></> : null}
            </div> : null}
            {imageUrls.length ? <div className={`${styles.paperTransform} ${fitToScreen ? styles.paperFit : ""}`} style={{ "--paper-zoom": fitToScreen ? 1 : zoom / 100, "--paper-rotation": `${rotation}deg` } as CSSProperties}>{imageUrls.map((url, index) => <AnswerAnnotationLayer key={url} src={url} alt={`Answer page ${index + 1}`} page={index} annotations={annotations} tool={annotationTool} onChange={changeAnnotations} />)}</div> : scanUrl ? <div className={`${styles.paperTransform} ${fitToScreen ? styles.paperFit : ""}`} style={{ "--paper-zoom": fitToScreen ? 1 : zoom / 100, "--paper-rotation": `${rotation}deg` } as CSSProperties}><iframe className={styles.scanPdf} title="Scanned student paper" src={`${scanUrl}#page=${answer.scan_page_number ?? 1}&view=Fit`} /></div> : answer.online_response_text ? null : <div className={styles.noImage}>No answer image or class scan uploaded.</div>}
          </>}
        </section>

        <aside className={styles.rubric}>
          <div className={styles.rubricHead}><div><strong>Mark scheme</strong><span>{graded} of {question.answers.length} students graded</span></div><b>{answer.awarded_marks ?? 0}/{answer.max_marks}</b></div>
          {data.grading_mode === "ai_assist" && answer.suggestion ? (
            <section className={styles.assist} aria-label="AI grading suggestion">
              <div><strong>Suggestion · {answer.suggestion.suggested_marks}/{answer.max_marks}</strong><span>{answer.suggestion.status === "confirmed" ? "Confirmed" : "Waiting for you"}</span></div>
              {answer.suggestion.teacher_feedback ? <p>{answer.suggestion.teacher_feedback}</p> : null}
              {currentGroup ? <p><b>{currentGroup.name}</b> · {groupConfirmed} of {currentGroup.member_answer_ids.length} confirmed</p> : null}
              {answer.suggestion.status === "pending" ? <button onClick={() => void confirmAssist()}>Apply suggestion</button> : null}
              {currentGroup ? <div className={styles.groupTools}>
                <button onClick={() => void renameCurrentGroup()}>Rename</button>
                <button onClick={() => void ungroupCurrentAnswer()}>Ungroup</button>
                {question.groups.length > 1 ? <><select aria-label="Group to merge" value={mergeSource} onChange={(event) => setMergeSource(event.target.value)}><option value="">Merge another group…</option>{question.groups.filter((group) => group.id !== currentGroup.id).map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</select><button disabled={!mergeSource} onClick={() => void mergeCurrentGroup()}>Merge</button></> : null}
              </div> : null}
            </section>
          ) : null}
          <div className={styles.items}>
            {question.rubric_items.map((item, index) => {
              const on = answer.applied_rubric_item_ids.includes(item.id);
              const criterion = formatMarkSchemeCriterion(item.label, item.mark_code);
              return editingItemId === item.id ? <div key={item.id} className={styles.editForm}><input aria-label="Rubric label" value={editLabel} onChange={(event) => setEditLabel(event.target.value)} /><input aria-label="Rubric points" type="number" value={editPoints} onChange={(event) => setEditPoints(Number(event.target.value))} /><div><button onClick={() => void saveItem(item.id)}>Save</button><button onClick={() => setEditingItemId(null)}>Cancel</button><button className={styles.deleteItem} onClick={() => void deleteItem(item)}>Delete</button></div></div> : <div key={item.id} className={styles.itemRow}><button aria-keyshortcuts={index < 9 ? String(index + 1) : undefined} className={`${styles.itemToggle} ${on ? styles.itemOn : ""}`} onClick={() => void saveAnswer({ rubric_item_id: item.id, applied: !on })}><kbd>{index + 1}</kbd><div className={styles.itemLabel}>{criterion.markCode ? <span className={styles.markCode}>{criterion.markCode}</span> : null}<MathText text={criterion.text} /></div><b>{item.points > 0 ? "+" : ""}{item.points}</b></button><button className={styles.editItem} aria-label={`Edit ${item.label}`} onClick={() => beginEdit(item)}>Edit</button></div>;
            })}
          </div>
          {question.response_type === "mcq" ? <details className={styles.mcq}><summary>Bubble sheet grading</summary><div><strong>Answer key</strong><button onClick={() => void configureMcq()}>{question.mcq_key.length ? "Edit key" : "Set answer key"}</button></div>{question.mcq_key.length ? <><div className={styles.mcqGrid}>{question.mcq_key.map((item) => <label key={item.item_number}><span>{item.item_number}</span><select aria-label={`Bubble ${item.item_number}`} value={mcqSelections[item.item_number] ?? ""} onChange={(event) => setMcqSelections((current) => ({ ...current, [item.item_number]: event.target.value }))}><option value="">Blank</option>{["A", "B", "C", "D", "E"].map((choice) => <option value={choice} key={choice}>{choice}</option>)}</select></label>)}</div><button onClick={() => void gradeMcq()}>Grade bubbles deterministically</button></> : <p>Add an A–E key, then transcribe the marked bubbles from the uploaded sheet.</p>}</details> : null}
          {adding ? <div className={styles.addForm}><input aria-label="Rubric label" value={newLabel} onChange={(e) => setNewLabel(e.target.value)} placeholder="Rubric item" /><input aria-label="Points" type="number" value={newPoints} onChange={(e) => setNewPoints(Number(e.target.value))} /><button onClick={() => void addItem()}>Save item</button></div> : <button className={styles.addButton} onClick={() => setAdding(true)}>+ Add item</button>}
          <label className={styles.field}>Manual adjustment<input type="number" defaultValue={answer.point_adjustment} key={`${answer.id}-adjustment`} onBlur={(e) => void saveAnswer({ point_adjustment: Number(e.target.value) })} /></label>
          <label className={styles.field}>Comment<textarea defaultValue={answer.teacher_comment} key={`${answer.id}-comment`} placeholder="Optional teacher comment" onBlur={(e) => void saveAnswer({ teacher_comment: e.target.value })} /></label>
          {error ? <p className={styles.error}>{error}</p> : null}
        </aside>
      </div>
      <footer className={styles.footer}>
        <Button variant="outline" aria-keyshortcuts="ArrowLeft" onClick={previous} disabled={questionIndex === 0 && answerIndex === 0}>← Previous</Button>
        <Button variant="ghost" className={styles.shortcutHint} onClick={() => setShowShortcuts(true)}><kbd>?</kbd> Keyboard shortcuts</Button>
        <span>Q{question.number} · {answerIndex + 1} of {question.answers.length}</span>
        <Button variant="outline" aria-keyshortcuts="Enter ArrowRight" onClick={next} disabled={questionIndex === data.questions.length - 1 && answerIndex === question.answers.length - 1}>Next →</Button>
        <Button aria-keyshortcuts="z" onClick={nextUngraded}>Next ungraded <kbd>Z</kbd> →</Button>
      </footer>
      {showShortcuts ? <div className={styles.shortcutBackdrop} role="presentation" onMouseDown={() => setShowShortcuts(false)}><section className={styles.shortcutDialog} role="dialog" aria-modal="true" aria-labelledby="shortcut-title" onMouseDown={(event) => event.stopPropagation()}><header><div><span className={styles.kicker}>Grade without reaching for the mouse</span><h2 id="shortcut-title">Keyboard shortcuts</h2></div><button aria-label="Close shortcuts" onClick={() => setShowShortcuts(false)}>×</button></header><div className={styles.shortcutGrid}>
        <div><strong>Grade</strong><p><kbd>1–9</kbd><span>Toggle rubric item</span></p><p><kbd>←</kbd><span>Previous answer</span></p><p><kbd>Enter / →</kbd><span>Next answer</span></p><p><kbd>Z</kbd><span>Next ungraded</span></p></div>
        <div><strong>Paper</strong><p><kbd>V</kbd><span>Question / answer</span></p><p><kbd>0</kbd><span>Fit answer to screen</span></p><p><kbd>G / F</kbd><span>Zoom in / out</span></p><p><kbd>Shift R</kbd><span>Rotate page</span></p><p><kbd>M</kbd><span>Move paper</span></p><p><kbd>D / C</kbd><span>Draw / comment</span></p></div>
      </div><small>Shortcuts pause while you type in a field. Press Esc to close.</small></section></div> : null}
    </main>
  );
}
