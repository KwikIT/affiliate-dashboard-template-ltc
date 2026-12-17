// GET /api/obo/search?q=… — the OBO picker's list: the signed-in rep's ByDesign downline, filtered
// by name, email or RepDID. Only the downline: unlike AVA, there's no fallback to attributed
// customers or a local sponsor tree, so a ByDesign failure is an error, not a different list.

import type { NextRequest } from "next/server";
import { BffError, errorResponse, log } from "@kwikit/bff-core";
import { getSession } from "@/lib/auth";
import { oboGenealogy } from "@/server/bff/obo";
import { requestScope } from "@/server/scope";

export const dynamic = "force-dynamic";

const MAX_RESULTS = 50;

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return errorResponse(new BffError("FORBIDDEN"));
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 128);
  try {
    const members = await oboGenealogy().searchDownline(requestScope(session).self, q);
    const body = members.slice(0, MAX_RESULTS).map(({ repDid, firstName, lastName, email }) => ({ repDid, firstName, lastName, email }));
    return Response.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (!(err instanceof BffError && err.code === "NOT_CONFIGURED")) log("error", "obo.search_failed", { code: err instanceof BffError ? err.code : "INTERNAL" });
    return errorResponse(err);
  }
}
