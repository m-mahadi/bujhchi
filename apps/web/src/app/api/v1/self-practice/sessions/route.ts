import { handleCreateSession, handleListSessions } from "../../../../../lib/self-practice/sessions";

export async function POST(request: Request): Promise<Response> {
  return handleCreateSession(request);
}

export async function GET(request: Request): Promise<Response> {
  return handleListSessions(request);
}
