// Normalisers for gateway answers, and the only safe way to log a wallet link.
//
// Gateways have returned the same thing in several shapes (AVA: a plain string, a JSON object, and a
// string holding JSON-encoded JSON), so callers pass the raw body and get one value back, or null.
// Nothing here logs: bodies identify wallet holders and SSO links are credentials.

const URL_KEYS = ["url", "ssourl", "loginurl", "redirecturl", "link", "href"];
const REP_KEYS = ["repdid", "repid", "externalid", "distributorid", "distid"];
const NESTED_KEYS = ["data", "result", "results", "items", "payload"];
const REP_DID_PATTERN = /^[A-Za-z0-9-]{1,32}$/;
const MAX_DEPTH = 8;

export interface ExtractSsoUrlOptions {
  // Origins the link may point to (e.g. the wallet portal). Anything else gives null, so a gateway
  // bug or a tampered answer can't redirect the rep elsewhere. Empty or missing: any https origin.
  allowedOrigins?: readonly string[];
}

// The sign-in link from a gateway answer, unchanged, or null. The string is returned exactly as given:
// the `#/ssologin/<token>&refreshToken=…` fragment (an `&` with no `?`) is what the portal expects,
// and re-serialising it through URL would be "fixing" it.
export function extractSsoUrl(raw: unknown, options: ExtractSsoUrlOptions = {}): string | null {
  const candidate = find(raw, URL_KEYS, (value) => (typeof value === "string" && /^https?:\/\//i.test(value.trim()) ? value.trim() : null));
  if (!candidate) return null;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && !isLocal(url)) return null;
  const allowed = (options.allowedOrigins ?? []).map(originOf).filter(Boolean);
  if (allowed.length > 0 && !allowed.includes(url.origin)) return null;
  return candidate;
}

// The RepDID from a "wallet → rep" answer, or null. Tolerates the spellings seen upstream
// (repDid, rep_did, RepDID, external_id, distributorId…) and numbers. Only a value that looks like a
// RepDID counts; two different RepDIDs in one answer give null rather than a guess.
export function extractRepDid(raw: unknown): string | null {
  return find(raw, REP_KEYS, (value) => {
    const text = typeof value === "number" && Number.isFinite(value) ? String(value) : typeof value === "string" ? value.trim() : "";
    return REP_DID_PATTERN.test(text) ? text : null;
  });
}

// What may be logged about a wallet link: origin and path, plus the fragment route without its token.
//   https://portal.example.com/#/ssologin/abc&refreshToken=xyz → https://portal.example.com/#/ssologin/…
export function redactSsoUrl(link: string): string {
  try {
    const url = new URL(link);
    const route = url.hash.match(/^#\/[A-Za-z0-9_-]+/)?.[0];
    return `${url.origin}${url.pathname}${route ? `${route}/…` : ""}`;
  } catch {
    return "[unparseable]";
  }
}

// Walks a body looking for a key (case and underscore-insensitive) whose value `accept` takes. A bare
// value counts only at the top level or under a matching key; strings holding JSON are parsed first
// (that's the double-encoded case). Several different accepted values give null.
function find(raw: unknown, keys: readonly string[], accept: (value: unknown) => string | null): string | null {
  const found = new Set<string>();
  const visit = (value: unknown, depth: number, bare: boolean): void => {
    if (depth > MAX_DEPTH) return;
    if (typeof value === "string") {
      const parsed = parseJson(value);
      if (parsed !== undefined) return visit(parsed, depth + 1, bare);
    }
    if (Array.isArray(value)) {
      // Only a single-row list is unambiguous.
      if (value.length === 1) visit(value[0], depth + 1, bare);
      return;
    }
    if (value && typeof value === "object") {
      for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
        const name = key.toLowerCase().replace(/[_-]/g, "");
        if (keys.includes(name)) visit(child, depth + 1, true);
        else if (NESTED_KEYS.includes(name)) visit(child, depth + 1, false);
      }
      return;
    }
    const hit = bare ? accept(value) : null;
    if (hit) found.add(hit);
  };
  visit(raw, 0, true);
  return found.size === 1 ? [...found][0] : null;
}

// The parsed value when a string holds a JSON object, array or string; undefined otherwise.
function parseJson(text: string): unknown {
  const trimmed = text.trim();
  if (!/^[{["]/.test(trimmed)) return undefined;
  try {
    return JSON.parse(trimmed);
  } catch {
    return undefined;
  }
}

function originOf(value: string): string {
  try {
    return new URL(value).origin;
  } catch {
    return "";
  }
}

function isLocal(url: URL): boolean {
  return url.hostname === "localhost" || url.hostname === "127.0.0.1";
}
