import { randomUUID } from "node:crypto";
import { cp, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import cors from "cors";
import express from "express";
import multer from "multer";
import { gradeAnswer } from "@bujhchi/domain/grading";
import type { AnswerEvidenceItem, GradingInput, GradingProviderPort } from "@bujhchi/domain/grading";
import {
  subjectProfiles,
  preparePaperSession,
  subjectProfileIdSchema,
  type OcrDocument,
  type PaperSession,
  type SubjectProfileId
} from "@bujhchi/domain/paper-processing";
import { config } from "./config.js";
import { FakeGradingProvider } from "./grading/fake-grading-provider.js";
import { VertexGeminiGradingProvider } from "./grading/vertex-gemini-grading-provider.js";
import { sha256Buffer, sha256File, shortHash } from "./hash.js";
import { ensureStore, readJson, storePath, writeJson } from "./local-store.js";
import { runCachedOcr } from "./ocr/cached-ocr.js";
import { FakeOcrProvider } from "./ocr/fake-ocr-provider.js";
import { MistralOcrProvider } from "./ocr/mistral-ocr-provider.js";
import type { OcrProvider } from "./ocr/ocr-provider.js";

const upload = multer({ dest: storePath("uploads") });

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "25mb" }));

  app.get("/health", (_req, res) => {
    res.json({
      ok: true,
      service: "grading-prototype-api",
      providerMode: config.providerMode,
      model: config.geminiModel
    });
  });

  app.get("/v1/subject-profiles", (_req, res) => {
    res.json({ profiles: Object.values(subjectProfiles) });
  });

  app.get("/v1/provider-status", (_req, res) => {
    res.json({
      providerMode: config.providerMode,
      vertex: {
        projectId: config.vertexProjectId,
        location: config.vertexLocation,
        geminiModel: config.geminiModel,
        auth: config.vertexApiKey ? "api_key" : config.vertexAccessToken ? "access_token_env" : process.env.GOOGLE_APPLICATION_CREDENTIALS ? "service_account_file" : "adc_or_missing"
      },
      mistral: {
        provider: config.mistralProvider,
        model: config.mistralProvider === "direct" ? config.mistralDirectOcrModel : config.mistralOcrModel
      }
    });
  });

  app.post("/v1/provider-check/gemini", async (_req, res, next) => {
    try {
      const provider = new VertexGeminiGradingProvider();
      const result = await provider.grade({
        prompt: {
          id: "provider-check",
          version: "v0",
          template: "Return JSON only. Grade only from supplied evidence.",
          outputSchemaVersion: "grading-output.schema.v0.1",
          hash: "providercheck000000000000000000000000000000000000000000000000000"
        },
        gradingInput: {
          subjectProfile: "physics_4ph1_1p",
          paperCode: "4PH1/1P",
          targetQuestion: "provider-check",
          questionItem: {
            id: "q-provider-check",
            questionNumber: "1",
            label: "Provider check",
            sourceFileHash: "q".repeat(64),
            selectedPages: [1],
            extractedText: "Question: State the unit of force.",
            markingMode: "exact_short_answer",
            confidence: 1,
            ambiguityFlags: []
          },
          markSchemeItem: {
            id: "ms-provider-check",
            questionNumber: "1",
            label: "Provider check mark scheme",
            sourceFileHash: "m".repeat(64),
            selectedPages: [1],
            extractedText: "Award 1 mark for newton or N.",
            markSchemeKind: "answers",
            maxMarks: 1,
            confidence: 1,
            ambiguityFlags: []
          },
          answerEvidence: [
            {
              id: "answer-provider-check",
              sourceFileHash: "a".repeat(64),
              fileName: "provider-check.txt",
              mimeType: "text/plain",
              selectedPagesOrImages: ["provider-check-inline"],
              renderedImages: ["provider-check-inline"],
              extractedTextIfAny: "The unit is N."
            }
          ],
          gradingOptions: {
            strictness: "standard",
            allowFollowThrough: true,
            requireWorking: false,
            language: "English",
            maxOutputTokens: Math.min(config.maxGradingOutputTokens, 800)
          },
          inputHashes: {
            questionPaperHash: "q".repeat(64),
            markSchemeHash: "m".repeat(64),
            answerScanHashes: ["a".repeat(64)]
          }
        }
      });
      res.json({ ok: true, result });
    } catch (error) {
      next(error);
    }
  });

  app.post(
    "/v1/paper-sessions",
    upload.fields([
      { name: "questionPaper", maxCount: 1 },
      { name: "markScheme", maxCount: 1 }
    ]),
    async (req, res, next) => {
      try {
        await ensureStore();
        const subjectProfile = subjectProfileIdSchema.parse(req.body.subjectProfile) as SubjectProfileId;
        const files = req.files as Record<string, Express.Multer.File[] | undefined>;
        const questionPaper = files.questionPaper?.[0];
        const markScheme = files.markScheme?.[0];
        if (!questionPaper || !markScheme) {
          res.status(400).json({ error: "questionPaper and markScheme PDF files are required" });
          return;
        }

        const qpHash = await sha256File(questionPaper.path);
        const msHash = await sha256File(markScheme.path);
        const sessionHash = sha256Buffer(`${subjectProfile}:${qpHash}:${msHash}`);
        const sessionPath = storePath("paper-sessions", `${sessionHash}.json`);
        const cachedSession = await readJson<PaperSession>(sessionPath);
        if (cachedSession) {
          res.json({ ...cachedSession, cache: { ...cachedSession.cache, segmentationCacheHit: true } });
          return;
        }

        await Promise.all([
          cp(questionPaper.path, storePath("uploads", `${qpHash}-${sanitizeFileName(questionPaper.originalname)}`)),
          cp(markScheme.path, storePath("uploads", `${msHash}-${sanitizeFileName(markScheme.originalname)}`))
        ]);

        const ocrProvider = selectOcrProvider();
        const [questionPaperOcr, markSchemeOcr] = await Promise.all([
          ocrWithCache(questionPaper, qpHash, ocrProvider),
          ocrWithCache(markScheme, msHash, ocrProvider)
        ]);

        const session = preparePaperSession({
          id: sessionHash,
          subjectProfile,
          questionPaperOcr,
          markSchemeOcr,
          createdAt: new Date().toISOString()
        });
        await writeJson(sessionPath, session);
        res.json(session);
      } catch (error) {
        next(error);
      }
    }
  );

  app.get("/v1/paper-sessions/:id", async (req, res, next) => {
    try {
      const session = await readJson<PaperSession>(storePath("paper-sessions", `${req.params.id}.json`));
      if (!session) {
        res.status(404).json({ error: "paper_session_not_found" });
        return;
      }
      res.json(session);
    } catch (error) {
      next(error);
    }
  });

  app.post("/v1/grade", async (req, res, next) => {
    try {
      await enforceRunCap();
      const session = await readJson<PaperSession>(storePath("paper-sessions", `${String(req.body.paperSessionId)}.json`));
      if (!session) {
        res.status(404).json({ error: "paper_session_not_found" });
        return;
      }

      const question = session.questions.find((item) => item.id === req.body.questionItemId);
      const match = session.matches.find((item) => item.questionItemId === req.body.questionItemId);
      const markScheme = session.markSchemeItems.find((item) => item.id === match?.markSchemeItemId);
      if (!question || !markScheme) {
        res.status(400).json({ error: "question_or_mark_scheme_match_missing" });
        return;
      }

      const answerEvidence = await persistAnswerEvidence(req.body.answerScans ?? []);
      const input: GradingInput = {
        subjectProfile: session.subjectProfile,
        paperCode: session.paperCode,
        targetQuestion: question.questionNumber,
        questionItem: question,
        markSchemeItem: markScheme,
        answerEvidence,
        gradingOptions: {
          strictness: req.body.options?.strictness ?? "standard",
          allowFollowThrough: req.body.options?.allowFollowThrough ?? true,
          requireWorking: req.body.options?.requireWorking ?? question.markingMode === "math_method_marks",
          language: req.body.options?.language ?? "English",
          maxOutputTokens: config.maxGradingOutputTokens
        },
        inputHashes: {
          questionPaperHash: session.questionPaperHash,
          markSchemeHash: session.markSchemeHash,
          answerScanHashes: answerEvidence.map((item) => item.sourceFileHash)
        }
      };

      const provider = selectGradingProvider();
      const result = await gradeAnswer(input, provider);
      const runRecord = {
        id: randomUUID(),
        paperSessionId: session.id,
        questionItemId: question.id,
        createdAt: new Date().toISOString(),
        result
      };
      await writeJson(storePath("runs", `${runRecord.id}.json`), runRecord);
      res.json(runRecord);
    } catch (error) {
      next(error);
    }
  });

  app.get("/v1/run-history", async (_req, res, next) => {
    try {
      await ensureStore();
      const files = await readdir(storePath("runs"));
      const runs = await Promise.all(files.filter((file) => file.endsWith(".json")).map((file) => readJson(storePath("runs", file))));
      res.json({ runs: runs.filter(Boolean).reverse().slice(0, 50) });
    } catch (error) {
      next(error);
    }
  });

  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const message = error instanceof Error ? error.message : "unknown_error";
    res.status(500).json({ error: message });
  });

  return app;
}

async function ocrWithCache(file: Express.Multer.File, fileHash: string, provider: OcrProvider): Promise<OcrDocument> {
  return runCachedOcr(
    {
      filePath: file.path,
      fileName: file.originalname,
      fileHash,
      mimeType: file.mimetype
    },
    provider
  );
}

function selectOcrProvider(): OcrProvider {
  return config.providerMode === "real" ? new MistralOcrProvider() : new FakeOcrProvider();
}

function selectGradingProvider(): GradingProviderPort {
  return config.providerMode === "real" ? new VertexGeminiGradingProvider() : new FakeGradingProvider();
}

async function persistAnswerEvidence(scans: Array<{ fileName: string; mimeType: string; base64: string }>): Promise<AnswerEvidenceItem[]> {
  if (scans.length < 1) throw new Error("At least one answer scan is required.");
  return Promise.all(
    scans.map(async (scan, index) => {
      const base64 = scan.base64.includes(",") ? scan.base64.split(",").at(-1) ?? "" : scan.base64;
      const bytes = Buffer.from(base64, "base64");
      const hash = sha256Buffer(bytes);
      const extension = extensionForMime(scan.mimeType);
      const fileName = sanitizeFileName(scan.fileName || `answer-${index + 1}${extension}`);
      const relativePath = path.join("uploads", `${hash}-${fileName}`);
      await writeFile(storePath(relativePath), bytes);
      return {
        id: `answer-${shortHash(hash)}`,
        sourceFileHash: hash,
        fileName,
        mimeType: scan.mimeType,
        selectedPagesOrImages: [relativePath],
        renderedImages: [relativePath]
      };
    })
  );
}

async function enforceRunCap(): Promise<void> {
  await ensureStore();
  const files = await readdir(storePath("runs"));
  if (files.filter((file) => file.endsWith(".json")).length >= config.sessionRunCap) {
    throw new Error(`Session run cap reached (${config.sessionRunCap}). Clear local-store/runs or raise SESSION_RUN_CAP.`);
  }
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
}

function extensionForMime(mimeType: string): string {
  if (mimeType.includes("png")) return ".png";
  if (mimeType.includes("jpeg") || mimeType.includes("jpg")) return ".jpg";
  if (mimeType.includes("pdf")) return ".pdf";
  return ".bin";
}
