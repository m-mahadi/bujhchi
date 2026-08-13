import { handleRubricMark } from "../../../../../../lib/teacher/manual-grading";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleRubricMark(request, (await params).id);
}

