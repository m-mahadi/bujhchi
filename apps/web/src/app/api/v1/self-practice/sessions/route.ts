import { handleCreateSession } from "../../../../../lib/self-practice/sessions";

export async function POST(request: Request): Promise<Response> {
  return handleCreateSession(request);
}
