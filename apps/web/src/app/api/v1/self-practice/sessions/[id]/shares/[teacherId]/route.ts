import { handleRevokeShare } from "../../../../../../../../lib/self-practice/sharing";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string; teacherId: string }> },
): Promise<Response> {
  const { id, teacherId } = await context.params;
  return handleRevokeShare(request, id, teacherId);
}
