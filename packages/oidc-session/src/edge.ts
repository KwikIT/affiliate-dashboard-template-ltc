// The Edge-safe subset, for Next middleware: no node:crypto, no store. Middleware can only route on
// cookie presence and shape; server code verifies the session (readSession / requireAuth).

export { cookieNames, SIGNED_VALUE_PATTERN, type CookieNames } from "./cookies";
export { safeReturnTo } from "./returnTo";
