import { handleReopenSubmission } from "../../../../../../lib/submissions/reopen";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  const { id } = await context.params;
  return handleReopenSubmission(request, id);
}
