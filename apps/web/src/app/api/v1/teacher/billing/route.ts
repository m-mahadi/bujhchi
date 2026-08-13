import { handleTeacherBilling } from "../../../../../lib/teacher/mobile-handler";

export async function GET(request: Request): Promise<Response> {
  return handleTeacherBilling(request);
}
