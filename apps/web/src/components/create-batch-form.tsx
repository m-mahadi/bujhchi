"use client";

import { useActionState } from "react";

import { createBatchAction, type CreateBatchActionState } from "../app/teacher/home/actions";

const initialState: CreateBatchActionState | null = null;

export function CreateBatchForm() {
  const [state, formAction, pending] = useActionState(createBatchAction, initialState);

  return (
    <div className="create-batch-panel">
      <form action={formAction} className="create-batch-form">
        <label className="field">
          <span className="field-label">Batch name</span>
          <input className="field-input" name="name" required maxLength={120} />
        </label>
        <label className="field">
          <span className="field-label">Subject</span>
          <input className="field-input" name="subject" required maxLength={80} />
        </label>
        <label className="field">
          <span className="field-label">Description (optional)</span>
          <textarea className="field-input" name="description" rows={2} maxLength={2000} />
        </label>
        <button type="submit" className="btn btn-ghost btn-block" disabled={pending}>
          {pending ? "Creating…" : "+ New batch"}
        </button>
      </form>
      {state?.ok === false ? <p className="form-error">{state.message}</p> : null}
      {state?.ok ? (
        <p className="form-success">
          Created {state.batchName}. Join code: <strong>{state.joinCode}</strong>
        </p>
      ) : null}
    </div>
  );
}
