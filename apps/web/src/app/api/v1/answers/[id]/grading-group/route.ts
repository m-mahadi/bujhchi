import { ungroupAnswer } from "../../../../../../lib/teacher/ai-assist";

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return ungroupAnswer(request, (await params).id);
}
