import { handleConfirmQuestions } from "../../../../../../lib/assignments/confirm-questions";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  const { id } = await context.params;
  return handleConfirmQuestions(request, id);
}
