import { updateRegradeRequest } from "../../../../../../lib/teacher/regrade-requests";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return updateRegradeRequest(request, (await params).id);
}
