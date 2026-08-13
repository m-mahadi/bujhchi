import { handleSetAnswerAnnotations } from "../../../../../../lib/teacher/answer-annotations";

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleSetAnswerAnnotations(request, (await params).id);
}
