import { handleDeliverAssignment } from "../../../../../../lib/assignments/deliver";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  const { id } = await context.params;
  return handleDeliverAssignment(request, id);
}
