"use client";

import { useActionState, useState } from "react";

import {
  regenerateJoinCodeAction,
  respondEnrollmentAction,
  type BatchActionState,
} from "./actions";
import type { BatchPendingEnrollment } from "../../../../lib/teacher/batch-detail";
import { ShareAppButton } from "./share-app-button";
import styles from "./batch-detail.module.css";

export function JoinCodeInline({ batchId, joinCode }: { batchId: string; joinCode: string }) {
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
    <div>
      <div className={styles.joinInline}>
        <span className={styles.joinLabel}>Join code</span>
        <span className={styles.joinCode}>{joinCode}</span>
        <button type="button" className={`btn btn-ghost btn-sm ${styles.joinButton}`} onClick={copy}>
          {copied ? "Copied" : "Copy"}
        </button>
        <form action={formAction}>
          <input type="hidden" name="batch_id" value={batchId} />
          <button type="submit" className={`btn btn-ghost btn-sm ${styles.joinButton}`} disabled={pending}>
            {pending ? "Rotating..." : "Rotate"}
          </button>
        </form>
      </div>
      <ShareAppButton joinCode={joinCode} />
      {state?.ok ? <p className={styles.joinMessage}>{state.message}</p> : null}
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
