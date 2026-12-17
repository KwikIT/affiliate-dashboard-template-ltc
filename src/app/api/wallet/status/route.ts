// GET /api/wallet/status — what the wallet UI may show: { sso, balance, walletForRep, repDidForWallet }.
// Config only, no upstream call. Signed-in reps only, so it doesn't advertise the setup publicly.

import { BffError, errorResponse } from "@kwikit/bff-core";
import { getSession } from "@/lib/auth";
import { walletService } from "@/server/bff/wallet";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await getSession())) return errorResponse(new BffError("FORBIDDEN"));
  try {
    return Response.json(walletService().status(), { headers: { "cache-control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
