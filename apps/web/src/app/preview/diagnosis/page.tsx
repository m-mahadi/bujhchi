// DEV-ONLY visual preview. Renders the real Class Diagnosis markup with
// fabricated data and no auth/DB, so the layout can be eyeballed. Not linked
// from the app; safe to delete.
import Link from "next/link";

import { TeacherTopBar } from "../../../components/teacher-top-bar";

const data = {
  assignment_title: "Mechanics — Forces & Motion",
  batch_name: "AS Physics · Sat 4 PM",
  generated_at: "2026-06-06T09:12:00Z",
  batch_id: "preview-batch",
  diagnosis: {
    summary_sentence:
      "The batch handled the calculations well but kept losing marks on final-answer details — most often dropping the unit on torque values and omitting reaction pairs in free-body diagrams.",
    eligible_student_count: 31,
    excluded_student_count: 2,
    top_weak_points: [
      { tag: "Moments & equilibrium — missing units", affected_students: 14, average_marks_lost: 2.1 },
      { tag: "Newton's laws — reaction pairs omitted", affected_students: 9, average_marks_lost: 1.6 },
      { tag: "Momentum — vector direction not preserved", affected_students: 7, average_marks_lost: 1.3 },
      { tag: "Kinematics — significant figures inconsistent", affected_students: 5, average_marks_lost: 0.8 },
    ],
    students_to_check_in: [
      { student_id: "s1", student_name: "Zayd Chowdhury", reason: "Scored 11/40 · weakest on Newton's laws this batch." },
      { student_id: "s2", student_name: "Imran Khan", reason: "Did not submit. Missed the previous assignment too." },
      { student_id: "s3", student_name: "Faiza Akter", reason: "5/40 — three questions left blank after Q2." },
      { student_id: "s4", student_name: "Sara Iqbal", reason: "Two answer photos unreadable. Needs a clearer scan." },
    ],
    notable_performance: [
      { student_id: "s5", student_name: "Ayesha Rahman", note: "37/40. Only student to fully resolve the 2-D momentum question." },
      { student_id: "s6", student_name: "Nadia Hossain", note: "Up from 18/40 → 31/40 across the last two assignments." },
      { student_id: "s7", student_name: "Tahsin Karim", note: "Strong on Q2 reaction pairs where most of the batch slipped." },
    ],
  },
};

export default function PreviewDiagnosisPage() {
  const diagnosis = data.diagnosis;
  return (
    <div className="page-shell">
      <TeacherTopBar teacherName="Tahmid Hasan" />
      <main className="app-content">
        <div className="results-header">
          <div className="section-kicker">Class Diagnosis</div>
          <h1 className="serif results-title">{data.assignment_title}</h1>
          <div className="results-meta">
            <span>{data.batch_name}</span>
            <span>Generated {new Date(data.generated_at).toLocaleString()}</span>
          </div>
        </div>

        <nav className="delivery-tabs" aria-label="Delivery views">
          <Link href="#" className="delivery-tab">
            Full results
          </Link>
          <span className="delivery-tab delivery-tab-active" aria-current="page">
            Class diagnosis
          </span>
        </nav>

        <div className="diagnosis-layout">
          <p className="serif diagnosis-summary">{diagnosis.summary_sentence}</p>

          <div className="diagnosis-stat-row">
            <div className="diagnosis-stat">
              <span className="diagnosis-stat-num serif">{diagnosis.eligible_student_count}</span>
              <span className="diagnosis-stat-label">Graded</span>
            </div>
            <div className="diagnosis-stat">
              <span className="diagnosis-stat-num serif">{diagnosis.excluded_student_count}</span>
              <span className="diagnosis-stat-label">Blank / unreadable</span>
            </div>
          </div>

          <section className="section-card">
            <div className="section-kicker">Top weak points</div>
            <ul className="diagnosis-list">
              {diagnosis.top_weak_points.map((weak) => (
                <li key={weak.tag} className="diagnosis-weak-row">
                  <span className="diagnosis-weak-tag">{weak.tag}</span>
                  <span className="diagnosis-weak-meta">
                    {weak.affected_students} student{weak.affected_students === 1 ? "" : "s"} ·{" "}
                    {weak.average_marks_lost} avg marks lost
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <div className="home-grid">
            <section className="section-card">
              <div className="section-kicker">Students to check in</div>
              <ul className="diagnosis-list">
                {diagnosis.students_to_check_in.map((student) => (
                  <li key={student.student_id} className="diagnosis-student-row">
                    <Link className="diagnosis-student-name" href="#">
                      {student.student_name}
                    </Link>
                    <span className="diagnosis-student-reason">{student.reason}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="section-card">
              <div className="section-kicker">Notable performance</div>
              <ul className="diagnosis-list">
                {diagnosis.notable_performance.map((student) => (
                  <li key={student.student_id} className="diagnosis-student-row">
                    <Link className="diagnosis-student-name" href="#">
                      {student.student_name}
                    </Link>
                    <span className="diagnosis-student-reason">{student.note}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
