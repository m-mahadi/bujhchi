import { handleCreatePaperPackGrant } from "../../../../../lib/admin/paper-pack-grants";

export async function POST(request: Request): Promise<Response> {
  return handleCreatePaperPackGrant(request);
}
