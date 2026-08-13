// Class Diagnosis snapshot (Block 30).
//
// Generated once after a delivery's grading run completes and stored verbatim on
// `assignment_deliveries.class_diagnosis_snapshot`. The teacher screen renders
// this stored shape and never recomputes it on view.

export interface ClassDiagnosisWeakPoint {
  /** Normalized weak-point tag carried on graded answers. */
  tag: string;
  /** Distinct students whose graded answers carry this tag. */
  affected_students: number;
  /** Mean marks lost (max − awarded) across answers carrying this tag, 1 dp. */
  average_marks_lost: number;
}

export interface ClassDiagnosisStudentNote {
  student_id: string;
  student_name: string;
  /** Why this student surfaced (e.g. "Did not submit", "Scored 28%"). */
  reason: string;
}

export interface ClassDiagnosisNotable {
  student_id: string;
  student_name: string;
  /** Why this student stood out positively (e.g. "Scored 93%"). */
  note: string;
}

export interface ClassDiagnosis {
  delivery_id: string;
  generated_at: string;
  /** Students with at least one graded answer. */
  eligible_student_count: number;
  /** Submitted students whose answers were all blank/unreadable. */
  excluded_student_count: number;
  top_weak_points: ClassDiagnosisWeakPoint[];
  students_to_check_in: ClassDiagnosisStudentNote[];
  notable_performance: ClassDiagnosisNotable[];
  summary_sentence: string;
}
