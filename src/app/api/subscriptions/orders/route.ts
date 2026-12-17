// GET /api/subscriptions/orders?repDid=&startDate=&endDate=
// Orders produced by the rep's own autoship (ByDesign SubscriptionOrders), live. repDid: the signed-in rep by
// default, or someone in their downline. See src/server/bff/loaders/bydesignSubscriptions.ts.
//
//   200 { repDid, window: { startDate, endDate }, orders: [{ orderId, orderDate, qv, cv }] }
//   400 bad dates · 403 no session, or repDid outside the downline · 503 ByDesign not configured · 502 ByDesign down

import { BffError, errorResponse } from "@kwikit/bff-core";
import { getSession } from "@/lib/auth";
import { byDesignClient } from "@/server/bff/bydesign/client";
import { loadSubscriptionOrders } from "@/server/bff/loaders/bydesignSubscriptions";
import { requestScope } from "@/server/scope";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return errorResponse(new BffError("FORBIDDEN"));
  const params = new URL(req.url).searchParams;
  try {
    const page = await loadSubscriptionOrders(
      { bd: byDesignClient(), scope: requestScope(session) },
      { repDid: params.get("repDid"), startDate: params.get("startDate"), endDate: params.get("endDate") },
    );
    return Response.json(page, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
