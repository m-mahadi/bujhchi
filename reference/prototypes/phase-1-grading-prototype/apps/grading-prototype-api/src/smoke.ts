import { openAsBlob } from "node:fs";
import path from "node:path";
import { createServer } from "node:http";

process.env.PROVIDER_MODE = process.env.PROVIDER_MODE ?? "fake";
process.env.PROTOTYPE_STORE_DIR = process.env.PROTOTYPE_STORE_DIR ?? "./local-store";

const { createApp } = await import("./app.js");
const { ensureStore } = await import("./local-store.js");
await ensureStore();

const server = createServer(createApp());
await new Promise<void>((resolve) => server.listen(0, resolve));
const address = server.address();
if (!address || typeof address === "string") throw new Error("Could not start smoke server");
const baseUrl = `http://127.0.0.1:${address.port}`;

try {
  const qpPath = path.resolve("D:/bujhchi/past papers/4mb1-01-que-20240515.pdf");
  const msPath = path.resolve("D:/bujhchi/past papers/4mb1-01-rms-20240822.pdf");
  const form = new FormData();
  form.set("subjectProfile", "maths_b_4mb1_paper1");
  form.set("questionPaper", await openAsBlob(qpPath, { type: "application/pdf" }), "4mb1-01-que-20240515.pdf");
  form.set("markScheme", await openAsBlob(msPath, { type: "application/pdf" }), "4mb1-01-rms-20240822.pdf");

  const sessionResponse = await fetch(`${baseUrl}/v1/paper-sessions`, { method: "POST", body: form });
  if (!sessionResponse.ok) throw new Error(`paper session failed: ${sessionResponse.status} ${await sessionResponse.text()}`);
  const session = await sessionResponse.json() as { id: string; questions: Array<{ id: string }>; cache: { ocrCacheHits: number; segmentationCacheHit: boolean } };
  if (!session.questions[0]) throw new Error("No questions returned");

  const repeatForm = new FormData();
  repeatForm.set("subjectProfile", "maths_b_4mb1_paper1");
  repeatForm.set("questionPaper", await openAsBlob(qpPath, { type: "application/pdf" }), "4mb1-01-que-20240515.pdf");
  repeatForm.set("markScheme", await openAsBlob(msPath, { type: "application/pdf" }), "4mb1-01-rms-20240822.pdf");
  const repeatResponse = await fetch(`${baseUrl}/v1/paper-sessions`, { method: "POST", body: repeatForm });
  if (!repeatResponse.ok) throw new Error(`repeat paper session failed: ${repeatResponse.status} ${await repeatResponse.text()}`);
  const repeatSession = await repeatResponse.json() as { cache: { segmentationCacheHit: boolean } };

  const gradeResponse = await fetch(`${baseUrl}/v1/grade`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      paperSessionId: session.id,
      questionItemId: session.questions[0].id,
      answerScans: [
        {
          fileName: "smoke-answer.txt",
          mimeType: "text/plain",
          base64: Buffer.from("Student answer smoke evidence with working.").toString("base64")
        }
      ]
    })
  });
  if (!gradeResponse.ok) throw new Error(`grade failed: ${gradeResponse.status} ${await gradeResponse.text()}`);
  const run = await gradeResponse.json() as { result: { status: string; score_awarded: number; estimated_cost: { estimatedUsd: number } } };
  console.log(JSON.stringify({
    ok: true,
    paperSessionId: session.id,
    questionCount: session.questions.length,
    ocrCacheHits: session.cache.ocrCacheHits,
    repeatSegmentationCacheHit: repeatSession.cache.segmentationCacheHit,
    gradeStatus: run.result.status,
    scoreAwarded: run.result.score_awarded,
    estimatedUsd: run.result.estimated_cost.estimatedUsd
  }, null, 2));
} finally {
  server.close();
}
