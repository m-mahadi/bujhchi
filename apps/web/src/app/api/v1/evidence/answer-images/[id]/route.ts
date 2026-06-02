import { handleAnswerImageEvidence } from "../../../../../../lib/evidence/handler";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  const { id } = await context.params;
  return handleAnswerImageEvidence(request, id);
}
