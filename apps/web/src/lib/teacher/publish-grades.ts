import { errorResponse, getClientIp, jsonResponse, requestContext } from "../api/http";
import { checkRateLimit } from "../api/rate-limit";
import { requireBearerTeacherSession } from "../api/require-bearer-session";
import { createServiceSupabaseClient } from "../api/supabase";
import { loadDeliveryFullResults, type FullResultsData } from "./full-results";

const WINDOW_MS = 60_000;

async function teacherContext(request: Request) {
  const { requestId } = requestContext(request);
  const rate = checkRateLimit("publish-grades", getClientIp(request), 30, WINDOW_MS);
  if (!rate.allowed) return { response: errorResponse("RATE_LIMIT_EXCEEDED", "Too many grade requests.", 429, requestId, rate), requestId, rate };
  const auth = await requireBearerTeacherSession(request);
  if (!auth.ok) return { response: errorResponse(auth.reason === "forbidden" ? "FORBIDDEN" : "UNAUTHORIZED", "Teacher access required.", auth.reason === "forbidden" ? 403 : 401, requestId, rate), requestId, rate };
  return { auth, requestId, rate };
}

export async function handlePublishGrades(request: Request, deliveryId: string): Promise<Response> {
  const ctx = await teacherContext(request);
  if (ctx.response) return ctx.response;
  const result = await createServiceSupabaseClient().rpc("teacher_publish_manual_grades", {
    p_teacher_id: ctx.auth.teacherId,
    p_delivery_id: deliveryId,
  });
  if (result.error?.code === "P0002") return errorResponse("DELIVERY_NOT_FOUND", "Delivery not found.", 404, ctx.requestId, ctx.rate);
  if (result.error?.code === "P5201") return errorResponse("GRADING_INCOMPLETE", "Grade every answer before publishing.", 409, ctx.requestId, ctx.rate);
  if (result.error?.code === "22023") return errorResponse("WRONG_GRADING_MODE", "This delivery does not use teacher-published grading.", 409, ctx.requestId, ctx.rate);
  if (result.error?.code === "42501") return errorResponse("FORBIDDEN", "Teacher access required.", 403, ctx.requestId, ctx.rate);
  if (result.error) return errorResponse("INTERNAL_ERROR", "Grades could not be published.", 500, ctx.requestId, ctx.rate);
  return jsonResponse(result.data[0], 200, ctx.requestId, ctx.rate);
}

function csvCell(value: string | number | null): string {
  const text = value == null ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function gradeResultsCsv(data: FullResultsData): string {
  const lines = [
    ["Student", ...data.columns.map((column) => `Q${column.question_number}`), "Total", "Percent", "Status"],
    ...data.rows.map((row) => [
      row.student_name,
      ...row.cells.map((cell) => cell.kind === "graded" ? cell.awarded : cell.kind === "blank" ? "BLK" : cell.kind === "unreadable" ? "UR" : cell.kind === "failed" ? "ERR" : ""),
      row.total_awarded,
      row.percent == null ? null : `${row.percent}%`,
      row.submission_status,
    ]),
  ];
  return `\uFEFF${lines.map((line) => line.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

export async function handleGradesCsv(request: Request, deliveryId: string): Promise<Response> {
  const ctx = await teacherContext(request);
  if (ctx.response) return ctx.response;
  const result = await loadDeliveryFullResults(deliveryId, ctx.auth.teacherId);
  if (result.status === "not_found") return errorResponse("DELIVERY_NOT_FOUND", "Delivery not found.", 404, ctx.requestId, ctx.rate);
  if (result.status === "forbidden") return errorResponse("FORBIDDEN", "Teacher access required.", 403, ctx.requestId, ctx.rate);
  return new Response(gradeResultsCsv(result.data), {
    status: 200,
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="delivery-${deliveryId}-grades.csv"`,
      "cache-control": "private, no-store",
    },
  });
}
