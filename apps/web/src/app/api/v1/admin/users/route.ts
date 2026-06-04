import { handleCreateAdminUser } from "../../../../../lib/admin/users";

export async function POST(request: Request): Promise<Response> {
  return handleCreateAdminUser(request);
}
