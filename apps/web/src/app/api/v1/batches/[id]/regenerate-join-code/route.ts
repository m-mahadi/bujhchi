import { handleRegenerateJoinCode } from "../../../../../../lib/classrooms/batches";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  const { id } = await context.params;
  return handleRegenerateJoinCode(request, id);
}
