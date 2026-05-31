import { handleCreateBatch } from "../../../../lib/classrooms/batches";

export async function POST(request: Request): Promise<Response> {
  return handleCreateBatch(request);
}
