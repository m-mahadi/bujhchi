import { handleCreatePlanGrant } from "../../../../../lib/admin/plan-grants";

export async function POST(request: Request): Promise<Response> {
  return handleCreatePlanGrant(request);
}
