import { handleGetResults } from "../../../../../../../lib/self-practice/answers";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params;
  return handleGetResults(request, id);
}
