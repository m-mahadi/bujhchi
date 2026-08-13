"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { markAssignmentReadyForReview } from "../../new/actions";

type Props = {
  assignmentId: string;
  status: "pending" | "extracting" | "failed";
  errorMessage?: string | null;
};

/**
 * Shown while an assignment is not yet ready for question review. While the
 * worker is extracting, it auto-refreshes so the teacher lands on the editor
 * automatically; on failure it surfaces a calm message + a retry that re-queues
 * extraction.
 */
export function ExtractionStatusPanel({ assignmentId, status, errorMessage }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [retryError, setRetryError] = useState<string | null>(null);

  const inProgress = status === "pending" || status === "extracting";

  useEffect(() => {
    if (!inProgress) return;
    const timer = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(timer);
  }, [inProgress, router]);

  function retry(): void {
    setRetryError(null);
    startTransition(async () => {
      const result = await markAssignmentReadyForReview(assignmentId);
      if (result.ok) {
        router.refresh();
      } else {
        setRetryError(result.message);
      }
    });
  }

  if (inProgress) {
    return (
      <div className="extraction-panel">
        <div className="extraction-spinner" aria-hidden />
        <h2 className="serif extraction-title">Reading your paper…</h2>
        <p className="extraction-lede">
          We&rsquo;re extracting the questions and mark scheme from your PDFs. This usually takes
          under a minute — this page refreshes itself.
        </p>
      </div>
    );
  }

  return (
    <div className="extraction-panel">
      <h2 className="serif extraction-title">We couldn&rsquo;t read this paper automatically</h2>
      <p className="extraction-lede">
        The extractor didn&rsquo;t return usable questions. You can try again, or check that both
        PDFs are the right files and clearly legible.
      </p>
      {errorMessage ? <p className="extraction-detail">Reason: {errorMessage}</p> : null}
      <button type="button" className="btn btn-primary" disabled={pending} onClick={retry}>
        {pending ? "Retrying…" : "Try extraction again"}
      </button>
      {retryError ? <p className="form-error">{retryError}</p> : null}
    </div>
  );
}
