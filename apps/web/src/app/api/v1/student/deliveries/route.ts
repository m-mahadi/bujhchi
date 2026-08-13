import { handleStudentDeliveriesList } from "../../../../../lib/student/student-deliveries-handler";

export async function GET(request: Request): Promise<Response> {
  return handleStudentDeliveriesList(request);
}
