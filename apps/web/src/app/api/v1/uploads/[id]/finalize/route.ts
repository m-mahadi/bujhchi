import { handleFinalizeUpload } from "../../../../../../lib/uploads/finalize";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  const { id } = await context.params;
  return handleFinalizeUpload(request, id);
}
