import { NextResponse, type NextRequest } from "next/server";
import { log } from "@kwikit/bff-core";
import { OidcError, startLogin, transactionCookie } from "@kwikit/oidc-session";
import { loadAuth, loginErrorUrl, noStore, redirectUriFor, setCookies } from "../shared";

export const dynamic = "force-dynamic";

// GET /api/auth/login?return_to=/orders — sets the transaction cookie and sends the rep to the IdP.
// Always interactive; silent SSO is /api/auth/silent.
export async function GET(req: NextRequest) {
  const auth = loadAuth();
  if (!auth) return noStore(NextResponse.redirect(loginErrorUrl(req.nextUrl.origin, "config")));

  try {
    const { url, transaction } = await startLogin(auth.config, redirectUriFor(auth.config, req), req.nextUrl.searchParams.get("return_to"));
    return noStore(setCookies(NextResponse.redirect(url), [transactionCookie(auth.settings, transaction)]));
  } catch (err) {
    const code = err instanceof OidcError ? err.code : "provider";
    log("error", "auth.login_start_failed", { code, ...(err instanceof OidcError ? err.detail : {}) });
    return noStore(NextResponse.redirect(loginErrorUrl(req.nextUrl.origin, code)));
  }
}
