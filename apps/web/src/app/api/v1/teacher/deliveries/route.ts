import { handleTeacherDeliveries } from "../../../../../lib/teacher/mobile-handler";

export async function GET(request: Request): Promise<Response> {
  return handleTeacherDeliveries(request);
}
