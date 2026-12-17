import type { NextRequest, NextResponse } from "next/server";
import { log } from "@kwikit/bff-core";
import { oidcConfig, type CookieDescriptor, type FailureCode, type OidcConfig, type SessionSettings } from "@kwikit/oidc-session";
import { authSettings } from "@/server/authSettings";

// Next glue shared by the /api/auth route handlers. The OIDC logic itself lives in @kwikit/oidc-session.

// Both halves of login, or null when either is unconfigured or misconfigured (e.g. an http discovery URL).
// The reason is logged, not thrown.
export function loadAuth(): { config: OidcConfig; settings: SessionSettings } | null {
  try {
    const config = oidcConfig();
    const settings = authSettings();
    return config && settings ? { config, settings } : null;
  } catch (err) {
    log("error", "auth.config_invalid", { message: err instanceof Error ? err.message : "unknown" });
    return null;
  }
}

// Pinned in production (config is null without it). Outside production it may come from the request.
export function redirectUriFor(config: OidcConfig, req: NextRequest): string {
  return config.redirectUri ?? new URL("/api/auth/callback", req.nextUrl.origin).toString();
}

export function postLogoutUriFor(config: OidcConfig | null, req: NextRequest): string {
  return config?.postLogoutRedirectUri ?? new URL("/login?signedout=1", req.nextUrl.origin).toString();
}

export function loginErrorUrl(base: string, code: FailureCode): URL {
  const url = new URL("/login", base);
  url.searchParams.set("error", "sso_failed");
  url.searchParams.set("reason", code);
  return url;
}

// The login page with no error, keeping where the rep was going. Where silent SSO lands when it can't sign in.
export function loginPageUrl(base: string, next: string | null): URL {
  const url = new URL("/login", base);
  if (next) url.searchParams.set("next", next);
  return url;
}

export function setCookies(res: NextResponse, descriptors: CookieDescriptor[]): NextResponse {
  for (const c of descriptors) res.cookies.set(c);
  return res;
}

// Redirects carry codes and tokens in their URLs; keep them out of every cache.
export function noStore(res: NextResponse): NextResponse {
  res.headers.set("cache-control", "no-store");
  return res;
}
