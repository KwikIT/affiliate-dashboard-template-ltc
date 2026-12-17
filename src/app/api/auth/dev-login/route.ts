import { NextResponse, type NextRequest } from "next/server";
import { log } from "@kwikit/bff-core";
import { byDesignConfig, createByDesignClient } from "@kwikit/bydesign-client";
import { createDevSession, DEFAULT_RETURN_TO, devLoginRepDid, safeReturnTo, sessionCookie } from "@kwikit/oidc-session";
import { authSettings } from "@/server/authSettings";
import { loginErrorUrl, noStore, setCookies } from "../shared";

export const dynamic = "force-dynamic";

// GET /api/auth/dev-login?return_to=/dashboard — development, or DEV_LOGIN_ENABLED=1 (see oidc-session's dev.ts).
// Signs in as DEV_LOGIN_REP_DID without the IdP. 404 everywhere else.
export async function GET(req: NextRequest) {
  const repDid = devLoginRepDid();
  if (!repDid) return new NextResponse(null, { status: 404 });

  const settings = authSettings();
  if (!settings) return noStore(NextResponse.redirect(loginErrorUrl(req.nextUrl.origin, "config")));

  const session = createDevSession(repDid, await byDesignProfile(repDid));
  log("warn", "auth.dev_login", { repDid });

  const returnTo = safeReturnTo(req.nextUrl.searchParams.get("return_to")) ?? DEFAULT_RETURN_TO;
  const res = NextResponse.redirect(new URL(returnTo, req.nextUrl.origin));
  return noStore(setCookies(res, [sessionCookie(settings, session)]));
}

// The rep's name and email from ByDesign (BD01), so the shell shows who you are. Optional:
// without ByDesign the sign-in still works, with an empty profile.
async function byDesignProfile(repDid: string) {
  const config = byDesignConfig();
  if (!config) return {};
  try {
    const rep = await createByDesignClient(config, { retries: 0 }).getRepInfo(repDid);
    return { firstName: rep.FirstName || null, lastName: rep.LastName || null, email: rep.Email || null };
  } catch {
    return {};
  }
}
