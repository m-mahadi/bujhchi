"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "../../../../components/ui/button";
import { Textarea } from "../../../../components/ui/input";
import { createBrowserSupabaseClient } from "../../../../lib/supabase/browser";

type Props = {
  answerId: string;
  type: "mcq" | "free_response";
  options: string[];
  existing: { selected_choice?: string; text?: string } | null;
};

export function OnlineResponseForm({ answerId, type, options, existing }: Props) {
  const router = useRouter();
  const [choice, setChoice] = useState(existing?.selected_choice ?? "");
  const [text, setText] = useState(existing?.text ?? "");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setMessage("");
    const token = (await createBrowserSupabaseClient().auth.getSession()).data.session?.access_token ?? "";
    const response = await fetch(`/api/v1/answers/${answerId}/online-response`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(type === "mcq" ? { selected_choice: choice } : { text }),
    });
    setBusy(false);
    setMessage(response.ok ? "Answer saved. You can update it until the deadline." : "Could not save this response.");
    if (response.ok) router.refresh();
  }

  return (
    <div className="online-response">
      {type === "mcq" ? (
        <fieldset>
          <legend>Choose one answer</legend>
          {options.map((option, index) => {
            const value = String.fromCharCode(65 + index);
            return <label key={value}><input type="radio" name={`answer-${answerId}`} value={value} checked={choice === value} onChange={() => setChoice(value)} /><b>{value}</b><span>{option}</span></label>;
          })}
        </fieldset>
      ) : (
        <label className="grid gap-2">Write your answer<Textarea value={text} onChange={(event) => setText(event.target.value)} /></label>
      )}
      <Button disabled={busy || (type === "mcq" ? !choice : !text.trim())} onClick={() => void submit()}>
        {busy ? "Saving…" : existing ? "Update answer" : "Submit answer"}
      </Button>
      {message ? <p role="status">{message}</p> : null}
    </div>
  );
}
