import { handleArchiveTeacherDelivery } from "../../../../../../lib/teacher/mobile-handler";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  return handleArchiveTeacherDelivery(request, id);
}
