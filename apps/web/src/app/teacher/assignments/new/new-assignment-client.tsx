"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { createBrowserSupabaseClient } from "../../../../lib/supabase/browser";
import {
  createAssignment,
  markAssignmentReadyForReview,
  prepareMaterialUpload,
} from "./actions";

export function NewAssignmentClient() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [qpFile, setQpFile] = useState<File | null>(null);
  const [msFile, setMsFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function uploadOne(
    assignmentId: string,
    fileKind: "question_paper" | "mark_scheme",
    file: File,
  ): Promise<boolean> {
    const prep = await prepareMaterialUpload(assignmentId, fileKind);
    if (!prep.ok) {
      setError(prep.message);
      return false;
    }
    const supabase = createBrowserSupabaseClient();
    const upload = await supabase.storage
      .from(prep.bucket)
      .uploadToSignedUrl(prep.path, prep.token, file);
    if (upload.error) {
      setError("A PDF failed to upload. Please retry.");
      return false;
    }
    return true;
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      setProgress("Creating assignment…");
      const created = await createAssignment({ title, subject });
      if (!created.ok) {
        setError(created.message);
        return;
      }
      const assignmentId = created.assignmentId;

      if (qpFile) {
        setProgress("Uploading question paper…");
        if (!(await uploadOne(assignmentId, "question_paper", qpFile))) return;
      }
      if (msFile) {
        setProgress("Uploading mark scheme…");
        if (!(await uploadOne(assignmentId, "mark_scheme", msFile))) return;
      }

      setProgress("Opening the question editor…");
      const ready = await markAssignmentReadyForReview(assignmentId);
      if (!ready.ok) {
        setError(ready.message);
        return;
      }

      router.push(`/teacher/assignments/${assignmentId}/review`);
    } catch {
      setError("Something went wrong. Please retry.");
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  return (
    <form className="new-assignment-form" onSubmit={onSubmit}>
      <label className="field">
        <span className="field-label">Assignment title</span>
        <input
          className="field-input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          maxLength={160}
          placeholder="Mechanics — Forces & Motion"
        />
      </label>

      <label className="field">
        <span className="field-label">Subject</span>
        <input
          className="field-input"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          required
          maxLength={80}
          placeholder="Physics"
        />
      </label>

      <div className="upload-grid">
        <label className="field">
          <span className="field-label">Question paper (PDF, optional)</span>
          <input
            className="field-input file-input"
            type="file"
            accept="application/pdf"
            onChange={(e) => setQpFile(e.target.files?.[0] ?? null)}
          />
        </label>
        <label className="field">
          <span className="field-label">Mark scheme (PDF, optional)</span>
          <input
            className="field-input file-input"
            type="file"
            accept="application/pdf"
            onChange={(e) => setMsFile(e.target.files?.[0] ?? null)}
          />
        </label>
      </div>

      <p className="new-assignment-hint">
        Add your questions and mark schemes on the next screen — type or paste each one, set the
        marks, then confirm. Uploading the PDFs is optional and kept for reference.
      </p>

      <div role="status" aria-live="polite">
        {error ? <p className="form-error">{error}</p> : null}
        {progress ? <p className="form-success">{progress}</p> : null}
      </div>

      <button type="submit" className="btn btn-primary" disabled={busy || !title || !subject}>
        {busy ? "Working…" : "Continue to questions →"}
      </button>
    </form>
  );
}
