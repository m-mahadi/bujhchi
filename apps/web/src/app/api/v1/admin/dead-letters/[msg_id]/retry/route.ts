import { handleRetryDeadLetter } from "../../../../../../../lib/admin/dead-letter-actions";

type RouteContext = { params: Promise<{ msg_id: string }> };

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  const { msg_id } = await context.params;
  return handleRetryDeadLetter(request, msg_id);
}
