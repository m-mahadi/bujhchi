import { handleCreateAssignment } from "../../../../lib/assignments/assignments";

export async function POST(request: Request): Promise<Response> {
  return handleCreateAssignment(request);
}
