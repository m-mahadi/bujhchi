import { confirmSuggestion } from "../../../../../../../lib/teacher/ai-assist";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return confirmSuggestion(request, (await params).id);
}
