// Clearly-marked preview data for screens whose student-facing API does not exist
// yet (mirrors the web `web(preview)` commit that shipped fake-data previews).
//
// What is NOT backed by a student endpoint today and therefore reads from here:
//  - batch delivery per-question feedback (students have no grade_results RLS read)
//  - the revision Library list (no GET /self-practice/sessions)
//  - paper packs / paywall pricing, batches roster, notifications
//
// Every screen that renders this data shows a "Sample" badge so it is never
// mistaken for the student's real marks. Real APIs (deliveries list/detail,
// self-practice create/upload/results/share) do NOT use this module.

import type { Tone } from "../../theme/tokens";

export const IS_PREVIEW = true;

export interface PreviewFeedbackQuestion {
  question_number: string;
  topic: string;
  awarded: number;
  max: number;
  tone: Tone;
  summary: string;
  subparts: { label: string; mark: string; tone: Tone; note?: string }[];
  improvement: string;
}

export interface PreviewFeedback {
  title: string;
  batch_name: string;
  awarded: number;
  max: number;
  tone: Tone;
  headline: string;
  questions: PreviewFeedbackQuestion[];
  whatToFix: string;
}

export const PREVIEW_FEEDBACK: PreviewFeedback = {
  title: "Mechanics — Forces & Motion",
  batch_name: "AS Physics · Mr. Tahmid",
  awarded: 31,
  max: 40,
  tone: "sage",
  headline:
    "Strong work overall. You got the methods right on every question. The marks you lost were on final-answer details — units, mostly.",
  whatToFix:
    "Always include the unit on final answers. This came up twice — fix it for free marks next time.",
  questions: [
    {
      question_number: "Q1",
      topic: "Kinematics",
      awarded: 6,
      max: 6,
      tone: "sage",
      summary: "Clean, complete working.",
      subparts: [
        { label: "Correct suvat selection", mark: "2/2", tone: "sage" },
        { label: "Substitution and arithmetic", mark: "2/2", tone: "sage" },
        { label: "Final answer with unit", mark: "2/2", tone: "sage" },
      ],
      improvement: "Nothing to fix here — keep showing each step.",
    },
    {
      question_number: "Q3",
      topic: "Moments",
      awarded: 5,
      max: 9,
      tone: "clay",
      summary: "Method right · final unit missing",
      subparts: [
        { label: "Identifies pivot and distance", mark: "1/1", tone: "sage" },
        { label: "Calculates F × d correctly", mark: "1/1", tone: "sage" },
        { label: "Final answer with unit (N m)", mark: "0/1", tone: "clay", note: "You wrote 24, missing the unit." },
      ],
      improvement:
        "Your method and calculation are correct — moment about A is 24. The mark scheme requires the unit (N m).",
    },
    {
      question_number: "Q5",
      topic: "Momentum",
      awarded: 5,
      max: 8,
      tone: "straw",
      summary: "Conservation set up well; sign slip on the recoil term.",
      subparts: [
        { label: "States conservation of momentum", mark: "2/2", tone: "sage" },
        { label: "Correct signs for directions", mark: "1/3", tone: "straw", note: "Recoil taken as positive." },
        { label: "Final velocity with unit", mark: "2/3", tone: "straw" },
      ],
      improvement: "Define a positive direction first, then keep every term consistent with it.",
    },
  ],
};

export interface PreviewLibraryPaper {
  ref: string;
  subject: string;
  state: string;
  marks: string | null;
  tone: Tone;
  when: string;
  trial?: boolean;
}

export const PREVIEW_LIBRARY: PreviewLibraryPaper[] = [
  { ref: "9702/22 · ON 2023", subject: "Physics", state: "Completed", marks: "42/60", tone: "sage", when: "Yesterday" },
  { ref: "9702/21 · MJ 2023", subject: "Physics", state: "3 of 5 · in progress", marks: "18/40", tone: "straw", when: "3d ago" },
  { ref: "9702/22 · MJ 2022", subject: "Physics", state: "Completed", marks: "48/60", tone: "sage", when: "Last week" },
  { ref: "9709/12 · ON 2023", subject: "Maths", state: "Completed", marks: "63/75", tone: "sage", when: "Last week" },
  { ref: "9709/11 · ON 2023", subject: "Maths", state: "5 of 10 · in progress", marks: "22/50", tone: "straw", when: "Apr 28" },
];

export interface PreviewBatch {
  teacher: string;
  name: string;
  schedule?: string;
}

export const PREVIEW_BATCHES: PreviewBatch[] = [
  { teacher: "Mr. Tahmid Hasan", name: "AS Physics", schedule: "Saturday 4 PM" },
  { teacher: "Mr. Tahmid Hasan", name: "Revision Group" },
  { teacher: "Ms. Rashida Begum", name: "A-Level Maths", schedule: "Friday" },
];

export interface PreviewPack {
  papers: number;
  price: number;
  per: number;
  label: string;
  popular?: boolean;
}

export const PREVIEW_PACKS: PreviewPack[] = [
  { papers: 3, price: 399, per: 133, label: "Starter" },
  { papers: 5, price: 599, per: 120, label: "Most popular", popular: true },
  { papers: 10, price: 999, per: 100, label: "Best value" },
];

export interface PreviewNotification {
  title: string;
  sub: string;
  when: string;
  unread: boolean;
  tone: Tone;
  glyph: string;
}

export const PREVIEW_NOTIFICATIONS: PreviewNotification[] = [
  { title: "Feedback ready · Mechanics", sub: "31/40 · 78% · 1 weak area", when: "2h", unread: true, tone: "sage", glyph: "✓" },
  { title: "New assignment from Mr. Tahmid", sub: "Electric circuits — KVL · due Sun", when: "Yesterday", unread: true, tone: "accent", glyph: "◇" },
  { title: "Practice paper recommended", sub: "9702/22 · ON 2023 · pay with your pack", when: "2d", unread: false, tone: "ink", glyph: "★" },
  { title: "Newton's laws feedback", sub: "18/40 · 45% · 2 weak areas", when: "Last week", unread: false, tone: "clay", glyph: "○" },
];

/** Teachers the student could share a self-practice result with (no roster API yet). */
export interface PreviewTeacher {
  teacher_id: string;
  name: string;
  batch: string;
}

export const PREVIEW_TEACHERS: PreviewTeacher[] = [
  { teacher_id: "preview-teacher-1", name: "Mr. Tahmid Hasan", batch: "AS Physics · Sat 4 PM" },
  { teacher_id: "preview-teacher-2", name: "Mr. Tahmid Hasan", batch: "Revision Group" },
  { teacher_id: "preview-teacher-3", name: "Ms. Rashida Begum", batch: "A-Level Maths · Fri" },
];
