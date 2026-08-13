import { renameGroup } from "../../../../../lib/teacher/ai-assist";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return renameGroup(request, (await params).id);
}
