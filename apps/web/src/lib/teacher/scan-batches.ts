import { randomUUID } from "node:crypto";
import { PDFDocument } from "pdf-lib";

import { errorResponse, getClientIp, jsonResponse, readJson, requestContext } from "../api/http";
import { checkRateLimit } from "../api/rate-limit";
import { requireBearerTeacherSession } from "../api/require-bearer-session";
import { createServiceSupabaseClient } from "../api/supabase";

const BUCKET = "grading-scans";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function teacherContext(request: Request, scope: string) {
  const { requestId } = requestContext(request);
  const rate = checkRateLimit(scope, getClientIp(request), 30, 60_000);
  if (!rate.allowed) return { response: errorResponse("RATE_LIMIT_EXCEEDED", "Too many scan updates.", 429, requestId, rate), requestId, rate };
  const auth = await requireBearerTeacherSession(request);
  if (!auth.ok) return { response: errorResponse(auth.reason === "forbidden" ? "FORBIDDEN" : "UNAUTHORIZED", "Teacher access required.", auth.reason === "forbidden" ? 403 : 401, requestId, rate), requestId, rate };
  return { auth, requestId, rate };
}

export async function handleCreateScanBatch(request: Request, deliveryId: string): Promise<Response> {
  const ctx = await teacherContext(request, "grading-scan-upload"); if (ctx.response) return ctx.response;
  const form = await request.formData();
  const file = form.get("file"); const pagesPerStudent = Number(form.get("pages_per_student"));
  if (!(file instanceof File) || file.type !== "application/pdf" || file.size <= 0 || file.size > 100 * 1024 * 1024 || !Number.isInteger(pagesPerStudent) || pagesPerStudent <= 0) return errorResponse("VALIDATION_FAILED", "Provide a PDF and a positive pages-per-student value.", 400, ctx.requestId, ctx.rate);
  const db = createServiceSupabaseClient();
  const delivery = await db.from("assignment_deliveries").select("id, teacher_id").eq("id", deliveryId).maybeSingle();
  if (!delivery.data) return errorResponse("ASSIGNMENT_NOT_FOUND", "Delivery not found.", 404, ctx.requestId, ctx.rate);
  if (delivery.data.teacher_id !== ctx.auth.teacherId) return errorResponse("FORBIDDEN", "Teacher access required.", 403, ctx.requestId, ctx.rate);
  const submissions = await db.from("submissions").select("id, student_id").eq("assignment_delivery_id", deliveryId);
  if (submissions.error) return errorResponse("INTERNAL_ERROR", "Roster could not be loaded.", 500, ctx.requestId, ctx.rate);
  const studentIds = (submissions.data ?? []).map((item) => item.student_id);
  const students = studentIds.length ? await db.from("students").select("id, full_name").in("id", studentIds) : { data: [], error: null };
  if (students.error) return errorResponse("INTERNAL_ERROR", "Roster could not be loaded.", 500, ctx.requestId, ctx.rate);
  const name = new Map((students.data ?? []).map((item) => [item.id, item.full_name]));
  const roster = (submissions.data ?? []).slice().sort((a, b) => (name.get(a.student_id) ?? "").localeCompare(name.get(b.student_id) ?? ""));
  let source: PDFDocument;
  try { source = await PDFDocument.load(await file.arrayBuffer()); } catch { return errorResponse("VALIDATION_FAILED", "The uploaded PDF is unreadable.", 400, ctx.requestId, ctx.rate); }
  const pageCount = source.getPageCount();
  if (!roster.length || pageCount !== roster.length * pagesPerStudent) return errorResponse("VALIDATION_FAILED", `Expected ${roster.length * pagesPerStudent} pages for ${roster.length} students.`, 400, ctx.requestId, ctx.rate);
  const batchToken = randomUUID();
  const base = `teachers/${ctx.auth.teacherId}/deliveries/${deliveryId}/scan-batches/${batchToken}`;
  const sourcePath = `${base}/source.pdf`; const uploaded: string[] = [];
  const sourceBytes = new Uint8Array(await file.arrayBuffer());
  const sourceUpload = await db.storage.from(BUCKET).upload(sourcePath, sourceBytes, { contentType: "application/pdf", upsert: false });
  if (sourceUpload.error) return errorResponse("STORAGE_WRITE_FAILED", "Scan PDF could not be stored.", 500, ctx.requestId, ctx.rate);
  uploaded.push(sourcePath);
  const splits: Array<{ submission_id: string; student_id: string; page_start: number; page_end: number; storage_path: string }> = [];
  try {
    for (let index = 0; index < roster.length; index += 1) {
      const record = roster[index]!; const first = index * pagesPerStudent;
      const split = await PDFDocument.create(); const pages = await split.copyPages(source, Array.from({ length: pagesPerStudent }, (_, offset) => first + offset));
      pages.forEach((page) => split.addPage(page)); const path = `${base}/students/${record.student_id}.pdf`;
      const saved = await db.storage.from(BUCKET).upload(path, await split.save(), { contentType: "application/pdf", upsert: false });
      if (saved.error) throw saved.error; uploaded.push(path);
      splits.push({ submission_id: record.id, student_id: record.student_id, page_start: first + 1, page_end: first + pagesPerStudent, storage_path: path });
    }
    const created = await db.rpc("teacher_create_scan_batch", { p_teacher_id: ctx.auth.teacherId, p_delivery_id: deliveryId, p_source_storage_path: sourcePath, p_page_count: pageCount, p_pages_per_student: pagesPerStudent, p_splits: splits });
    if (created.error) throw created.error;
    return jsonResponse({ scan_batch_id: created.data, page_count: pageCount, students: roster.length, splits }, 201, ctx.requestId, ctx.rate);
  } catch {
    await db.storage.from(BUCKET).remove(uploaded);
    return errorResponse("INTERNAL_ERROR", "Scan PDF could not be split.", 500, ctx.requestId, ctx.rate);
  }
}

type Region = { kind: "name" | "student_id" | "question"; assignment_question_id: string | null; page_number: number; x: number; y: number; width: number; height: number };
function validRegion(value: unknown): value is Region {
  if (!value || typeof value !== "object") return false;
  const r = value as Record<string, unknown>; const nums = [r.x, r.y, r.width, r.height];
  return ["name", "student_id", "question"].includes(String(r.kind)) && Number.isInteger(r.page_number) && Number(r.page_number) > 0 && nums.every((n) => typeof n === "number" && n >= 0 && n <= 1) && Number(r.width) > 0 && Number(r.height) > 0 && Number(r.x) + Number(r.width) <= 1 && Number(r.y) + Number(r.height) <= 1 && (r.kind !== "question" || (typeof r.assignment_question_id === "string" && UUID.test(r.assignment_question_id)));
}

export async function handleReplaceScanRegions(request: Request, deliveryId: string): Promise<Response> {
  const ctx = await teacherContext(request, "grading-scan-regions"); if (ctx.response) return ctx.response;
  const body = await readJson(request) as { regions?: unknown } | null;
  if (!body || !Array.isArray(body.regions) || body.regions.length > 200 || !body.regions.every(validRegion)) return errorResponse("VALIDATION_FAILED", "Invalid scan regions.", 400, ctx.requestId, ctx.rate);
  const db = createServiceSupabaseClient(); const delivery = await db.from("assignment_deliveries").select("assignment_id, teacher_id").eq("id", deliveryId).maybeSingle();
  if (!delivery.data) return errorResponse("ASSIGNMENT_NOT_FOUND", "Delivery not found.", 404, ctx.requestId, ctx.rate);
  if (delivery.data.teacher_id !== ctx.auth.teacherId) return errorResponse("FORBIDDEN", "Teacher access required.", 403, ctx.requestId, ctx.rate);
  const result = await db.rpc("teacher_replace_scan_regions", { p_teacher_id: ctx.auth.teacherId, p_assignment_id: delivery.data.assignment_id, p_regions: body.regions });
  if (result.error) return errorResponse(result.error.code === "42501" ? "FORBIDDEN" : "INTERNAL_ERROR", "Scan regions could not be saved.", result.error.code === "42501" ? 403 : 500, ctx.requestId, ctx.rate);
  return jsonResponse({ regions: result.data }, 200, ctx.requestId, ctx.rate);
}

export async function handleReadScanSplit(request: Request, splitId: string): Promise<Response> {
  const ctx = await teacherContext(request, "grading-scan-read"); if (ctx.response) return ctx.response;
  const db = createServiceSupabaseClient(); const split = await db.from("grading_scan_batch_splits").select("storage_path, grading_scan_batches!inner(teacher_id)").eq("id", splitId).maybeSingle();
  const batch = split.data?.grading_scan_batches as unknown as { teacher_id: string } | null;
  if (!split.data || batch?.teacher_id !== ctx.auth.teacherId) return errorResponse("ASSIGNMENT_NOT_FOUND", "Scan split not found.", 404, ctx.requestId, ctx.rate);
  const signed = await db.storage.from(BUCKET).createSignedUrl(split.data.storage_path, 120);
  if (signed.error || !signed.data?.signedUrl) return errorResponse("STORAGE_READ_URL_FAILED", "Scan split could not be opened.", 500, ctx.requestId, ctx.rate);
  return jsonResponse({ signed_url: signed.data.signedUrl }, 200, ctx.requestId, ctx.rate);
}

export type ScanWorkspace = {
  delivery_id: string; assignment_id: string; title: string;
  students: Array<{ id: string; name: string }>;
  questions: Array<{ id: string; number: string }>;
  regions: Region[];
  batches: Array<{ id: string; page_count: number; pages_per_student: number; created_at: string; source_url: string }>;
  matches: Array<{ student_id: string; student_name: string; page_start: number; page_end: number }>;
};

export async function loadScanWorkspace(deliveryId: string, teacherId: string): Promise<ScanWorkspace | null> {
  const db = createServiceSupabaseClient();
  const delivery = await db.from("assignment_deliveries").select("id, assignment_id, teacher_id").eq("id", deliveryId).maybeSingle();
  if (!delivery.data || delivery.data.teacher_id !== teacherId) return null;
  const [assignment, questions, submissions, regions, batches] = await Promise.all([
    db.from("assignments").select("title").eq("id", delivery.data.assignment_id).single(),
    db.from("assignment_questions").select("id, question_number").eq("assignment_id", delivery.data.assignment_id).eq("is_selected", true).order("display_order"),
    db.from("submissions").select("student_id").eq("assignment_delivery_id", deliveryId),
    db.from("assignment_scan_regions").select("kind, assignment_question_id, page_number, x, y, width, height").eq("assignment_id", delivery.data.assignment_id),
    db.from("grading_scan_batches").select("id, source_storage_path, page_count, pages_per_student, created_at").eq("assignment_delivery_id", deliveryId).order("created_at", { ascending: false }),
  ]);
  if (assignment.error || questions.error || submissions.error || regions.error || batches.error) throw assignment.error ?? questions.error ?? submissions.error ?? regions.error ?? batches.error;
  const ids = (submissions.data ?? []).map((item) => item.student_id); const students = ids.length ? await db.from("students").select("id, full_name").in("id", ids) : { data: [], error: null };
  if (students.error) throw students.error;
  const latest = batches.data?.[0];
  const signed = latest ? await db.storage.from(BUCKET).createSignedUrl(latest.source_storage_path, 600) : { data: null, error: null };
  const splitRows = latest
    ? await db.from("grading_scan_batch_splits").select("student_id, page_start, page_end").eq("scan_batch_id", latest.id).order("page_start")
    : { data: [], error: null };
  if (splitRows.error) throw splitRows.error;
  const studentNames = new Map((students.data ?? []).map((item) => [item.id, item.full_name ?? "Unknown student"]));
  return {
    delivery_id: deliveryId, assignment_id: delivery.data.assignment_id, title: assignment.data.title,
    students: (students.data ?? []).map((item) => ({ id: item.id, name: item.full_name ?? "Unknown student" })).sort((a, b) => a.name.localeCompare(b.name)),
    questions: (questions.data ?? []).map((item) => ({ id: item.id, number: String(item.question_number) })),
    regions: (regions.data ?? []) as Region[],
    batches: (batches.data ?? []).map(({ source_storage_path: _path, ...batch }) => ({ ...batch, source_url: batch.id === latest?.id ? signed.data?.signedUrl ?? "" : "" })),
    matches: (splitRows.data ?? []).map((item) => ({ ...item, student_name: studentNames.get(item.student_id) ?? "Unknown student" })),
  };
}
