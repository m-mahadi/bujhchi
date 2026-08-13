import { handleAdminStepUp } from "../../../../../lib/admin/step-up";

export async function POST(request: Request): Promise<Response> {
  return handleAdminStepUp(request);
}
