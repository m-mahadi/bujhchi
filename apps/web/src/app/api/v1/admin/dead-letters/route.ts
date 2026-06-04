import { handleListDeadLetters } from "../../../../../lib/admin/dead-letters";

export async function GET(request: Request): Promise<Response> {
  return handleListDeadLetters(request);
}
