import { handleStudentDeliveryDetail } from "../../../../../../lib/student/student-deliveries-handler";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  const { id } = await context.params;
  return handleStudentDeliveryDetail(request, id);
}
