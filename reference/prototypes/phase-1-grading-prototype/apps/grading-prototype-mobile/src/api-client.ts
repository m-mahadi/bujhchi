import { File } from "expo-file-system";
import type { DraftScan, GradeRun, PaperSession, PickedFile, SubjectProfile } from "./types";

const apiUrl = process.env.EXPO_PUBLIC_GRADING_API_URL ?? "http://localhost:8787";

export async function fetchSubjectProfiles(): Promise<SubjectProfile[]> {
  const response = await fetch(`${apiUrl}/v1/subject-profiles`);
  if (!response.ok) throw new Error(await response.text());
  return ((await response.json()) as { profiles: SubjectProfile[] }).profiles;
}

export async function preparePaperSession(input: {
  subjectProfile: string;
  questionPaper: PickedFile;
  markScheme: PickedFile;
}): Promise<PaperSession> {
  const form = new FormData();
  form.append("subjectProfile", input.subjectProfile);
  form.append("questionPaper", {
    uri: input.questionPaper.uri,
    name: input.questionPaper.name,
    type: input.questionPaper.mimeType
  } as unknown as Blob);
  form.append("markScheme", {
    uri: input.markScheme.uri,
    name: input.markScheme.name,
    type: input.markScheme.mimeType
  } as unknown as Blob);

  const response = await fetch(`${apiUrl}/v1/paper-sessions`, { method: "POST", body: form });
  if (!response.ok) throw new Error(await response.text());
  return (await response.json()) as PaperSession;
}

export async function gradeQuestion(input: {
  paperSessionId: string;
  questionItemId: string;
  scans: DraftScan[];
}): Promise<GradeRun> {
  const answerScans = await Promise.all(
    input.scans.map(async (scan) => ({
      fileName: scan.name,
      mimeType: scan.mimeType,
      base64: await new File(scan.uri).base64()
    }))
  );
  const response = await fetch(`${apiUrl}/v1/grade`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      paperSessionId: input.paperSessionId,
      questionItemId: input.questionItemId,
      answerScans
    })
  });
  if (!response.ok) throw new Error(await response.text());
  return (await response.json()) as GradeRun;
}

export async function fetchRunHistory(): Promise<GradeRun[]> {
  const response = await fetch(`${apiUrl}/v1/run-history`);
  if (!response.ok) throw new Error(await response.text());
  return ((await response.json()) as { runs: GradeRun[] }).runs;
}
