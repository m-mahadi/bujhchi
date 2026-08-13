import { resolveAppRole } from "../../../../../../lib/auth/role";
import { createServiceSupabaseClient } from "../../../../../../lib/api/supabase";
import { createSupabaseServerClient } from "../../../../../../lib/supabase/server";
import {
  mergeQuestionBankPdfs,
  type PaperExportKind,
} from "../../../../../../lib/teacher/question-bank-export";

export const runtime = "nodejs";
export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request): Promise<Response> {
  const session = await resolveAppRole(await createSupabaseServerClient());
  if (!session) return Response.json({ error: "Authentication is required." }, { status: 401 });
  if (session.role !== "teacher" && session.role !== "admin") {
    return Response.json({ error: "Only teachers can export papers." }, { status: 403 });
  }

  const body = await request.json().catch(() => null) as {
    kind?: PaperExportKind;
    question_ids?: string[];
    title?: string;
    subject?: string;
  } | null;
  const ids = body?.question_ids;
  if (
    (body?.kind !== "question" && body?.kind !== "mark_scheme") ||
    !Array.isArray(ids) || ids.length < 1 || ids.length > 25 ||
    new Set(ids).size !== ids.length || ids.some((id) => !UUID.test(id))
  ) {
    return Response.json({ error: "Invalid paper export request." }, { status: 400 });
  }

  const service = createServiceSupabaseClient();
  const result = await service
    .from("question_bank_questions")
    .select("id, max_marks, question_storage_path, mark_scheme_storage_path")
    .eq("status", "active")
    .in("id", ids);
  if (result.error || result.data.length !== ids.length) {
    return Response.json({ error: "One or more questions are unavailable." }, { status: 404 });
  }

  const byId = new Map(result.data.map((row) => [row.id, row]));
  const rows = ids.map((id) => byId.get(id)!);
  const pathKey = body.kind === "question" ? "question_storage_path" : "mark_scheme_storage_path";
  if (rows.some((row) => !row[pathKey])) {
    return Response.json({ error: "One or more original PDFs are unavailable." }, { status: 422 });
  }

  const sources: Uint8Array[] = [];
  for (const row of rows) {
    const download = await service.storage.from("question-bank").download(row[pathKey]!);
    if (download.error) return Response.json({ error: "Could not load an original PDF." }, { status: 502 });
    sources.push(new Uint8Array(await download.data.arrayBuffer()));
  }

  const totalMarks = rows.reduce((sum, row) => sum + (row.max_marks ?? 0), 0);
  const bytes = await mergeQuestionBankPdfs(body.kind, sources, {
    title: body.title?.trim() ?? "",
    subject: body.subject?.trim() ?? "",
    questionCount: rows.length,
    totalMarks,
    estimatedMinutes: Math.round(totalMarks * 1.2),
    questionMarks: rows.map((row) => row.max_marks),
  });
  const titleSlug = (body.title ?? "")
    .normalize("NFKD")
    .replace(/[^\x00-\x7F]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  const baseFilename = body.kind === "question" ? "question-paper" : "mark-scheme";
  const filename = `${titleSlug ? `${titleSlug}-` : ""}${baseFilename}.pdf`;
  return new Response(Buffer.from(bytes), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "private, no-store",
    },
  });
}
