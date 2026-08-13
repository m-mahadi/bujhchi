import {
  handleArchiveTeacherBatch,
  handleTeacherBatchDetail,
} from "../../../../../../lib/teacher/mobile-handler";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  return handleTeacherBatchDetail(request, id);
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  return handleArchiveTeacherBatch(request, id);
}
