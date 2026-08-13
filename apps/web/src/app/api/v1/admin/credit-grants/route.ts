import { handleCreateCreditGrant } from "../../../../../lib/admin/credit-grants";

export async function POST(request: Request): Promise<Response> {
  return handleCreateCreditGrant(request);
}
