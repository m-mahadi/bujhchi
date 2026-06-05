import { handleShareSession } from "../../../../../../../lib/self-practice/sharing";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params;
  return handleShareSession(request, id);
}
