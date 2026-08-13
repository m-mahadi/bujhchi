"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "../../../../../components/ui/button";
import { createBrowserSupabaseClient } from "../../../../../lib/supabase/browser";

async function token(): Promise<string> {
  const session = await createBrowserSupabaseClient().auth.getSession();
  return session.data.session?.access_token ?? "";
}

export function GradeActions({
  deliveryId,
  canPublish,
  published,
}: {
  deliveryId: string;
  canPublish: boolean;
  published: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<"publish" | "export" | null>(null);
  const [message, setMessage] = useState("");

  async function publish() {
    if (!canPublish || published || !window.confirm("Publish these grades to every student now?")) return;
    setBusy("publish"); setMessage("");
    const response = await fetch(`/api/v1/teacher/deliveries/${deliveryId}/publish-grades`, {
      method: "POST",
      headers: { Authorization: `Bearer ${await token()}` },
    });
    setBusy(null);
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { error?: { message?: string } } | null;
      setMessage(body?.error?.message ?? "Grades could not be published.");
      return;
    }
    setMessage("Grades published.");
    router.refresh();
  }

  async function exportCsv() {
    setBusy("export"); setMessage("");
    const response = await fetch(`/api/v1/teacher/deliveries/${deliveryId}/grades.csv`, {
      headers: { Authorization: `Bearer ${await token()}` },
    });
    setBusy(null);
    if (!response.ok) { setMessage("CSV export failed."); return; }
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = url; link.download = `delivery-${deliveryId}-grades.csv`; link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <Button disabled={!canPublish || published || busy !== null} onClick={() => void publish()}>
        {published ? "Grades published" : busy === "publish" ? "Publishing…" : "Publish grades"}
      </Button>
      <Button variant="outline" disabled={busy !== null} onClick={() => void exportCsv()}>
        {busy === "export" ? "Exporting…" : "Export CSV"}
      </Button>
      {!published && !canPublish ? <span role="status">Grade every answer to publish.</span> : null}
      {message ? <span role="status">{message}</span> : null}
    </>
  );
}
