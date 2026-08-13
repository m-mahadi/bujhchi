import {
  handleGetPlatformSettings,
  handleSetPlatformSettings,
} from "../../../../../lib/admin/platform-settings";

export async function GET(request: Request): Promise<Response> {
  return handleGetPlatformSettings(request);
}

export async function POST(request: Request): Promise<Response> {
  return handleSetPlatformSettings(request);
}
