import "dotenv/config";
import express from "express";
import multer from "multer";
import { randomUUID } from "node:crypto";
import { GoogleGenAI } from "@google/genai";

const app = express();
const port = Number(process.env.PORT || 3000);
const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const sessionTtlMs = 2 * 60 * 60 * 1000;
const materialSessions = new Map();

if (!process.env.GEMINI_API_KEY) {
  console.warn("GEMINI_API_KEY is missing. /api/grade will fail until it is set.");
}

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 18 * 1024 * 1024,
    files: 12,
  },
});

const pdfMimeTypes = new Set(["application/pdf"]);
const imageMimeTypes = new Set(["image/png", "image/jpeg"]);

const gradingSchema = {
  type: "object",
  properties: {
    question_reference: { type: "string" },
    question_found: { type: "boolean" },
    mark_scheme_found: { type: "boolean" },
    grading_status: {
      type: "string",
      enum: ["graded", "needs_human_review", "cannot_grade"],
    },
    marking_mode: {
      type: "string",
      enum: ["point_based", "levels_based", "unclear"],
    },
    max_marks: { type: ["number", "null"] },
    marks_awarded: { type: ["number", "null"] },
    student_answer_transcription: { type: "string" },
    transcription_quality: {
      type: "string",
      enum: ["clear", "uncertain", "illegible"],
    },
    marking_breakdown: {
      type: "array",
      items: {
        type: "object",
        properties: {
          mark_scheme_point: { type: "string" },
          evidence_from_answer: { type: "string" },
          marks_available: { type: "number" },
          marks_awarded: { type: "number" },
          rationale: { type: "string" },
        },
        required: [
          "mark_scheme_point",
          "evidence_from_answer",
          "marks_available",
          "marks_awarded",
          "rationale",
        ],
      },
    },
    correct_elements: {
      type: "array",
      items: { type: "string" },
    },
    missing_or_incorrect_elements: {
      type: "array",
      items: { type: "string" },
    },
    feedback_for_student: { type: "string" },
    problem_areas: {
      type: "array",
      items: { type: "string" },
    },
    confidence_level: {
      type: "string",
      enum: ["defensible", "borderline", "guessing"],
    },
    warnings: {
      type: "array",
      items: { type: "string" },
    },
  },
  required: [
    "question_reference",
    "question_found",
    "mark_scheme_found",
    "grading_status",
    "marking_mode",
    "max_marks",
    "marks_awarded",
    "student_answer_transcription",
    "transcription_quality",
    "marking_breakdown",
    "correct_elements",
    "missing_or_incorrect_elements",
    "feedback_for_student",
    "problem_areas",
    "confidence_level",
    "warnings",
  ],
};

app.use(express.static("public"));

app.post(
  "/api/materials",
  upload.fields([
    { name: "questionPaper", maxCount: 1 },
    { name: "markScheme", maxCount: 1 },
  ]),
  (req, res) => {
    cleanupExpiredSessions();

    const questionPaper = req.files?.questionPaper?.[0];
    const markScheme = req.files?.markScheme?.[0];
    const board = String(req.body.board || "").trim();
    const subject = String(req.body.subject || "").trim();

    if (!questionPaper || !markScheme) {
      return res.status(400).json({ error: "Question paper and mark scheme are required." });
    }

    if (![questionPaper, markScheme].every((file) => pdfMimeTypes.has(file.mimetype))) {
      return res.status(400).json({ error: "Question paper and mark scheme must both be PDFs." });
    }

    const sessionId = randomUUID();
    materialSessions.set(sessionId, {
      questionPaper,
      markScheme,
      board,
      subject,
      createdAt: Date.now(),
    });

    return res.json({
      sessionId,
      materials: {
        questionPaperName: questionPaper.originalname,
        markSchemeName: markScheme.originalname,
        board,
        subject,
      },
    });
  }
);

app.post("/api/grade", upload.array("answerImages", 10), async (req, res) => {
  try {
    cleanupExpiredSessions();

    const sessionId = String(req.body.sessionId || "").trim();
    const questionReference = String(req.body.questionReference || "").trim();
    const session = materialSessions.get(sessionId);
    const answerImages = req.files ?? [];

    if (!session) {
      return res.status(400).json({ error: "Paper set not found or expired. Upload the QP and MS again." });
    }

    if (!questionReference) {
      return res.status(400).json({ error: "Question reference is required." });
    }

    if (!answerImages.length) {
      return res.status(400).json({ error: "Upload at least one answer image for this question." });
    }

    if (answerImages.some((file) => !imageMimeTypes.has(file.mimetype))) {
      return res.status(400).json({ error: "Answer uploads must be PNG or JPEG images." });
    }

    const totalBytes = [session.questionPaper, session.markScheme, ...answerImages].reduce(
      (sum, file) => sum + file.size,
      0
    );

    if (totalBytes > 18 * 1024 * 1024) {
      return res.status(400).json({
        error: "This grading request is above the current spike limit of about 18 MB total.",
      });
    }

    const prompt = buildPrompt({
      questionReference,
      board: session.board,
      subject: session.subject,
      answerImageCount: answerImages.length,
    });

    const response = await ai.models.generateContent({
      model,
      contents: [
        { text: prompt },
        toInlinePart(session.questionPaper),
        toInlinePart(session.markScheme),
        ...answerImages.map(toInlinePart),
      ],
      config: {
        responseMimeType: "application/json",
        responseJsonSchema: gradingSchema,
      },
    });

    const result = validateResult(JSON.parse(response.text));
    return res.json({ result });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      error: error instanceof Error ? error.message : "Unexpected grading error.",
    });
  }
});

app.listen(port, () => {
  console.log(`Bujhchi grading spike listening on http://localhost:${port}`);
});

function toInlinePart(file) {
  return {
    inlineData: {
      mimeType: file.mimetype,
      data: file.buffer.toString("base64"),
    },
  };
}

function buildPrompt({ questionReference, board, subject, answerImageCount }) {
  return `
You are an exam-marker assistant for a local prototype.

Inputs in order:
1. The question paper PDF
2. The corresponding mark scheme PDF
3. ${answerImageCount} handwritten answer image${answerImageCount === 1 ? "" : "s"} that all belong to the same requested question, in page order

Task:
- First transcribe the handwritten answer independently from the answer image or images. If there are multiple answer images, combine them into one continuous answer in the given order. Do not "repair" unclear handwriting by guessing from the mark scheme.
- Then find question "${questionReference}" in the question paper.
- Then find the matching marking guidance in the mark scheme.
- Grade only that requested question.
- Use the mark scheme as the authoritative basis for awarding marks.

Marking rules:
- Apply marks positively: reward what the student has demonstrated, not imagined intent.
- Do not award marks that are not supported by the mark scheme.
- If the mark scheme allows equivalent wording or conceptually equivalent answers, accept them; do not require exact wording unless the mark scheme requires exact wording.
- Where the mark scheme includes examiner mechanics such as error carried forward, dependent marks, maximum caps, first-N/list rules, or shorthand such as OWTTE / AW / ORA / BOD / ISW, respect those mechanics.
- If the mark scheme is levels-based, apply the best-fit level cautiously and explain the judgement.
- If the requested question or mark-scheme section cannot be found, return grading_status = "cannot_grade".
- If the handwriting, mark scheme, or question mapping is too ambiguous for a defensible mark, return grading_status = "needs_human_review".
- Be explicit about partial credit.
- For every marking_breakdown item, identify the exact mark-scheme point being applied and quote the specific evidence from the student's transcribed answer that earned or failed to earn that point.
- The student-facing feedback should explain marks lost in plain language, not merely restate the mark scheme.
- confidence_level must use one of:
  - "defensible" = the mark is well-supported by the mark scheme and answer evidence
  - "borderline" = the answer or rubric requires judgement
  - "guessing" = the handwriting or rubric is too unclear for a trustworthy automated mark

Optional context:
- Board / exam notes: ${board || "not provided"}
- Subject: ${subject || "not provided"}

Return only JSON matching the required schema.
`.trim();
}

function validateResult(result) {
  const warnings = Array.isArray(result.warnings) ? [...result.warnings] : [];

  if (
    typeof result.marks_awarded === "number" &&
    typeof result.max_marks === "number" &&
    result.marks_awarded > result.max_marks
  ) {
    warnings.push("Model awarded more marks than the stated maximum; result needs human review.");
    result.grading_status = "needs_human_review";
  }

  result.warnings = warnings;
  return result;
}

function cleanupExpiredSessions() {
  const now = Date.now();
  for (const [sessionId, session] of materialSessions.entries()) {
    if (now - session.createdAt > sessionTtlMs) {
      materialSessions.delete(sessionId);
    }
  }
}
