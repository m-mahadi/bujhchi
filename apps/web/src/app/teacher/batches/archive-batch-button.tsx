"use client";

import { useActionState } from "react";

import { archiveBatchAction, type ArchiveBatchState } from "./actions";

export function ArchiveBatchButton({ batchId, name }: { batchId: string; name: string }) {
  const [state, formAction, pending] = useActionState<ArchiveBatchState, FormData>(
    archiveBatchAction,
    null,
  );

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (
          !window.confirm(
            `Archive "${name}"? Students can no longer join and it leaves your batch list. Past results stay readable.`,
          )
        ) {
          event.preventDefault();
        }
      }}
      className="archive-batch-form"
    >
      <input type="hidden" name="batch_id" value={batchId} />
      <button type="submit" className="btn btn-ghost btn-sm asgn-archive-btn" disabled={pending}>
        {pending ? "Archiving…" : "Archive batch"}
      </button>
      {state && !state.ok ? <span className="form-error">{state.message}</span> : null}
    </form>
  );
}
