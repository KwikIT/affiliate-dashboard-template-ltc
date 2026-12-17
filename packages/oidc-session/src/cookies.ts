// Cookies are returned as plain descriptors; the framework layer sets them.
// The shape matches Next's ResponseCookies.set({ ... }), and maps directly onto Set-Cookie elsewhere.
//
// Edge-safe (no node:* imports): middleware imports this file through "@kwikit/oidc-session/edge".

export interface CookieDescriptor {
  name: string;
  value: string;
  httpOnly: true;
  secure: boolean;
  sameSite: "lax";
  path: string;
  // Seconds. 0 deletes the cookie.
  maxAge: number;
}

export interface CookieNames {
  session: string;
  // The raw ID token, for id_token_hint on logout.
  idToken: string;
  // One login attempt (state, nonce, PKCE verifier).
  transaction: string;
  // Set after a failed silent-SSO attempt, so the next page view doesn't try again.
  silentGuard: string;
}

// Every cookie name derives from the session cookie's name, so one setting renames them all.
export function cookieNames(sessionCookieName: string): CookieNames {
  return {
    session: sessionCookieName,
    idToken: `${sessionCookieName}_idt`,
    transaction: `${sessionCookieName}_txn`,
    silentGuard: `${sessionCookieName}_silent`,
  };
}

// "<base64url JSON>.<base64url HMAC>" (see signed.ts). Middleware may only gate on this shape: verifying
// the signature needs node:crypto and the revocation store, which run in server code.
export const SIGNED_VALUE_PATTERN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

// Lax is enough because the IdP returns with a top-level GET redirect.
// A response_mode=form_post IdP would need SameSite=None on the transaction cookie.
export function cookie(name: string, value: string, path: string, maxAgeSeconds: number, secure: boolean): CookieDescriptor {
  return { name, value, httpOnly: true, secure, sameSite: "lax", path, maxAge: maxAgeSeconds };
}

// Deleting needs the same name and path the cookie was set with.
export function clearCookie(name: string, path: string, secure: boolean): CookieDescriptor {
  return cookie(name, "", path, 0, secure);
}
