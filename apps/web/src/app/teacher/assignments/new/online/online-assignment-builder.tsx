"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createBrowserSupabaseClient } from "../../../../../lib/supabase/browser";

type Question = { response_type: "mcq" | "free_response"; question_text: string; max_marks: number; options?: string[]; correct_choice?: string };
const fresh = (): Question => ({ response_type: "free_response", question_text: "", max_marks: 1 });

export function OnlineAssignmentBuilder() {
  const router = useRouter(); const [title, setTitle] = useState(""); const [subject, setSubject] = useState(""); const [questions, setQuestions] = useState<Question[]>([fresh()]); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  function update(index: number, next: Partial<Question>) { setQuestions((current) => current.map((q, i) => i === index ? { ...q, ...next } : q)); }
  async function create() {
    setBusy(true); setError(""); const token = (await createBrowserSupabaseClient().auth.getSession()).data.session?.access_token ?? "";
    const body = { title, subject, questions: questions.map((q) => q.response_type === "mcq" ? { ...q, options: q.options ?? ["", ""], correct_choice: q.correct_choice ?? "A" } : { response_type: q.response_type, question_text: q.question_text, max_marks: q.max_marks }) };
    const response = await fetch("/api/v1/teacher/online-assignments", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) }); setBusy(false);
    if (!response.ok) { setError("Check the title, questions, choices, and marks."); return; }
    router.push(`/teacher/assignments/${((await response.json()) as { assignment_id: string }).assignment_id}/deliver`);
  }
  return <section className="section-card online-builder"><label>Assignment title<input value={title} onChange={(e) => setTitle(e.target.value)} /></label><label>Subject<input value={subject} onChange={(e) => setSubject(e.target.value)} /></label>{questions.map((question, index) => <article key={index}><header><strong>Question {index + 1}</strong>{questions.length > 1 ? <button onClick={() => setQuestions((current) => current.filter((_, i) => i !== index))}>Remove</button> : null}</header><label>Type<select value={question.response_type} onChange={(e) => update(index, { response_type: e.target.value as Question["response_type"], ...(e.target.value === "mcq" ? { options: ["", ""], correct_choice: "A" } : {}) })}><option value="free_response">Free response</option><option value="mcq">Multiple choice</option></select></label><label>Question<textarea value={question.question_text} onChange={(e) => update(index, { question_text: e.target.value })} /></label><label>Marks<input type="number" min="1" value={question.max_marks} onChange={(e) => update(index, { max_marks: Number(e.target.value) })} /></label>{question.response_type === "mcq" ? <div className="online-options"><strong>Choices</strong>{(question.options ?? []).map((option, choiceIndex) => <label key={choiceIndex}><input type="radio" name={`correct-${index}`} checked={question.correct_choice === String.fromCharCode(65 + choiceIndex)} onChange={() => update(index, { correct_choice: String.fromCharCode(65 + choiceIndex) })} /><span>{String.fromCharCode(65 + choiceIndex)}</span><input value={option} onChange={(e) => update(index, { options: (question.options ?? []).map((item, i) => i === choiceIndex ? e.target.value : item) })} /></label>)}{(question.options?.length ?? 0) < 5 ? <button onClick={() => update(index, { options: [...(question.options ?? []), ""] })}>Add choice</button> : null}</div> : null}</article>)}<button className="btn btn-ghost" onClick={() => setQuestions((current) => [...current, fresh()])}>Add question</button><button className="btn btn-primary" disabled={busy} onClick={() => void create()}>{busy ? "Creating…" : "Create and deliver"}</button>{error ? <p className="form-error">{error}</p> : null}</section>;
}
