import { handleAdminStudentLookup } from "../../../../../lib/admin/mobile-reads";

export async function GET(request: Request): Promise<Response> {
  return handleAdminStudentLookup(request);
}
