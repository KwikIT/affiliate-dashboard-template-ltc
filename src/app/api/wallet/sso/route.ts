// GET /api/wallet/sso — "My wallet": signs the rep in to their wallet portal (AVA's GET /wallet/sso).
// The wallet is found from the session only (RepDID, plus its email for gateways keyed by email), then
// a fresh single-use sign-in link is minted and the browser is redirected to it. That link is a
// credential: it's never cached, logged (the service logs a redacted form) or shown. Failures get a
// small page instead of JSON, since this is opened in a tab. See packages/wallet/SKILL.md.

import { NextResponse, type NextRequest } from "next/server";
import { BffError, log } from "@kwikit/bff-core";
import { getSession } from "@/lib/auth";
import { walletService } from "@/server/bff/wallet";
import { requestScope } from "@/server/scope";

export const dynamic = "force-dynamic";

const NOT_CONFIGURED = ["Your wallet isn't set up yet", "The wallet connection isn't configured. Please contact support."] as const;

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    const login = new URL("/login", req.nextUrl.origin);
    login.searchParams.set("next", "/api/wallet/sso");
    return noStore(NextResponse.redirect(login));
  }

  // The wallet belongs to the session's rep, through rep-scope's resolver: a placeholder RepDID opens nothing.
  let repDid: string;
  try {
    repDid = requestScope(session).self;
  } catch {
    return page(403, "No wallet for this account", "Your account has no valid rep ID yet. Please contact support.");
  }

  let wallet;
  try {
    wallet = walletService();
  } catch (err) {
    log("error", "wallet.sso", { repDid, outcome: "error", code: err instanceof BffError ? err.code : "INTERNAL" });
    return page(503, ...NOT_CONFIGURED);
  }

  // Logs its own wallet.sso line (outcome, timing, redacted link) and never throws on upstream errors.
  const result = await wallet.sso({ repDid, email: session.email });
  switch (result.outcome) {
    case "redirect":
      return noStore(NextResponse.redirect(result.url, 302));
    case "no_wallet":
      return page(404, "No wallet found", "We couldn't find a wallet for your account. Please contact support.");
    case "not_configured":
      return page(503, ...NOT_CONFIGURED);
    case "error":
      return result.code === "NOT_CONFIGURED"
        ? page(503, ...NOT_CONFIGURED)
        : page(502, "Wallet is unavailable", "We couldn't open your wallet right now. Please try again in a few minutes.");
  }
}

function noStore(res: NextResponse): NextResponse {
  res.headers.set("cache-control", "no-store");
  return res;
}

function page(status: number, title: string, body: string): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
<style>body{font-family:system-ui,sans-serif;background:#f6f7f9;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;padding:16px}
.card{background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:40px 48px;max-width:420px;text-align:center}
h1{font-size:20px;margin:0 0 8px}p{color:#6b7280;font-size:14px;line-height:1.5;margin:0 0 20px}
a{display:inline-block;background:#1f3a52;color:#fff;text-decoration:none;padding:10px 20px;border-radius:10px;font-size:14px;font-weight:600}</style></head>
<body><div class="card"><h1>${title}</h1><p>${body}</p><a href="/dashboard">Back to dashboard</a></div></body></html>`;
  return new Response(html, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}
