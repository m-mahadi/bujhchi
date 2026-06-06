// DEV-ONLY visual preview of the Student dashboard (dark). Safe to delete.
import Link from "next/link";

import { Logo } from "../../../components/logo";

const active = [
  { id: "1", batch: "AS Physics · Sat 4 PM", title: "Electric circuits — KVL practice", qs: 5, marks: 40, due: "2 days left" },
];
const graded = [
  { id: "2", batch: "AS Physics", title: "Mechanics — Forces & Motion", marks: 40 },
  { id: "3", batch: "AS Physics", title: "Newton's laws", marks: 40 },
];
const submitted = [
  { id: "4", batch: "O-Level Physics", title: "Thermal Physics — Heat Transfer", qs: 4, status: "submitted", label: "Submitted · grading" },
];

export default function PreviewStudentHomePage() {
  return (
    <div className="page-shell bj-dark">
      <header className="app-topbar student-topbar">
        <Logo size={17} />
        <div className="app-topbar-end">
          <span className="app-topbar-name">Nadia Hossain</span>
          <span className="link-button">Sign out</span>
        </div>
      </header>

      <main className="app-content stu-main">
        <header className="stu-hero">
          <h1 className="serif stu-hero-title">Hi Nadia — You have 1 assignment to do.</h1>
          <p className="stu-hero-lede">See what you got and where you can improve below.</p>
        </header>

        <section className="section-card stu-card">
          <div className="section-kicker">To do</div>
          <h2 className="serif section-title">Active assignments</h2>
          <div className="stu-list">
            {active.map((d) => (
              <Link key={d.id} href="#" className="stu-row">
                <div className="stu-cover" aria-hidden="true">{d.qs}Q</div>
                <div className="stu-row-copy">
                  <span className="stu-row-batch">{d.batch}</span>
                  <span className="serif stu-row-title">{d.title}</span>
                  <span className="stu-row-meta">{d.qs} questions · {d.marks} marks</span>
                </div>
                <div className="stu-row-end">
                  <span className="stu-due">{d.due}</span>
                  <span className="btn btn-ghost btn-sm stu-open">Open →</span>
                </div>
              </Link>
            ))}
          </div>
        </section>

        <section className="section-card stu-card">
          <div className="section-kicker">Feedback ready</div>
          <h2 className="serif section-title">Your marked work</h2>
          <div className="stu-list">
            {graded.map((d) => (
              <Link key={d.id} href="#" className="stu-row">
                <div className="stu-cover stu-cover-sage" aria-hidden="true">✓</div>
                <div className="stu-row-copy">
                  <span className="stu-row-batch">{d.batch}</span>
                  <span className="serif stu-row-title">{d.title}</span>
                  <span className="stu-row-meta">{d.marks} marks · marked</span>
                </div>
                <span className="btn btn-ghost btn-sm stu-open">Read feedback →</span>
              </Link>
            ))}
          </div>
        </section>

        <section className="section-card stu-card">
          <div className="section-kicker">Submitted</div>
          <h2 className="serif section-title">Waiting on results</h2>
          <div className="stu-list">
            {submitted.map((d) => (
              <div key={d.id} className="stu-row stu-row-static">
                <div className="stu-cover" aria-hidden="true">{d.qs}Q</div>
                <div className="stu-row-copy">
                  <span className="stu-row-batch">{d.batch}</span>
                  <span className="serif stu-row-title">{d.title}</span>
                </div>
                <span className={`status-pill status-${d.status}`}>{d.label}</span>
              </div>
            ))}
          </div>
        </section>

        <p className="student-home-footnote">
          Submitting answers? Photograph and upload them in the <strong>Bujhchi mobile app</strong>{" "}
          after you open an assignment.
        </p>
      </main>
    </div>
  );
}
