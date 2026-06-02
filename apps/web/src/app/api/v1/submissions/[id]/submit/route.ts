import { handleSubmitSubmission } from "../../../../../../lib/submissions/submit";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  const { id } = await context.params;
  return handleSubmitSubmission(request, id);
}
