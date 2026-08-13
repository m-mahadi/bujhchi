import { handleUpdateTeacherDeliveryDeadline } from "../../../../../../../lib/teacher/mobile-handler";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  return handleUpdateTeacherDeliveryDeadline(request, id);
}
