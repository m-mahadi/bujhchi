import { handleInitiateAnswerUpload } from "../../../../../../../../lib/self-practice/answers";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params;
  return handleInitiateAnswerUpload(request, id);
}
