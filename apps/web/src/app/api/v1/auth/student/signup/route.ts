import { handleSignup } from "../../../../../../lib/auth/signup";

export async function POST(request: Request): Promise<Response> {
  return handleSignup(request, "student");
}
