// DEV-ONLY visual preview of Full Results. Safe to delete.
import Link from "next/link";

import { TeacherTopBar } from "../../../components/teacher-top-bar";

const columns = [
  { n: "1", max: 8 },
  { n: "2", max: 8 },
  { n: "3", max: 9 },
  { n: "4", max: 7 },
  { n: "5", max: 8 },
];
const totalMax = columns.reduce((s, c) => s + c.max, 0);

type Cell = { kind: "graded"; awarded: number; max: number } | { kind: "flag"; label: string; cls: string } | { kind: "dash" };

const rows: { name: string; cells: Cell[]; total: number | null; pct: number | null; status: string; missed?: boolean }[] = [
  { name: "Ayesha Rahman", cells: [g(8, 8), g(8, 8), g(8, 9), g(6, 7), g(7, 8)], total: 37, pct: 93, status: "Graded" },
  { name: "Faiza Akter", cells: [g(2, 8), { kind: "flag", label: "BLK", cls: "" }, g(0, 9), g(2, 7), g(1, 8)], total: 5, pct: 13, status: "Graded" },
  { name: "Imran Khan", cells: [dash(), dash(), dash(), dash(), dash()], total: null, pct: null, status: "Did not submit", missed: true },
  { name: "Nadia Hossain", cells: [g(6, 8), g(7, 8), g(5, 9), g(6, 7), g(7, 8)], total: 31, pct: 78, status: "Graded" },
  { name: "Sara Iqbal", cells: [g(4, 8), { kind: "flag", label: "UR", cls: "results-cell-flag-ur" }, g(3, 9), g(4, 7), g(5, 8)], total: null, pct: null, status: "Processing" },
  { name: "Zayd Chowdhury", cells: [g(3, 8), g(2, 8), g(1, 9), g(2, 7), g(3, 8)], total: 11, pct: 28, status: "Graded" },
];

function g(awarded: number, max: number): Cell {
  return { kind: "graded", awarded, max };
}
function dash(): Cell {
  return { kind: "dash" };
}

function CellContent({ cell }: { cell: Cell }) {
  if (cell.kind === "graded") {
    const pct = cell.max > 0 ? cell.awarded / cell.max : 0;
    const tone = pct >= 0.85 ? "results-cell-high" : pct >= 0.4 ? "results-cell-mid" : "results-cell-low";
    return (
      <span className={`results-cell-mark ${tone}`}>
        {cell.awarded}
        <span className="results-cell-max">/{cell.max}</span>
      </span>
    );
  }
  if (cell.kind === "flag") return <span className={`results-cell-flag ${cell.cls}`}>{cell.label}</span>;
  return <span className="results-cell-dash">—</span>;
}

export default function PreviewResultsPage() {
  return (
    <div className="page-shell">
      <TeacherTopBar teacherName="Tahmid Hasan" />
      <main className="app-content">
        <div className="results-header">
          <div className="section-kicker">Full Results</div>
          <h1 className="serif results-title">Mechanics — Forces &amp; Motion</h1>
          <div className="results-meta">
            <span>AS Physics · Sat 4 PM</span>
            <span>31 of 38 submitted</span>
            <span>Average <span className="results-mono">26/{totalMax}</span></span>
          </div>
        </div>

        <nav className="delivery-tabs" aria-label="Delivery views">
          <span className="delivery-tab delivery-tab-active" aria-current="page">Full results</span>
          <Link href="#" className="delivery-tab">Class diagnosis</Link>
          <Link href="#" className="delivery-tab">Per question</Link>
        </nav>

        <div className="results-legend">
          <span><span className="results-swatch results-swatch-high" /> Full / high</span>
          <span><span className="results-swatch results-swatch-mid" /> Partial</span>
          <span><span className="results-swatch results-swatch-low" /> Low</span>
          <span>BLK left blank</span>
          <span>UR unreadable</span>
          <span>— did not submit</span>
        </div>

        <div className="results-table" role="table" aria-label="Full results">
          <div className="results-row results-row-head" role="row">
            <div className="results-student-col" role="columnheader">Student</div>
            {columns.map((c) => (
              <Link key={c.n} href="#" className="results-q-col results-q-col-link" role="columnheader">
                <span className="results-mono results-q-num">Q{c.n}</span>
                <span className="results-q-max">/{c.max}</span>
              </Link>
            ))}
            <div className="results-total-col" role="columnheader">Total</div>
            <div className="results-status-col" role="columnheader">Status</div>
          </div>

          {rows.map((row) => (
            <div key={row.name} className={`results-row ${row.missed ? "results-row-missed" : ""}`} role="row">
              <div className="results-student-col" role="cell">{row.name}</div>
              {row.cells.map((cell, i) => (
                <div key={i} className="results-q-col" role="cell">
                  <CellContent cell={cell} />
                </div>
              ))}
              <div className="results-total-col" role="cell">
                {row.total === null ? (
                  <span className="results-cell-dash">—</span>
                ) : (
                  <span className="results-total-mark">
                    {row.total}
                    <span className="results-cell-max">/{totalMax}</span>
                    {row.pct !== null ? <span className="results-total-pct">{row.pct}%</span> : null}
                  </span>
                )}
              </div>
              <div className="results-status-col" role="cell">
                <span className={`results-status ${row.missed ? "results-status-missed" : ""}`}>{row.status}</span>
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
