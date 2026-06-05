import { handleFinalizeAnswerUpload } from "../../../../../../../../../lib/self-practice/answers";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; answerUploadId: string }> },
): Promise<Response> {
  const { id, answerUploadId } = await context.params;
  return handleFinalizeAnswerUpload(request, id, answerUploadId);
}
