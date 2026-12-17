// POST /api/obo/enroll-link — enroll a customer on behalf of (EBO). Body:
//   { sponsorRepDid, customer: { firstName, lastName, email, phone, address: { address1, address2, district, city, province, zip, country } } }
//
// The acting rep is always the session (session-as-self: nothing here signs anyone in or out). The sponsor
// is untrusted and checked against the acting rep's ByDesign downline (rep-scope, REP_SCOPE_TREE_RULE) and
// the rep status rule (REP_BLOCKED_STATUSES, from BD01).
// The dashboard never writes to ByDesign: it only answers with the enrollment link (enrollment app or store).
//
//   200 { url, sponsorRepDid }     open url
//   400 BAD_REQUEST (+ fields)     body isn't JSON, or form errors per field ("address.province": "invalid")
//   403 FORBIDDEN                  no session, or the sponsor is blank / outside the downline / has a blocked
//                                  or unknown status (logged ebo.refused)
//   409 EMAIL_HAS_ACCOUNT          the email already has a store account: the UI says "log in instead"
//   503 NOT_CONFIGURED             ENROLLMENT_BASE_URL unset, no enrollment target for the market, or
//                                  ByDesign not configured
//   502                            ByDesign or Shopify down: never "allowed"
//
// A store-style URL carries the customer's PII: never log the body or the url.

import { BffError, errorResponse, log } from "@kwikit/bff-core";
import { enrollOnBehalf } from "@kwikit/ebo";
import { getSession } from "@/lib/auth";
import { newuEboConfig, newuEboFormatters, newuEmailHasAccount, newuSponsorStatus } from "@/server/bff/ebo";
import { requestScope } from "@/server/scope";
import { netFiWallet } from "@/server/bff/wallet";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return errorResponse(new BffError("FORBIDDEN"));

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return errorResponse(new BffError("BAD_REQUEST"));
  }
  const request = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : {};

  try {
    const config = newuEboConfig();
    if (!config) return errorResponse(new BffError("NOT_CONFIGURED", { upstream: "ebo", detail: "ENROLLMENT_BASE_URL is not set" }));

    const scope = requestScope(session);
    // The acting rep's wallet is only for NetFi's obo_wallet_id param: best effort. Unset, misconfigured or
    // down, the link is still built without it.
    let actingWalletUuid: string | null = null;
    try {
      actingWalletUuid = (await netFiWallet()?.walletUuidForRep(scope.self)) ?? null;
    } catch (err) {
      log("warn", "ebo.wallet_lookup_failed", { code: err instanceof BffError ? err.code : "INTERNAL" });
    }

    const result = await enrollOnBehalf(
      { scope, config, formatters: newuEboFormatters, actingWalletUuid, sponsorStatus: newuSponsorStatus(), emailHasAccount: newuEmailHasAccount },
      { sponsorRepDid: request.sponsorRepDid, customer: request.customer },
    );
    switch (result.status) {
      case "ok":
        return Response.json({ url: result.url, sponsorRepDid: result.sponsorRepDid }, { headers: NO_STORE });
      case "invalid": {
        const { error } = (await errorResponse(new BffError("BAD_REQUEST")).json()) as { error: unknown };
        return Response.json({ error, fields: result.errors }, { status: 400, headers: NO_STORE });
      }
      case "no_sponsor":
      case "not_in_downline":
      case "sponsor_status_blocked":
      case "sponsor_status_unknown":
        // 403, like rep-scope's assertInScope. Pending the QA call on 403 vs 404 for out-of-scope.
        return errorResponse(new BffError("FORBIDDEN"));
      case "not_configured":
        return errorResponse(new BffError("NOT_CONFIGURED", { upstream: "ebo" }));
      case "no_enrollment_for_market":
        return errorResponse(new BffError("NOT_CONFIGURED", { upstream: "ebo", detail: `no enrollment target for market ${result.market}` }));
      case "email_has_account":
        // New U's rule: one person, one account. The UI shows a "log in instead" prompt.
        return Response.json(
          { error: { code: "EMAIL_HAS_ACCOUNT", message: "This email already has an account. Ask them to log in instead.", retryable: false } },
          { status: 409, headers: NO_STORE },
        );
    }
  } catch (err) {
    if (!(err instanceof BffError && (err.code === "NOT_CONFIGURED" || err.code === "FORBIDDEN"))) {
      log("error", "ebo.enroll_link_failed", { code: err instanceof BffError ? err.code : "INTERNAL" });
    }
    return errorResponse(err);
  }
}
