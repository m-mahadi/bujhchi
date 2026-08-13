import { handleCreateRefund } from "../../../../../lib/admin/refunds";

export async function POST(request: Request): Promise<Response> {
  return handleCreateRefund(request);
}
