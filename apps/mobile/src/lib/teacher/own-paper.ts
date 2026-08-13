import { apiPost, type ApiRequestDeps } from "../api/client";

export const OWN_PAPER_MAX_BYTES = 20 * 1024 * 1024;
export const OWN_PAPER_REVIEW_HOST = "bujhchi.com";

export type OwnPaperFile = {
  uri: string;
  name: string;
  size: number | null;
  mimeType?: string | null;
};

export type OwnPaperUploadStep = "validate" | "create" | "question_paper" | "mark_scheme" | "start";

export type OwnPaperUploadResume = {
  assignmentId?: string;
  completed?: {
    question_paper?: boolean;
    mark_scheme?: boolean;
  };
};

export type OwnPaperUploadResult =
  | {
      ok: true;
      assignmentId: string;
      reviewUrl: string;
      resume: Required<OwnPaperUploadResume>;
    }
  | {
      ok: false;
      code: string;
      message: string;
      step: OwnPaperUploadStep;
      resume: OwnPaperUploadResume;
    };

export type PutOwnPaperFileFn = (input: {
  signedUploadUrl: string;
  uri: string;
  name: string;
}) => Promise<{ ok: boolean }>;

type AssignmentCreateResponse = {
  assignment_id: string;
};

type AssignmentMaterialUploadResponse = {
  storage_path: string;
  upload: {
    bucket: string;
    path: string;
    token: string;
    signed_url?: string;
  };
};

export interface UploadOwnPaperAssignmentDeps extends ApiRequestDeps {
  makeKey?: () => string;
  onStep?: (step: Exclude<OwnPaperUploadStep, "validate">) => void;
  putFile?: PutOwnPaperFileFn;
  supabaseUrl?: string | null;
}

export function validateOwnPaperFile(file: OwnPaperFile): string | null {
  if (file.size != null && file.size > OWN_PAPER_MAX_BYTES) {
    return "Pick a PDF that is 20 MB or smaller.";
  }
  return null;
}

export function formatOwnPaperFileSize(size: number | null): string {
  if (size == null) return "Size unavailable";
  if (size < 1024 * 1024) return `${Math.max(1, Math.round(size / 1024))} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export async function uploadTeacherOwnPaperAssignment(
  input: {
    title: string;
    subject: string;
    questionPaper: OwnPaperFile;
    markScheme: OwnPaperFile;
    resume?: OwnPaperUploadResume | null;
  },
  deps: UploadOwnPaperAssignmentDeps = {},
): Promise<OwnPaperUploadResult> {
  const qpError = validateOwnPaperFile(input.questionPaper);
  if (qpError) {
    return fail("validate", "FILE_TOO_LARGE", qpError, input.resume);
  }
  const msError = validateOwnPaperFile(input.markScheme);
  if (msError) {
    return fail("validate", "FILE_TOO_LARGE", msError, input.resume);
  }

  const makeKey = deps.makeKey ?? (() => `${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const putFile = deps.putFile ?? defaultPutFile;
  const resume: OwnPaperUploadResume = {
    assignmentId: input.resume?.assignmentId,
    completed: { ...(input.resume?.completed ?? {}) },
  };

  let assignmentId = resume.assignmentId;
  if (!assignmentId) {
    deps.onStep?.("create");
    const created = await apiPost<AssignmentCreateResponse>(
      "/api/v1/assignments",
      {
        body: { title: input.title.trim(), subject: input.subject.trim() },
        idempotencyKey: makeKey(),
      },
      deps,
    );
    if (!created.ok) {
      return fail("create", created.code, created.message, resume);
    }
    assignmentId = created.data.assignment_id;
    resume.assignmentId = assignmentId;
  }

  if (!resume.completed?.question_paper) {
    deps.onStep?.("question_paper");
    const uploaded = await uploadMaterial({
      assignmentId,
      fileKind: "question_paper",
      file: input.questionPaper,
      makeKey,
      putFile,
      supabaseUrl: deps.supabaseUrl ?? resolveSupabaseUrl(),
      deps,
    });
    if (!uploaded.ok) {
      return fail("question_paper", uploaded.code, uploaded.message, resume);
    }
    resume.completed = { ...(resume.completed ?? {}), question_paper: true };
  }

  if (!resume.completed?.mark_scheme) {
    deps.onStep?.("mark_scheme");
    const uploaded = await uploadMaterial({
      assignmentId,
      fileKind: "mark_scheme",
      file: input.markScheme,
      makeKey,
      putFile,
      supabaseUrl: deps.supabaseUrl ?? resolveSupabaseUrl(),
      deps,
    });
    if (!uploaded.ok) {
      return fail("mark_scheme", uploaded.code, uploaded.message, resume);
    }
    resume.completed = { ...(resume.completed ?? {}), mark_scheme: true };
  }

  deps.onStep?.("start");
  const started = await apiPost<{ ok: true }>(
    `/api/v1/teacher/assignments/${encodeURIComponent(assignmentId)}/start-extraction`,
    {},
    deps,
  );
  if (!started.ok) {
    return fail("start", started.code, started.message, resume);
  }

  return {
    ok: true,
    assignmentId,
    reviewUrl: `${OWN_PAPER_REVIEW_HOST}/teacher/assignments/${assignmentId}/review`,
    resume: {
      assignmentId,
      completed: { question_paper: true, mark_scheme: true },
    },
  };
}

async function uploadMaterial(input: {
  assignmentId: string;
  fileKind: "question_paper" | "mark_scheme";
  file: OwnPaperFile;
  makeKey: () => string;
  putFile: PutOwnPaperFileFn;
  supabaseUrl: string | null;
  deps: ApiRequestDeps;
}): Promise<{ ok: true } | { ok: false; code: string; message: string }> {
  const intent = await apiPost<AssignmentMaterialUploadResponse>(
    `/api/v1/assignments/${encodeURIComponent(input.assignmentId)}/upload-material`,
    {
      body: { assignment_id: input.assignmentId, file_kind: input.fileKind },
      idempotencyKey: input.makeKey(),
    },
    input.deps,
  );
  if (!intent.ok) {
    return intent;
  }

  const signedUploadUrl = signedUploadUrlFor(intent.data.upload, input.supabaseUrl);
  if (!signedUploadUrl) {
    return {
      ok: false,
      code: "UPLOAD_URL_MISSING",
      message: "Could not prepare the upload URL. Please retry.",
    };
  }

  let uploaded: { ok: boolean };
  try {
    uploaded = await input.putFile({
      signedUploadUrl,
      uri: input.file.uri,
      name: input.file.name,
    });
  } catch {
    uploaded = { ok: false };
  }
  if (!uploaded.ok) {
    return {
      ok: false,
      code: "UPLOAD_FAILED",
      message: "The PDF failed to upload. Please retry.",
    };
  }

  return { ok: true };
}

function signedUploadUrlFor(
  upload: AssignmentMaterialUploadResponse["upload"],
  supabaseUrl: string | null,
): string | null {
  if (upload.signed_url) return upload.signed_url;
  if (!supabaseUrl) return null;
  const base = supabaseUrl.replace(/\/+$/, "");
  const bucket = encodeURIComponent(upload.bucket);
  const path = upload.path.split("/").map(encodeURIComponent).join("/");
  return `${base}/storage/v1/object/upload/sign/${bucket}/${path}?token=${encodeURIComponent(upload.token)}`;
}

function resolveSupabaseUrl(): string | null {
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
  return env?.EXPO_PUBLIC_SUPABASE_URL ?? env?.NEXT_PUBLIC_SUPABASE_URL ?? null;
}

const defaultPutFile: PutOwnPaperFileFn = async ({ signedUploadUrl, uri }) => {
  const FileSystem = await import("expo-file-system/legacy");
  const result = await FileSystem.uploadAsync(signedUploadUrl, uri, {
    httpMethod: "PUT",
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    headers: { "Content-Type": "application/pdf" },
  });
  return { ok: result.status >= 200 && result.status < 300 };
};

function fail(
  step: OwnPaperUploadStep,
  code: string,
  message: string,
  resume: OwnPaperUploadResume | null | undefined,
): OwnPaperUploadResult {
  return {
    ok: false,
    code,
    message,
    step,
    resume: resume ?? {},
  };
}
