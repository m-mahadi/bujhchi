import type {
  ClassDiagnosis,
  ClassDiagnosisNotable,
  ClassDiagnosisStudentNote,
  ClassDiagnosisWeakPoint,
} from "@bujhchi/types";

// Pure, deterministic generation of a delivery's Class Diagnosis (Block 30).
// No IO: the caller assembles the inputs from the database and persists the
// result. Rule-based (no AI in Block 30 — real grading AI is Block 36).

/** One graded/blank/unreadable answer slot for a student. */
export interface DiagnosisAnswerInput {
  student_id: string;
  /** submission_answers.status: graded | blank | input_unreadable | system_failure | … */
  status: string;
  awarded_marks: number;
  max_marks: number;
  /** Weak-point tags from the answer's grade_results row ([] when not graded). */
  tags: string[];
}

export interface DiagnosisStudentInput {
  student_id: string;
  student_name: string;
  /** submissions.status: results_ready | missed_not_submitted | … */
  submission_status: string;
}

export interface ClassDiagnosisInput {
  delivery_id: string;
  generated_at: string;
  students: DiagnosisStudentInput[];
  answers: DiagnosisAnswerInput[];
}

const MAX_WEAK_POINTS = 5;
const MAX_CHECK_INS = 5;
const MAX_NOTABLE = 3;
const LOW_SCORE_PCT = 40;
const NOTABLE_SCORE_PCT = 85;

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

type StudentRollup = {
  student_id: string;
  student_name: string;
  submission_status: string;
  graded_count: number;
  answer_count: number;
  awarded_total: number;
  max_total: number;
};

export function generateClassDiagnosis(input: ClassDiagnosisInput): ClassDiagnosis {
  const nameById = new Map<string, string>();
  for (const student of input.students) {
    nameById.set(student.student_id, student.student_name);
  }

  const answersByStudent = new Map<string, DiagnosisAnswerInput[]>();
  for (const answer of input.answers) {
    const list = answersByStudent.get(answer.student_id) ?? [];
    list.push(answer);
    answersByStudent.set(answer.student_id, list);
  }

  // --- Per-student rollups -------------------------------------------------
  const rollups: StudentRollup[] = input.students.map((student) => {
    const answers = answersByStudent.get(student.student_id) ?? [];
    let gradedCount = 0;
    let awardedTotal = 0;
    let maxTotal = 0;
    for (const answer of answers) {
      // Only graded/blank/unreadable answers carry a meaningful mark; a
      // system_failure has no score and is excluded from totals.
      if (
        answer.status === "graded" ||
        answer.status === "blank" ||
        answer.status === "input_unreadable"
      ) {
        awardedTotal += answer.awarded_marks;
        maxTotal += answer.max_marks;
      }
      if (answer.status === "graded") {
        gradedCount += 1;
      }
    }
    return {
      student_id: student.student_id,
      student_name: student.student_name,
      submission_status: student.submission_status,
      graded_count: gradedCount,
      answer_count: answers.length,
      awarded_total: awardedTotal,
      max_total: maxTotal,
    };
  });

  function percentOf(rollup: StudentRollup): number {
    return rollup.max_total > 0 ? Math.round((rollup.awarded_total / rollup.max_total) * 100) : 0;
  }

  const eligible = rollups.filter((r) => r.submission_status === "results_ready" && r.graded_count > 0);
  const excluded = rollups.filter(
    (r) =>
      r.submission_status === "results_ready" && r.graded_count === 0 && r.answer_count > 0,
  );
  const missed = rollups.filter((r) => r.submission_status === "missed_not_submitted");

  // --- Top weak points -----------------------------------------------------
  type TagAgg = { students: Set<string>; lost: number[] };
  const byTag = new Map<string, TagAgg>();
  for (const answer of input.answers) {
    if (answer.status !== "graded") {
      continue;
    }
    const lost = Math.max(0, answer.max_marks - answer.awarded_marks);
    for (const rawTag of answer.tags) {
      const tag = rawTag.trim();
      if (!tag) {
        continue;
      }
      const agg = byTag.get(tag) ?? { students: new Set<string>(), lost: [] };
      agg.students.add(answer.student_id);
      agg.lost.push(lost);
      byTag.set(tag, agg);
    }
  }

  const top_weak_points: ClassDiagnosisWeakPoint[] = [...byTag.entries()]
    .map(([tag, agg]) => ({
      tag,
      affected_students: agg.students.size,
      average_marks_lost: round1(
        agg.lost.reduce((sum, value) => sum + value, 0) / agg.lost.length,
      ),
    }))
    .sort(
      (a, b) =>
        b.affected_students - a.affected_students ||
        b.average_marks_lost - a.average_marks_lost ||
        a.tag.localeCompare(b.tag),
    )
    .slice(0, MAX_WEAK_POINTS);

  // --- Students to check in ------------------------------------------------
  type CheckIn = ClassDiagnosisStudentNote & { sort_key: number };
  const checkIns: CheckIn[] = [];
  for (const rollup of missed) {
    checkIns.push({
      student_id: rollup.student_id,
      student_name: rollup.student_name,
      reason: "Did not submit",
      sort_key: -2,
    });
  }
  for (const rollup of excluded) {
    checkIns.push({
      student_id: rollup.student_id,
      student_name: rollup.student_name,
      reason: "Answers were blank or unreadable",
      sort_key: -1,
    });
  }
  for (const rollup of eligible) {
    const pct = percentOf(rollup);
    if (pct < LOW_SCORE_PCT) {
      checkIns.push({
        student_id: rollup.student_id,
        student_name: rollup.student_name,
        reason: `Scored ${pct}%`,
        sort_key: pct,
      });
    }
  }
  const students_to_check_in: ClassDiagnosisStudentNote[] = checkIns
    .sort((a, b) => a.sort_key - b.sort_key || a.student_name.localeCompare(b.student_name))
    .slice(0, MAX_CHECK_INS)
    .map(({ student_id, student_name, reason }) => ({ student_id, student_name, reason }));

  // --- Notable performance -------------------------------------------------
  const notable_performance: ClassDiagnosisNotable[] = eligible
    .map((rollup) => ({ rollup, pct: percentOf(rollup) }))
    .filter(({ pct }) => pct >= NOTABLE_SCORE_PCT)
    .sort((a, b) => b.pct - a.pct || a.rollup.student_name.localeCompare(b.rollup.student_name))
    .slice(0, MAX_NOTABLE)
    .map(({ rollup, pct }) => ({
      student_id: rollup.student_id,
      student_name: rollup.student_name,
      note: `Scored ${pct}%`,
    }));

  // --- Summary sentence ----------------------------------------------------
  const total = input.students.length;
  const eligibleCount = eligible.length;
  let summary_sentence: string;
  if (eligibleCount === 0) {
    summary_sentence = `No gradeable submissions yet for this delivery (${total} student${
      total === 1 ? "" : "s"
    } expected).`;
  } else {
    const base = `${eligibleCount} of ${total} students were graded.`;
    const top = top_weak_points[0];
    const weak = top
      ? ` The most common weak point was "${top.tag}" (${top.affected_students} student${
          top.affected_students === 1 ? "" : "s"
        } affected).`
      : " No recurring weak points stood out.";
    const checkIn =
      students_to_check_in.length > 0
        ? ` ${students_to_check_in.length} student${
            students_to_check_in.length === 1 ? "" : "s"
          } may need a check-in.`
        : "";
    summary_sentence = `${base}${weak}${checkIn}`;
  }

  return {
    delivery_id: input.delivery_id,
    generated_at: input.generated_at,
    eligible_student_count: eligibleCount,
    excluded_student_count: excluded.length,
    top_weak_points,
    students_to_check_in,
    notable_performance,
    summary_sentence,
  };
}
