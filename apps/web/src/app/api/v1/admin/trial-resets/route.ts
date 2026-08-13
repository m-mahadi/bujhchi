import { handleCreateTrialReset } from "../../../../../lib/admin/trial-resets";

export async function POST(request: Request): Promise<Response> {
  return handleCreateTrialReset(request);
}
