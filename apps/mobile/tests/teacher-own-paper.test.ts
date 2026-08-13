import { describe, expect, it } from "vitest";

import {
  OWN_PAPER_MAX_BYTES,
  uploadTeacherOwnPaperAssignment,
  type OwnPaperFile,
} from "../src/lib/teacher/own-paper";

const qp: OwnPaperFile = {
  uri: "file:///cache/qp.pdf",
  name: "qp.pdf",
  size: 1024,
  mimeType: "application/pdf",
};

const ms: OwnPaperFile = {
  uri: "file:///cache/ms.pdf",
  name: "ms.pdf",
  size: 2048,
  mimeType: "application/pdf",
};

function ok(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function fail(code: string, message: string, status = 500): Response {
  return ok({ error: { code, message } }, status);
}

describe("teacher own-paper assignment upload", () => {
  it("creates, signs, uploads both PDFs, and starts extraction", async () => {
    const calls: string[] = [];
    const fetchImpl: typeof fetch = async (url, init) => {
      const path = String(url).replace("https://api.test", "");
      const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {};
      if (path === "/api/v1/assignments") {
        calls.push("create");
        return ok({ assignment_id: "assignment-1", title: body.title, status: "draft" }, 201);
      }
      if (path === "/api/v1/assignments/assignment-1/upload-material") {
        calls.push(`sign:${body.file_kind}`);
        return ok({
          storage_path: `${body.file_kind}.pdf`,
          upload: {
            bucket: "assignment-materials",
            path: `${body.file_kind}.pdf`,
            token: `token-${body.file_kind}`,
            signed_url: `https://storage.test/${body.file_kind}`,
          },
        });
      }
      if (path === "/api/v1/teacher/assignments/assignment-1/start-extraction") {
        calls.push("start");
        return ok({ ok: true, assignment_id: "assignment-1", status: "extracting" });
      }
      throw new Error(`unexpected ${path}`);
    };

    const result = await uploadTeacherOwnPaperAssignment(
      { title: "Mock Paper", subject: "Physics", questionPaper: qp, markScheme: ms },
      {
        baseUrl: "https://api.test",
        fetchImpl,
        getToken: async () => "token",
        makeKey: () => "key",
        putFile: async ({ signedUploadUrl }) => {
          calls.push(`put:${signedUploadUrl}`);
          return { ok: true };
        },
      },
    );

    expect(result).toMatchObject({
      ok: true,
      assignmentId: "assignment-1",
      reviewUrl: "bujhchi.com/teacher/assignments/assignment-1/review",
    });
    expect(calls).toEqual([
      "create",
      "sign:question_paper",
      "put:https://storage.test/question_paper",
      "sign:mark_scheme",
      "put:https://storage.test/mark_scheme",
      "start",
    ]);
  });

  it("returns the failing mid-step with resume state", async () => {
    const calls: string[] = [];
    const fetchImpl: typeof fetch = async (url, init) => {
      const path = String(url).replace("https://api.test", "");
      const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {};
      if (path === "/api/v1/assignments") {
        calls.push("create");
        return ok({ assignment_id: "assignment-2", title: body.title, status: "draft" }, 201);
      }
      if (path === "/api/v1/assignments/assignment-2/upload-material" && body.file_kind === "question_paper") {
        calls.push("sign:question_paper");
        return ok({
          storage_path: "qp.pdf",
          upload: {
            bucket: "assignment-materials",
            path: "qp.pdf",
            token: "token-qp",
            signed_url: "https://storage.test/qp",
          },
        });
      }
      if (path === "/api/v1/assignments/assignment-2/upload-material" && body.file_kind === "mark_scheme") {
        calls.push("sign:mark_scheme");
        return fail("UPLOAD_SIGN_FAILED", "Could not prepare the mark scheme.", 500);
      }
      throw new Error(`unexpected ${path}`);
    };

    const result = await uploadTeacherOwnPaperAssignment(
      { title: "Mock Paper", subject: "Physics", questionPaper: qp, markScheme: ms },
      {
        baseUrl: "https://api.test",
        fetchImpl,
        getToken: async () => "token",
        makeKey: () => "key",
        putFile: async () => {
          calls.push("put:question_paper");
          return { ok: true };
        },
      },
    );

    expect(result).toEqual({
      ok: false,
      code: "UPLOAD_SIGN_FAILED",
      message: "Could not prepare the mark scheme.",
      step: "mark_scheme",
      resume: {
        assignmentId: "assignment-2",
        completed: { question_paper: true },
      },
    });
    expect(calls).toEqual(["create", "sign:question_paper", "put:question_paper", "sign:mark_scheme"]);
  });

  it("rejects PDFs over 20 MB before any request", async () => {
    const calls: string[] = [];
    const result = await uploadTeacherOwnPaperAssignment(
      {
        title: "Mock Paper",
        subject: "Physics",
        questionPaper: { ...qp, size: OWN_PAPER_MAX_BYTES + 1 },
        markScheme: ms,
      },
      {
        baseUrl: "https://api.test",
        fetchImpl: async () => {
          calls.push("fetch");
          return ok({});
        },
        getToken: async () => "token",
        putFile: async () => {
          calls.push("put");
          return { ok: true };
        },
      },
    );

    expect(result).toMatchObject({
      ok: false,
      code: "FILE_TOO_LARGE",
      step: "validate",
    });
    expect(calls).toEqual([]);
  });
});
