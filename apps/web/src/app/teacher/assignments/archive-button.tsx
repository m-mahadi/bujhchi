"use client";

import { useActionState, useEffect, useState } from "react";

import {
  archiveAssignmentAction,
  archiveDeliveryAction,
  cancelDeliveryAction,
  duplicateAssignmentAction,
  restoreDeliveryAction,
  updateDeliveryDeadlineAction,
  type ArchiveAssignmentState,
  type DuplicateAssignmentState,
  type DeliveryLifecycleState,
} from "./actions";

function formatDateTimeLocal(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

/** Per-row delete for assignments. Confirmation via native confirm keeps the
 * server-rendered list simple; the action revalidates the list on success. */
export function ArchiveAssignmentButton({ assignmentId, title }: { assignmentId: string; title: string }) {
  const [state, formAction, pending] = useActionState<ArchiveAssignmentState, FormData>(
    archiveAssignmentAction,
    null,
  );

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (!window.confirm(`Archive "${title}"? Existing deliveries keep working; this removes the assignment from your lists.`)) {
          event.preventDefault();
        }
      }}
    >
      <input type="hidden" name="assignment_id" value={assignmentId} />
      <button
        type="submit"
        className="btn btn-ghost btn-sm asgn-archive-btn"
        disabled={pending}
        title="Archive assignment"
      >
        {pending ? "…" : "Archive"}
      </button>
      {state && !state.ok ? <span className="form-error">{state.message}</span> : null}
    </form>
  );
}

export function DuplicateAssignmentButton({ assignmentId }: { assignmentId: string }) {
  const [state, formAction, pending] = useActionState<DuplicateAssignmentState, FormData>(
    duplicateAssignmentAction,
    null,
  );

  return (
    <form action={formAction} style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      <input type="hidden" name="assignment_id" value={assignmentId} />
      <button
        type="submit"
        className="btn btn-ghost btn-sm asgn-archive-btn"
        disabled={pending}
        title="Duplicate assignment"
      >
        {pending ? "…" : "Duplicate"}
      </button>
      {state?.ok ? (
        <a className="form-success" href={`/teacher/assignments/${state.assignmentId}/review`}>
          Open copy -&gt;
        </a>
      ) : null}
      {state && !state.ok ? <span className="form-error">{state.message}</span> : null}
    </form>
  );
}

/** Per-row delete for a delivered assignment. Soft-archives the delivery so it
 * drops off the teacher's lists; student submissions and grades are preserved. */
export function ArchiveDeliveryButton({ deliveryId, title }: { deliveryId: string; title: string }) {
  const [state, formAction, pending] = useActionState<ArchiveAssignmentState, FormData>(
    archiveDeliveryAction,
    null,
  );

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (
          !window.confirm(
            `Archive "${title}"? Student submissions and grades are kept, but it disappears from your dashboard.`,
          )
        ) {
          event.preventDefault();
        }
      }}
    >
      <input type="hidden" name="delivery_id" value={deliveryId} />
      <button
        type="submit"
        className="btn btn-ghost btn-sm asgn-archive-btn"
        disabled={pending}
        title="Archive delivery"
      >
        {pending ? "…" : "Archive"}
      </button>
      {state && !state.ok ? <span className="form-error">{state.message}</span> : null}
    </form>
  );
}

export function CancelDeliveryButton({
  deliveryId,
  title,
  batchId,
}: {
  deliveryId: string;
  title: string;
  batchId?: string;
}) {
  const [state, formAction, pending] = useActionState<DeliveryLifecycleState, FormData>(
    cancelDeliveryAction,
    null,
  );

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (
          !window.confirm(
            `Cancel "${title}"? Students will no longer see it, but existing submissions and grades stay saved.`,
          )
        ) {
          event.preventDefault();
        }
      }}
    >
      <input type="hidden" name="delivery_id" value={deliveryId} />
      {batchId ? <input type="hidden" name="batch_id" value={batchId} /> : null}
      <button
        type="submit"
        className="btn btn-ghost btn-sm asgn-archive-btn"
        disabled={pending}
        title="Cancel delivery"
      >
        {pending ? "…" : "Cancel delivery"}
      </button>
      {state?.ok ? <span className="form-success">{state.message}</span> : null}
      {state && !state.ok ? <span className="form-error">{state.message}</span> : null}
    </form>
  );
}

export function DeliveryDeadlineForm({
  deliveryId,
  deadline,
  batchId,
}: {
  deliveryId: string;
  deadline: string | null;
  batchId?: string;
}) {
  const [state, formAction, pending] = useActionState<DeliveryLifecycleState, FormData>(
    updateDeliveryDeadlineAction,
    null,
  );
  const [timezoneOffset, setTimezoneOffset] = useState(0);

  useEffect(() => {
    setTimezoneOffset(new Date().getTimezoneOffset());
  }, []);

  return (
    <form
      action={formAction}
      style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}
    >
      <input type="hidden" name="delivery_id" value={deliveryId} />
      {batchId ? <input type="hidden" name="batch_id" value={batchId} /> : null}
      <input type="hidden" name="timezone_offset_minutes" value={timezoneOffset} />
      <input
        type="datetime-local"
        name="deadline"
        defaultValue={formatDateTimeLocal(deadline)}
        aria-label="Delivery deadline"
        required
      />
      <button type="submit" className="btn btn-ghost btn-sm" disabled={pending}>
        {pending ? "…" : "Change deadline"}
      </button>
      {state?.ok ? <span className="form-success">{state.message}</span> : null}
      {state && !state.ok ? <span className="form-error">{state.message}</span> : null}
    </form>
  );
}

export function RestoreDeliveryForm({
  deliveryId,
  deadline,
  batchId,
}: {
  deliveryId: string;
  deadline: string | null;
  batchId?: string;
}) {
  const [state, formAction, pending] = useActionState<DeliveryLifecycleState, FormData>(
    restoreDeliveryAction,
    null,
  );
  const [timezoneOffset, setTimezoneOffset] = useState(0);
  const deadlineMs = deadline ? Date.parse(deadline) : Number.NaN;
  const needsNewDeadline = !Number.isFinite(deadlineMs) || deadlineMs <= Date.now();

  useEffect(() => {
    setTimezoneOffset(new Date().getTimezoneOffset());
  }, []);

  return (
    <form
      action={formAction}
      style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}
    >
      <input type="hidden" name="delivery_id" value={deliveryId} />
      {batchId ? <input type="hidden" name="batch_id" value={batchId} /> : null}
      <input type="hidden" name="timezone_offset_minutes" value={timezoneOffset} />
      {needsNewDeadline ? (
        <input
          type="datetime-local"
          name="deadline"
          aria-label="New delivery deadline"
          required
        />
      ) : null}
      <button type="submit" className="btn btn-ghost btn-sm" disabled={pending}>
        {pending ? "…" : "Restore"}
      </button>
      {state?.ok ? <span className="form-success">{state.message}</span> : null}
      {state && !state.ok ? <span className="form-error">{state.message}</span> : null}
    </form>
  );
}
