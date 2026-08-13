import { listRegradeRequestsEndpoint } from "../../../../../../../lib/teacher/regrade-requests";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return listRegradeRequestsEndpoint(request, (await params).id);
}
