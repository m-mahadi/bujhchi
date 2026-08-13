import { handleCreateOrder } from "../../../../../lib/payments/create-order";

export async function POST(request: Request): Promise<Response> {
  return handleCreateOrder(request);
}
