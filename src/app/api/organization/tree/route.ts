// GET /api/organization/tree?tree=binary|sponsorship&repDid=&maxDepth=
// The signed-in rep's subtree (or a downline member's) from last night's sync, with binary legs.
// See src/server/bff/loaders/tree.ts.
//
//   200 { tree, top, members: [{ repDid, parentRepDid, depth, leg, firstName, lastName, rankTypeId, status, joinDate }], asOf }
//   400 bad tree or maxDepth · 403 no session, or repDid outside the downline · 503 no DATABASE_URL · 502 ByDesign down

import { BffError, errorResponse } from "@kwikit/bff-core";
import { getSession } from "@/lib/auth";
import { db } from "@/server/db";
import { loadTree } from "@/server/bff/loaders/tree";
import { requestScope } from "@/server/scope";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return errorResponse(new BffError("FORBIDDEN"));
  const params = new URL(req.url).searchParams;
  try {
    const page = await loadTree({ db: db(), scope: requestScope(session) }, { tree: params.get("tree"), repDid: params.get("repDid"), maxDepth: params.get("maxDepth") });
    return Response.json(page, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
