import { handleStartSetup } from "../../../../../../../lib/self-practice/sessions";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params;
  return handleStartSetup(request, id);
}
