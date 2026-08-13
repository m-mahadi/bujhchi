import { openRegradeRequest } from "../../../../../../lib/teacher/regrade-requests";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return openRegradeRequest(request, (await params).id);
}
