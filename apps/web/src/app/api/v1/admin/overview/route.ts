import { handleAdminOverview } from "../../../../../lib/admin/mobile-reads";

export async function GET(request: Request): Promise<Response> {
  return handleAdminOverview(request);
}
