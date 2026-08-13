import { handleTeacherResults } from "../../../../../../../lib/teacher/mobile-handler";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  return handleTeacherResults(request, id);
}
