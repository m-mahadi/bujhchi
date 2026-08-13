import { handlePublishGrades } from "../../../../../../../lib/teacher/publish-grades";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handlePublishGrades(request, (await params).id);
}
