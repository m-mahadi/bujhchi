import { handleMaterialReadUrls } from "../../../../../../lib/assignments/material-read-urls-handler";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  const { id } = await context.params;
  return handleMaterialReadUrls(request, id);
}
