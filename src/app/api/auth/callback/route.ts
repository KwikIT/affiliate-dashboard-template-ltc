import { NextResponse, type NextRequest } from "next/server";
import { log } from "@kwikit/bff-core";
import { clearSilentGuardCookie, clearTransactionCookie, completeLogin, idTokenCookie, sessionCookie, silentGuardCookie } from "@kwikit/oidc-session";
import { loadAuth, loginErrorUrl, loginPageUrl, noStore, setCookies } from "../shared";

export const dynamic = "force-dynamic";

// GET /api/auth/callback?code=…&state=… — the IdP returns here. Never log the query string: it holds the code.
export async function GET(req: NextRequest) {
  const auth = loadAuth();
  if (!auth) {
    log("warn", "auth.callback_rejected", { code: "config" });
    return noStore(NextResponse.redirect(loginErrorUrl(req.nextUrl.origin, "config")));
  }
  const { config, settings } = auth;

  const result = await completeLogin(config, settings, req.nextUrl.searchParams, req.cookies.get(settings.cookies.transaction)?.value);
  if (!result.ok) {
    // A silent attempt that didn't sign in (usually login_required) isn't an error: arm the guard and
    // show the normal login page.
    if (result.silent) {
      log("info", "auth.silent_failed", { code: result.code, reason: result.reason });
      return noStore(setCookies(NextResponse.redirect(loginPageUrl(req.nextUrl.origin, result.returnTo)), [clearTransactionCookie(settings), silentGuardCookie(settings)]));
    }
    log("warn", "auth.callback_rejected", { code: result.code, reason: result.reason, ...result.detail });
    return noStore(setCookies(NextResponse.redirect(loginErrorUrl(req.nextUrl.origin, result.code)), [clearTransactionCookie(settings)]));
  }

  // The cookies land on the redirect URI's host, so send the rep on from that same origin.
  const res = NextResponse.redirect(new URL(result.returnTo, result.redirectUri));
  log("info", "auth.login", { loginMethod: "sso" });
  return noStore(setCookies(res, [
    clearTransactionCookie(settings),
    clearSilentGuardCookie(settings),
    sessionCookie(settings, result.session),
    idTokenCookie(settings, result.idToken),
  ]));
}
