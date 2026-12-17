// GET /api/subscriptions/team?repDid=&startDate=&endDate=
// Reps in the downline with active subscriptions, and ByDesign's totals (ByDesign ActiveSubscriptions, binary
// tree), live. repDid: the signed-in rep by default, or someone in their downline.
// See src/server/bff/loaders/bydesignSubscriptions.ts.
//
//   200 { repDid, window, totalActiveSubscriptions, totalUniqueActiveMembers, totalQV, totalCV, startDate, endDate,
//         treeType, representatives: [{ repDid, repName, lastOrderDate, activeSubscriptionCount, totalQV, totalCV,
//         billCountry, binaryLeg }] }
//   400 bad dates · 403 no session, or repDid outside the downline · 503 ByDesign not configured · 502 ByDesign down

import { BffError, errorResponse } from "@kwikit/bff-core";
import { getSession } from "@/lib/auth";
import { byDesignClient } from "@/server/bff/bydesign/client";
import { loadTeamSubscriptions } from "@/server/bff/loaders/bydesignSubscriptions";
import { requestScope } from "@/server/scope";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return errorResponse(new BffError("FORBIDDEN"));
  const params = new URL(req.url).searchParams;
  try {
    const page = await loadTeamSubscriptions(
      { bd: byDesignClient(), scope: requestScope(session) },
      { repDid: params.get("repDid"), startDate: params.get("startDate"), endDate: params.get("endDate") },
    );
    return Response.json(page, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
