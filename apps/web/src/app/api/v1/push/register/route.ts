import { handleRegisterPushToken } from "../../../../../lib/push/register";

export async function POST(request: Request): Promise<Response> {
  return handleRegisterPushToken(request);
}
