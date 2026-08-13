import { handleStudentQuestionPdf } from "../../../../../../lib/student/question-pdf-handler";

type RouteContext = { params: Promise<{ answerId: string }> };

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  const { answerId } = await context.params;
  return handleStudentQuestionPdf(request, answerId);
}
