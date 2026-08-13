import { handleTeacherQuestionBankPdf } from "../../../../../../../../lib/teacher/question-bank-mobile";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  const { id } = await context.params;
  return handleTeacherQuestionBankPdf(request, id);
}
