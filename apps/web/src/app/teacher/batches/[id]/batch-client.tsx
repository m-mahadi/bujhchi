"use client";

import { useActionState, useState } from "react";

import {
  regenerateJoinCodeAction,
  respondEnrollmentAction,
  type BatchActionState,
} from "./actions";
import type { BatchPendingEnrollment } from "../../../../lib/teacher/batch-detail";

export function JoinCodePanel({ batchId, joinCode }: { batchId: string; joinCode: string }) {
  const [state, formAction, pending] = useActionState<BatchActionState, FormData>(
    regenerateJoinCodeAction,
    null,
  );
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(joinCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="join-panel">
      <div className="section-kicker">Join code</div>
      <div className="join-code-row">
        <span className="join-code">{joinCode}</span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={copy}>
          {copied ? "Copied" : "Copy"}
        </button>
        <form action={formAction}>
          <input type="hidden" name="batch_id" value={batchId} />
          <button type="submit" className="link-button join-rotate" disabled={pending}>
            {pending ? "Rotating…" : "Rotate code"}
          </button>
        </form>
      </div>
      <p className="join-hint">
        Students enter this code in the Bujhchi app to request to join. Rotating it invalidates the
        old code and declines any outstanding requests.
      </p>
      {state?.ok ? <p className="form-success">{state.message}</p> : null}
      {state && !state.ok ? <p className="form-error">{state.message}</p> : null}
    </div>
  );
}

export function PendingRequests({
  batchId,
  pending,
}: {
  batchId: string;
  pending: BatchPendingEnrollment[];
}) {
  const [state, formAction, isPending] = useActionState<BatchActionState, FormData>(
    respondEnrollmentAction,
    null,
  );

  if (pending.length === 0) {
    return <div className="empty-state">No pending join requests.</div>;
  }

  return (
    <div className="pending-list">
      {pending.map((p) => (
        <form key={p.enrollment_id} action={formAction} className="pending-row">
          <input type="hidden" name="enrollment_id" value={p.enrollment_id} />
          <input type="hidden" name="batch_id" value={batchId} />
          <span className="pending-name">{p.student_name}</span>
          <div className="pending-actions">
            <button type="submit" name="action" value="accept" className="btn btn-primary btn-sm" disabled={isPending}>
              Accept
            </button>
            <button type="submit" name="action" value="reject" className="btn btn-ghost btn-sm" disabled={isPending}>
              Decline
            </button>
          </div>
        </form>
      ))}
      {state?.ok ? <p className="form-success">{state.message}</p> : null}
      {state && !state.ok ? <p className="form-error">{state.message}</p> : null}
    </div>
  );
}
