import { NextResponse, type NextRequest } from "next/server";
import { log } from "@kwikit/bff-core";
import { DEFAULT_RETURN_TO, devSessionsAllowed, readSession, safeReturnTo, silentGuardCookie, startLogin, transactionCookie } from "@kwikit/oidc-session";
import { loadAuth, loginPageUrl, noStore, redirectUriFor, setCookies } from "../shared";

export const dynamic = "force-dynamic";

// GET /api/auth/silent?return_to=/orders — silent SSO: tries prompt=none, so a rep already signed in to
// the IdP lands on the page without clicking. middleware.ts sends anonymous page views here when
// OIDC_SILENT_SSO=1. Never shows an error: anything that can't sign in silently ends on the login page.
export async function GET(req: NextRequest) {
  const returnTo = safeReturnTo(req.nextUrl.searchParams.get("return_to")) ?? DEFAULT_RETURN_TO;
  const loginPage = noStore(NextResponse.redirect(loginPageUrl(req.nextUrl.origin, returnTo)));
  const auth = loadAuth();
  if (!auth) return loginPage;

  const { settings } = auth;
  if (await readSession(settings, req.cookies.get(settings.cookies.session)?.value, { allowDev: devSessionsAllowed() })) {
    return noStore(NextResponse.redirect(new URL(returnTo, req.nextUrl.origin)));
  }
  // A recent silent attempt failed: don't bounce to the IdP again.
  if (req.cookies.has(settings.cookies.silentGuard)) return loginPage;

  try {
    const { url, transaction } = await startLogin(auth.config, redirectUriFor(auth.config, req), returnTo, { silent: true });
    return noStore(setCookies(NextResponse.redirect(url), [transactionCookie(settings, transaction)]));
  } catch (err) {
    log("warn", "auth.silent_start_failed", { cause: err instanceof Error ? err.name : "unknown" });
    return setCookies(loginPage, [silentGuardCookie(settings)]);
  }
}
