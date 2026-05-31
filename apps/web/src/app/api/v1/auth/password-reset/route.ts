import { handlePasswordReset } from "../../../../../lib/auth/password-reset";

export async function POST(request: Request): Promise<Response> {
  return handlePasswordReset(request);
}
