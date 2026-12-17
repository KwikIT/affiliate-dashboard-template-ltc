// GET /api/orders/personal (API27)
// The signed-in rep's own orders, live from Shopify. See the integrate-shopify-admin skill.

import { BffError, errorResponse } from "@kwikit/bff-core";
import { getSession } from "@/lib/auth";
import { loadPersonalOrders } from "@/server/bff/loaders/personalOrders";
import { repName } from "@/server/bff/loaders/rep";
import { requestScope } from "@/server/scope";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) return errorResponse(new BffError("FORBIDDEN"));
  try {
    const result = await loadPersonalOrders({ repId: requestScope(session).self, email: session.email, name: repName(session) });
    return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
