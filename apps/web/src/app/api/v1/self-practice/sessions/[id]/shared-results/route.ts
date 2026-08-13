import { handleSharedResults } from "../../../../../../../lib/self-practice/sharing";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params;
  return handleSharedResults(request, id);
}
