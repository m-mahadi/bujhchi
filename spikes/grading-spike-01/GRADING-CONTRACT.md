# Grading Contract — Spike Version

The spike asks Gemini for a structured JSON result with these fields:

```json
{
  "question_reference": "2(a)",
  "question_found": true,
  "mark_scheme_found": true,
  "grading_status": "graded",
  "marking_mode": "point_based",
  "max_marks": 4,
  "marks_awarded": 3,
  "student_answer_transcription": "...",
  "transcription_quality": "clear",
  "confidence_level": "defensible"
}
```

## Field meanings

| Field | Meaning |
|---|---|
| `question_reference` | The requested question reference |
| `question_found` | Whether the requested question was located in the QP |
| `mark_scheme_found` | Whether the corresponding marking guidance was located |
| `grading_status` | `graded`, `needs_human_review`, or `cannot_grade` |
| `marking_mode` | `point_based`, `levels_based`, or `unclear` |
| `max_marks` | Marks available for the question, if found |
| `marks_awarded` | Marks awarded, if the answer could be graded |
| `student_answer_transcription` | Best-effort reading of the handwritten answer |
| `transcription_quality` | `clear`, `uncertain`, or `illegible` |
| `marking_breakdown` | Mark-scheme-point-by-point marks, evidence, and rationale |
| `correct_elements` | What earned credit |
| `missing_or_incorrect_elements` | What cost marks |
| `feedback_for_student` | Short student-facing explanation |
| `problem_areas` | Tentative weak-point tags, only when inferable |
| `confidence_level` | `defensible`, `borderline`, or `guessing` |
| `warnings` | Reasons a human should be cautious |

## Contract philosophy

This is not yet the production schema. It is designed to make the model's reasoning inspectable while we learn:

- what fields Gemini can return reliably
- whether weak-point tags are genuinely useful
- when human review must remain in the loop
