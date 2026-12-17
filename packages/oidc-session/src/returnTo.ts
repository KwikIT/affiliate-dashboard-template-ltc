// Only app-relative return targets ("/orders?x=1"), never another origin.
//
// Prefix checks alone are exploitable: "/\\evil.com".startsWith("/") is true and browsers
// turn "\" into "/". So reject backslashes and control characters outright, then parse
// against a fixed dummy origin and require it to still hold.
// Run this when login starts and again on the callback.

const DUMMY_ORIGIN = "https://app.invalid";

export function safeReturnTo(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.startsWith("/")) return null;
  // eslint-disable-next-line no-control-regex
  if (/[\\\u0000-\u001f\u007f]/.test(raw)) return null;

  try {
    const url = new URL(raw, DUMMY_ORIGIN);
    if (url.origin !== DUMMY_ORIGIN) return null;
    return url.pathname + url.search;
  } catch {
    return null;
  }
}
