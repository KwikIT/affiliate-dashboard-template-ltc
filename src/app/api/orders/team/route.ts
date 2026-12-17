// GET /api/orders/team?repDid=&store=&cursor=&limit=
// Shopify orders of the signed-in rep's downline (rep-scope), newest first, from the local copy. No totals and
// no currency conversion: each order in its own store's currency. See src/server/bff/loaders/teamOrders.ts.
//
//   200 { orders, nextCursor }
//   400 bad cursor · 403 no session, or repDid outside the downline · 503 no DATABASE_URL · 502 ByDesign down

import { BffError, errorResponse } from "@kwikit/bff-core";
import { getSession } from "@/lib/auth";
import { db } from "@/server/db";
import { oboGenealogy } from "@/server/bff/obo";
import { loadTeamOrders } from "@/server/bff/loaders/teamOrders";
import { requestScope } from "@/server/scope";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return errorResponse(new BffError("FORBIDDEN"));
  const params = new URL(req.url).searchParams;
  try {
    const scope = requestScope(session);
    const page = await loadTeamOrders(
      {
        db: db(),
        scope,
        // Same cached genealogy call rep-scope already made for the downline.
        names: async () => new Map((await oboGenealogy().loadDownline(scope.self)).map((m) => [m.repDid, [m.firstName, m.lastName].filter(Boolean).join(" ")])),
      },
      { repDid: params.get("repDid"), shopDomain: params.get("store"), cursor: params.get("cursor"), limit: Number(params.get("limit") ?? 50) },
    );
    return Response.json(page, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
