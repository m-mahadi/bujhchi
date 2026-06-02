import { handleInitiateUpload } from "../../../../../lib/uploads/initiate";

export async function POST(request: Request): Promise<Response> {
  return handleInitiateUpload(request);
}
