import { clearCookie, cookie, type CookieDescriptor } from "./cookies";
import type { SessionSettings } from "./settings";

// Silent SSO loop guard. A silent attempt (prompt=none) that comes back without a session sets this
// cookie; while it's present, nothing tries silent SSO again and the rep sees the normal login page.
// Without it, an anonymous visitor would bounce to the IdP on every page view.
//
// The value carries nothing; middleware only checks that the cookie is there.

export const SILENT_GUARD_MAX_AGE_MS = 10 * 60 * 1000;

export function silentGuardCookie(settings: SessionSettings): CookieDescriptor {
  return cookie(settings.cookies.silentGuard, "1", "/", SILENT_GUARD_MAX_AGE_MS / 1000, settings.secure);
}

// Cleared on a successful login, so a later sign-out can try silent SSO again.
export function clearSilentGuardCookie(settings: SessionSettings): CookieDescriptor {
  return clearCookie(settings.cookies.silentGuard, "/", settings.secure);
}
