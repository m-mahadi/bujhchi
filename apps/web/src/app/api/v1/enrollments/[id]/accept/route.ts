import { handleAcceptEnrollment } from "../../../../../../lib/classrooms/enrollments";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  const { id } = await context.params;
  return handleAcceptEnrollment(request, id);
}
