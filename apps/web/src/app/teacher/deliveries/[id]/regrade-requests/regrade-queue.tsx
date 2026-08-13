"use client";

import Link from "next/link";
import { useState } from "react";

import { createBrowserSupabaseClient } from "../../../../../lib/supabase/browser";
import type { TeacherRegradeRequest } from "../../../../../lib/teacher/regrade-requests";

export function RegradeQueue({ deliveryId, initial }: { deliveryId: string; initial: TeacherRegradeRequest[] }) {
  const [items, setItems] = useState(initial);
  const [response, setResponse] = useState<Record<string, string>>({});
  const [adjustment, setAdjustment] = useState<Record<string, number>>({});
  async function update(item: TeacherRegradeRequest, action: "respond" | "close") {
    const session = await createBrowserSupabaseClient().auth.getSession();
    const result = await fetch(`/api/v1/teacher/regrade-requests/${item.id}`, { method: "PATCH", headers: { Authorization: `Bearer ${session.data.session?.access_token ?? ""}`, "Content-Type": "application/json" }, body: JSON.stringify({ action, response: response[item.id], point_adjustment: action === "respond" ? (adjustment[item.id] ?? item.point_adjustment) : undefined }) });
    if (result.ok) setItems((current) => current.map((row) => row.id === item.id ? { ...row, status: action === "close" ? "closed" : "resolved", teacher_response: response[item.id] ?? row.teacher_response, point_adjustment: adjustment[item.id] ?? row.point_adjustment } : row));
  }
  if (!items.length) return <div className="section-card"><p>No regrade requests.</p></div>;
  return <div className="regrade-queue">{items.map((item) => <article className="section-card" key={item.id}><header><div><strong>{item.student_name}</strong><span>Question {item.question_number} · {item.awarded_marks ?? 0}/{item.max_marks}</span></div><span className={`status-pill status-${item.status}`}>{item.status}</span></header><p>{item.reason}</p>{item.teacher_response ? <blockquote>{item.teacher_response}</blockquote> : null}{item.status !== "closed" ? <><label>Point adjustment<input type="number" value={adjustment[item.id] ?? item.point_adjustment} onChange={(event) => setAdjustment((current) => ({ ...current, [item.id]: Number(event.target.value) }))} /></label><label>Response<textarea value={response[item.id] ?? ""} onChange={(event) => setResponse((current) => ({ ...current, [item.id]: event.target.value }))} /></label><div><button className="btn btn-primary" disabled={!response[item.id]?.trim()} onClick={() => void update(item, "respond")}>Respond & adjust</button><button className="btn btn-ghost" onClick={() => void update(item, "close")}>Close</button><Link className="btn btn-ghost" href={`/teacher/deliveries/${deliveryId}/grade`}>Open grader</Link></div></> : null}</article>)}</div>;
}
