import { handleSetFeatureFlag } from "../../../../../lib/admin/feature-flags";

export async function POST(request: Request): Promise<Response> {
  return handleSetFeatureFlag(request);
}
