import { handleJoinBatch } from "../../../../../lib/classrooms/enrollments";

export async function POST(request: Request): Promise<Response> {
  return handleJoinBatch(request);
}
