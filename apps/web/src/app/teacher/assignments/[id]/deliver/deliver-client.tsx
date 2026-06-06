"use client";

import Link from "next/link";
import { useActionState } from "react";

import { deliverAssignmentAction, type DeliverActionState } from "./actions";

type BatchOption = { id: string; name: string; subject: string };

export function DeliverClient({
  assignmentId,
  batches,
}: {
  assignmentId: string;
  batches: BatchOption[];
}) {
  const [state, formAction, pending] = useActionState<DeliverActionState, FormData>(
    deliverAssignmentAction,
    null,
  );

  if (state?.ok) {
    return (
      <div className="deliver-success">
        <p className="form-success">
          Delivered to your batch — {state.submissionsCreated} student
          {state.submissionsCreated === 1 ? "" : "s"} can now submit.
        </p>
        <div className="deliver-success-actions">
          <Link href={`/teacher/deliveries/${state.deliveryId}/results`} className="btn btn-primary">
            View results
          </Link>
          <Link href="/teacher/home" className="btn btn-ghost">
            Back to home
          </Link>
        </div>
      </div>
    );
  }

  if (batches.length === 0) {
    return (
      <div className="empty-state">
        You have no active batches yet. Create a batch first, then deliver this assignment to it.
      </div>
    );
  }

  return (
    <form action={formAction} className="deliver-form">
      <input type="hidden" name="assignment_id" value={assignmentId} />
      <label className="field">
        <span className="field-label">Deliver to batch</span>
        <select className="field-input" name="batch_id" required defaultValue="">
          <option value="" disabled>
            Choose a batch…
          </option>
          {batches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} · {b.subject}
            </option>
          ))}
        </select>
      </label>

      <label className="field">
        <span className="field-label">Deadline</span>
        <input className="field-input" type="datetime-local" name="deadline" required />
      </label>

      <p className="new-assignment-hint">
        Every active student in the batch gets a submission slot immediately. They upload answers
        from the Bujhchi app before the deadline.
      </p>

      {state && !state.ok ? <p className="form-error">{state.message}</p> : null}

      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? "Delivering…" : "Deliver to batch"}
      </button>
    </form>
  );
}
