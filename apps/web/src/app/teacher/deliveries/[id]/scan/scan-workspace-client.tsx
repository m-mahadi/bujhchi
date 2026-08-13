"use client";

import { PDFDocument } from "pdf-lib";

import { Button } from "../../../../../components/ui/button";
import { useEffect, useMemo, useRef, useState } from "react";

import { createBrowserSupabaseClient } from "../../../../../lib/supabase/browser";
import { moveNormalizedRect, resizeNormalizedRect } from "../../../../../lib/teacher/scan-region-editor";
import type { ScanWorkspace } from "../../../../../lib/teacher/scan-batches";
import styles from "./scan.module.css";

type RegionDraft = ScanWorkspace["regions"][number];
type Gesture = { index: number; mode: "move" | "resize"; startX: number; startY: number; original: RegionDraft };

const blank = (kind: RegionDraft["kind"], question: string | null, page = 1): RegionDraft => ({
  kind,
  assignment_question_id: question,
  page_number: page,
  x: 0.06,
  y: 0.06,
  width: kind === "question" ? 0.88 : 0.38,
  height: kind === "question" ? 0.22 : 0.08,
});

function regionName(region: RegionDraft, initial: ScanWorkspace) {
  if (region.kind === "name") return "Student name";
  if (region.kind === "student_id") return "Student ID";
  return `Question ${initial.questions.find((question) => question.id === region.assignment_question_id)?.number ?? ""}`;
}

async function token() {
  return (await createBrowserSupabaseClient().auth.getSession()).data.session?.access_token ?? "";
}

export function ScanWorkspaceClient({ initial }: { initial: ScanWorkspace }) {
  const latest = initial.batches[0];
  const [pagesPerStudent, setPagesPerStudent] = useState(latest?.pages_per_student ?? Math.max(1, initial.questions.length));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState(latest?.source_url ?? "");
  const [pdfPages, setPdfPages] = useState(latest?.page_count ?? 0);
  const [page, setPage] = useState(1);
  const [pageRatio, setPageRatio] = useState(1 / 1.414);
  const [advanced, setAdvanced] = useState(false);
  const [regions, setRegions] = useState<RegionDraft[]>(() => initial.regions.length
    ? initial.regions
    : [blank("name", null), blank("student_id", null), ...initial.questions.map((question, index) => blank("question", question.id, index + 1))]);
  const gesture = useRef<Gesture | null>(null);
  const pageBox = useRef<HTMLDivElement>(null);

  const expectedPages = initial.students.length * pagesPerStudent;
  const fileIsValid = file ? pdfPages === expectedPages : true;
  const visibleRegions = useMemo(() => regions.map((region, index) => ({ region, index })).filter(({ region }) => region.page_number === page), [regions, page]);

  useEffect(() => () => { if (file && previewUrl.startsWith("blob:")) URL.revokeObjectURL(previewUrl); }, [file, previewUrl]);

  async function inspectFile(next: File | null) {
    if (previewUrl.startsWith("blob:")) URL.revokeObjectURL(previewUrl);
    setFile(next);
    setMessage("");
    if (!next) { setPreviewUrl(latest?.source_url ?? ""); setPdfPages(latest?.page_count ?? 0); return; }
    try {
      const bytes = await next.arrayBuffer();
      const document = await PDFDocument.load(bytes);
      const size = document.getPage(0).getSize();
      setPageRatio(size.width / size.height);
      setPdfPages(document.getPageCount());
      setPage(1);
      setPreviewUrl(URL.createObjectURL(next));
    } catch {
      setFile(null);
      setPreviewUrl("");
      setPdfPages(0);
      setMessage("That PDF could not be opened. Choose a different file.");
    }
  }

  async function upload() {
    if (!file || !fileIsValid) return;
    setBusy(true); setMessage("");
    const form = new FormData();
    form.set("file", file); form.set("pages_per_student", String(pagesPerStudent));
    const response = await fetch(`/api/v1/teacher/deliveries/${initial.delivery_id}/scan-batches`, {
      method: "POST", headers: { Authorization: `Bearer ${await token()}` }, body: form,
    });
    setBusy(false);
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { error?: { message?: string } } | null;
      setMessage(body?.error?.message ?? "The class scan could not be uploaded.");
      return;
    }
    setMessage("Class scan split and matched. Opening the review…");
    window.location.reload();
  }

  async function saveRegions() {
    setBusy(true); setMessage("");
    const response = await fetch(`/api/v1/teacher/deliveries/${initial.delivery_id}/scan-regions`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" },
      body: JSON.stringify({ regions }),
    });
    setBusy(false);
    setMessage(response.ok ? "Outline saved. The grader will crop each question from these regions." : "The outline could not be saved.");
  }

  function edit(index: number, next: Partial<RegionDraft>) {
    setRegions((current) => current.map((region, itemIndex) => itemIndex === index ? { ...region, ...next } : region));
  }

  function startGesture(event: React.PointerEvent, index: number, mode: Gesture["mode"]) {
    const original = regions[index];
    if (!original) return;
    event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = { index, mode, startX: event.clientX, startY: event.clientY, original };
  }

  function drag(event: React.PointerEvent) {
    const active = gesture.current; const box = pageBox.current;
    if (!active || !box) return;
    const dx = (event.clientX - active.startX) / box.clientWidth;
    const dy = (event.clientY - active.startY) / box.clientHeight;
    const rect = active.mode === "move" ? moveNormalizedRect(active.original, dx, dy) : resizeNormalizedRect(active.original, dx, dy);
    edit(active.index, rect);
  }

  return (
    <div className={styles.workspace}>
      <section className={styles.setupCard}>
        <div className={styles.stepHeading}><span>1</span><div><h2>Upload the class scan</h2><p>One PDF, ordered by the roster below. Bujhchi splits it into student papers.</p></div></div>
        <div className={styles.uploadGrid}>
          <label className={styles.dropzone}>
            <input type="file" accept="application/pdf" onChange={(event) => void inspectFile(event.target.files?.[0] ?? null)} />
            <span className={styles.uploadIcon}>↑</span>
            <strong>{file?.name ?? (latest ? "Replace the current class PDF" : "Choose a class PDF")}</strong>
            <small>PDF up to 100 MB</small>
          </label>
          <div className={styles.uploadSummary}>
            <label>Pages per student<input type="number" min="1" value={pagesPerStudent} onChange={(event) => setPagesPerStudent(Math.max(1, Number(event.target.value)))} /></label>
            <div className={styles.pageCheck} data-valid={fileIsValid}><span>{pdfPages || "—"}</span><small>pages in PDF</small><b>{file ? (fileIsValid ? "Ready to split" : `Expected ${expectedPages} pages`) : `${initial.students.length} students × ${pagesPerStudent}`}</b></div>
            <Button disabled={busy || !file || !fileIsValid} onClick={() => void upload()}>{busy ? "Processing…" : "Split and match students"}</Button>
          </div>
        </div>
        <details className={styles.roster}><summary>Roster order · {initial.students.length} students</summary><ol>{initial.students.map((student, index) => <li key={student.id}><span>{student.name}</span><small>pages {index * pagesPerStudent + 1}–{(index + 1) * pagesPerStudent}</small></li>)}</ol></details>
      </section>

      <section className={styles.outlineCard}>
        <div className={styles.stepHeading}><span>2</span><div><h2>Draw the question outline</h2><p>Drag each box over the matching area. Resize from its lower-right corner.</p></div></div>
        <div className={styles.editor}>
          <div className={styles.previewColumn}>
            <div className={styles.pageToolbar}><button disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>←</button><strong>Page {page}</strong><button disabled={page >= pagesPerStudent} onClick={() => setPage((value) => value + 1)}>→</button><span>{visibleRegions.length} regions</span></div>
            <div ref={pageBox} className={styles.pageCanvas} style={{ aspectRatio: pageRatio }} onPointerMove={drag} onPointerUp={() => { gesture.current = null; }} onPointerCancel={() => { gesture.current = null; }}>
              {previewUrl ? <iframe title={`PDF page ${page}`} src={`${previewUrl}#page=${page}&toolbar=0&navpanes=0&scrollbar=0&view=FitH`} /> : <div className={styles.blankPage}><span>Upload a PDF to preview the paper</span></div>}
              {visibleRegions.map(({ region, index }) => <div key={`${region.kind}-${region.assignment_question_id ?? "meta"}`} className={`${styles.regionBox} ${styles[`region_${region.kind}`]}`} style={{ left: `${region.x * 100}%`, top: `${region.y * 100}%`, width: `${region.width * 100}%`, height: `${region.height * 100}%` }} onPointerDown={(event) => startGesture(event, index, "move")}><b>{regionName(region, initial)}</b><button aria-label={`Resize ${regionName(region, initial)}`} onPointerDown={(event) => { event.stopPropagation(); startGesture(event, index, "resize"); }} /></div>)}
            </div>
          </div>
          <aside className={styles.regionList}>
            <div className={styles.legend}><span><i className={styles.metaDot} />Identity</span><span><i className={styles.questionDot} />Questions</span></div>
            {regions.map((region, index) => <button key={`${region.kind}-${region.assignment_question_id ?? "meta"}`} className={region.page_number === page ? styles.activeRegion : ""} onClick={() => setPage(region.page_number)}><span><b>{regionName(region, initial)}</b><small>Page {region.page_number}</small></span><select aria-label={`${regionName(region, initial)} page`} value={region.page_number} onClick={(event) => event.stopPropagation()} onChange={(event) => { event.stopPropagation(); edit(index, { page_number: Number(event.target.value) }); setPage(Number(event.target.value)); }}>{Array.from({ length: pagesPerStudent }, (_, item) => <option key={item + 1} value={item + 1}>p. {item + 1}</option>)}</select></button>)}
            <button className={styles.advancedToggle} onClick={() => setAdvanced((value) => !value)}>{advanced ? "Hide exact coordinates" : "Exact coordinates"}</button>
            {advanced ? <div className={styles.advanced}>{regions.filter((region) => region.page_number === page).map((region) => { const index = regions.indexOf(region); return <fieldset key={`${region.kind}-${region.assignment_question_id ?? "meta"}`}><legend>{regionName(region, initial)}</legend>{(["x", "y", "width", "height"] as const).map((field) => <label key={field}>{field}<input type="number" min="0" max="1" step="0.01" value={region[field]} onChange={(event) => edit(index, { [field]: Number(event.target.value) })} /></label>)}</fieldset>; })}</div> : null}
            <Button disabled={busy} onClick={() => void saveRegions()}>{busy ? "Saving…" : "Save question outline"}</Button>
          </aside>
        </div>
      </section>

      {initial.matches.length ? <section className={styles.reviewCard}><div className={styles.stepHeading}><span>3</span><div><h2>Review matched papers</h2><p>These student papers are ready in the manual grader.</p></div></div><div className={styles.matches}>{initial.matches.map((match) => <div key={match.student_id}><span className={styles.matchCheck}>✓</span><strong>{match.student_name}</strong><small>Pages {match.page_start}–{match.page_end}</small></div>)}</div></section> : null}
      {message ? <div className={styles.message} role="status">{message}</div> : null}
    </div>
  );
}
