import { handleUploadMaterial } from "../../../../../../lib/assignments/assignments";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params;
  return handleUploadMaterial(request, id);
}
