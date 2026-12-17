import { NextResponse, type NextRequest } from "next/server";
import { SIGNED_VALUE_PATTERN } from "@kwikit/oidc-session/edge";
import { AUTH_COOKIES } from "@/lib/authCookies";
import { isHiddenRoute } from "@/lib/features";

// /api/webhooks: Shopify can't sign in; each webhook route verifies its own signature.
// /api/cron: Vercel Cron can't sign in; the route checks "Authorization: Bearer $CRON_SECRET" itself.
const PUBLIC = ["/login", "/favicon.ico", "/assets", "/_next", "/api/health", "/api/auth", "/api/webhooks", "/api/cron"];

/** Edge-safe session check: the cookie is verified fully in server code; here we only gate on presence/shape. */
export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  // Mock-data pages are hidden (src/lib/features.ts): send them to the dashboard.
  if (isHiddenRoute(pathname)) return NextResponse.redirect(new URL("/dashboard", req.nextUrl.origin));
  if (PUBLIC.some((p) => pathname === p || pathname.startsWith(p + "/") || pathname.startsWith(p))) return NextResponse.next();
  const token = req.cookies.get(AUTH_COOKIES.session)?.value;
  if (token && SIGNED_VALUE_PATTERN.test(token)) return NextResponse.next();

  // Silent SSO: try the IdP's existing session first, unless a silent attempt failed in the last 10 minutes.
  if (process.env.OIDC_SILENT_SSO === "1" && req.method === "GET" && !pathname.startsWith("/api/") && !req.cookies.has(AUTH_COOKIES.silentGuard)) {
    const url = new URL("/api/auth/silent", req.nextUrl.origin);
    url.searchParams.set("return_to", pathname + search);
    return NextResponse.redirect(url);
  }

  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  if (pathname !== "/") url.searchParams.set("next", pathname);
  return NextResponse.redirect(url);
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|assets).*)"] };
