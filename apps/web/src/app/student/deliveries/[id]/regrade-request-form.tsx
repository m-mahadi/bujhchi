"use client";

import { useState } from "react";

import { createBrowserSupabaseClient } from "../../../../lib/supabase/browser";

export function RegradeRequestForm({ answerId, existingStatus }: { answerId: string; existingStatus?: string }) {
  const [reason, setReason] = useState("");
  const [status, setStatus] = useState(existingStatus ?? "");
  const [busy, setBusy] = useState(false);
  async function submit() {
    if (!reason.trim()) return;
    setBusy(true);
    const session = await createBrowserSupabaseClient().auth.getSession();
    const response = await fetch(`/api/v1/answers/${answerId}/regrade-requests`, {
      method: "POST", headers: { Authorization: `Bearer ${session.data.session?.access_token ?? ""}`, "Content-Type": "application/json" },
      body: JSON.stringify({ reason }),
    });
    setBusy(false);
    if (response.ok) { setStatus("open"); setReason(""); }
    else setStatus("error");
  }
  if (status && status !== "closed" && status !== "error") return <p className="stu-question-note">Regrade request: {status}</p>;
  return <div className="stu-regrade"><textarea aria-label="Why should this answer be regraded?" placeholder="Explain what the teacher should review" value={reason} onChange={(event) => setReason(event.target.value)} /><button type="button" disabled={busy || !reason.trim()} onClick={() => void submit()}>{busy ? "Sending…" : "Request regrade"}</button>{status === "error" ? <span role="alert">Could not send the request.</span> : null}</div>;
}
