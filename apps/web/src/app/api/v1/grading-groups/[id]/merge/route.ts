import { mergeGroups } from "../../../../../../lib/teacher/ai-assist";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return mergeGroups(request, (await params).id);
}
