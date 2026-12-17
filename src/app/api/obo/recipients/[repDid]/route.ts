// GET /api/obo/recipients/:repDid — after the rep picks someone: one store link per saved address.
// The payer is always the session; :repDid is untrusted and checked against the payer's downline,
// OBO_TREE_RULE (NEWU: personally sponsored only, sponsor from BD01) and the rep status rule
// (REP_BLOCKED_STATUSES). The store is the recipient's market's (OBO_STORE_URL with {market}).
//
// Wallets come from NetFi by RepDID (both reps). Not wired yet: the recipient's Shopify customer and
// saved addresses, so each recipient gets one link with ByDesign's name and no checkout prefill.

import { BffError, errorResponse, log } from "@kwikit/bff-core";
import { recipientOptions } from "@kwikit/obo";
import { getSession } from "@/lib/auth";
import { newuMemberMarket, newuOboConfig, newuOboDownline } from "@/server/bff/obo";
import { blockedRepStatuses } from "@/server/bff/bydesign/repFacts";
import { requestScope } from "@/server/scope";
import { netFiWallet } from "@/server/bff/wallet";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ repDid: string }> }) {
  const session = await getSession();
  if (!session) return errorResponse(new BffError("FORBIDDEN"));
  const { repDid } = await params;
  try {
    const { self } = requestScope(session);
    const wallet = netFiWallet();
    // The payer's wallet is only for NetFi's obo_wallet_id param: best effort, looked up alongside the downline check.
    const payerWallet = wallet
      ? wallet.walletUuidForRep(self).catch((err) => {
          log("warn", "obo.payer_wallet_lookup_failed", { code: err instanceof BffError ? err.code : "INTERNAL" });
          return null;
        })
      : Promise.resolve(null);
    const result = await recipientOptions(
      {
        downline: newuOboDownline(),
        config: newuOboConfig(),
        blockedStatuses: blockedRepStatuses(),
        marketOf: newuMemberMarket,
        // Runs only for a recipient already in the downline. A failure is logged and leaves the wallet out.
        lookupRecipient: wallet ? async (member) => ({ walletUuid: await wallet.walletUuidForRep(member.repDid) }) : undefined,
      },
      { repDid: self, walletUuid: await payerWallet },
      repDid,
    );
    if (result.status === "forbidden") return errorResponse(new BffError("FORBIDDEN"));
    const { status: _status, ...body } = result;
    return Response.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (!(err instanceof BffError && err.code === "NOT_CONFIGURED")) log("error", "obo.recipients_failed", { code: err instanceof BffError ? err.code : "INTERNAL" });
    return errorResponse(err);
  }
}
