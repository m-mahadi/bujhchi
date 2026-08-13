import { handleGradesCsv } from "../../../../../../../lib/teacher/publish-grades";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleGradesCsv(request, (await params).id);
}
