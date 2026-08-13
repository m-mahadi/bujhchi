import { handleCreateRubricItem } from "../../../../../../lib/teacher/manual-grading";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleCreateRubricItem(request, (await params).id);
}

