import { handleCreateCheckoutSession } from "../../../../../../../lib/payments/checkout";

type RouteContext = { params: Promise<{ order_id: string }> };

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  const { order_id } = await context.params;
  return handleCreateCheckoutSession(request, order_id);
}
