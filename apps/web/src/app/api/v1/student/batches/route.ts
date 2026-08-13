import { handleStudentBatchesList } from "../../../../../lib/student/student-batches-handler";

export async function GET(request: Request): Promise<Response> {
  return handleStudentBatchesList(request);
}
