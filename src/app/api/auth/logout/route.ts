import { NextResponse, type NextRequest } from "next/server";
import { log } from "@kwikit/bff-core";
import { clearSessionCookies, logoutUrl, oidcConfig, revokeSession } from "@kwikit/oidc-session";
import { authSettings } from "@/server/authSettings";
import { noStore, postLogoutUriFor, setCookies } from "../shared";

export const dynamic = "force-dynamic";

// POST /api/auth/logout (a form post from the shell) — revokes the session server-side, clears the
// cookies, then ends the IdP session too. Always completes locally, even if the IdP can't be reached.
export async function POST(req: NextRequest) {
  const config = safeOidcConfig();
  const settings = authSettings();
  const postLogout = postLogoutUriFor(config, req);
  let target = postLogout;
  if (config) {
    // Without id_token_hint many IdPs ask "do you want to log out?" or keep their session.
    const idToken = settings ? req.cookies.get(settings.cookies.idToken)?.value ?? null : null;
    const { url, fallback } = await logoutUrl(config, postLogout, idToken);
    if (fallback) log("warn", "auth.logout_local_only", { code: fallback });
    target = url;
  }

  // 303 so the browser follows with a GET.
  const res = noStore(NextResponse.redirect(target, 303));
  if (!settings) return res;
  // A copy of the cookie stops working now, not at expiry.
  await revokeSession(settings, req.cookies.get(settings.cookies.session)?.value);
  return setCookies(res, clearSessionCookies(settings));
}

function safeOidcConfig() {
  try {
    return oidcConfig();
  } catch {
    return null;
  }
}
