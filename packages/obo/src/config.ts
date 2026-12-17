// OBO settings: env vars for what differs per deployment, code-level defaults for the
// storefront contract (attribute names) that differs per brand theme.
//
// oboConfig returns null when the store URL is unset, so callers can report "not configured"
// instead of crashing. CI builds with no env vars.

type Env = Record<string, string | undefined>;

// Who a rep may order for. "any": anyone in their ByDesign downline (AVA). "direct": only reps whose
// parent is the payer, which needs a downline source that returns ParentRepDID. Ask the client.
export type TreeRule = "any" | "direct";

// Order (note) attribute names the storefront theme writes at checkout. Shopify copies cart attributes
// onto the order, where Shopify Flow and the orders intake read them. Must match the theme exactly.
export interface OboAttributeNames {
  // "obo" or "ebo". NetFi reads this key.
  type: string;
  // The payer, stamped by the theme from the logged-in customer (never from a URL param).
  payerRepDid: string;
  // The recipient's wallet uuid (OBO only).
  recipientUuid: string;
  recipientName: string;
  recipientProfileUrl: string;
  // EBO only: the sponsor from the enrollment link.
  sponsorId: string;
  startedAt: string;
}

// AVA's theme (ava-theme assets/enrollment-obo-context.js).
export const DEFAULT_ATTRIBUTE_NAMES: OboAttributeNames = {
  type: "__netfi_obo_type",
  payerRepDid: "__obo_payer_rep_did",
  recipientUuid: "__netfi_obo_recipient_uuid",
  recipientName: "__netfi_obo_recipient_name",
  recipientProfileUrl: "__netfi_obo_recipient_profile_url",
  sponsorId: "__obo_sponsor_id",
  startedAt: "__obo_started_at",
};

export interface OboConfig {
  // The store page an OBO link opens. Any page works: the theme reads the params site-wide.
  // May hold "{market}", replaced by the market's lower-case ISO code (https://shop-{market}.example.com/),
  // for brands with one store per market. Use storeUrlFor, never this field directly.
  storeBaseUrl: string;
  // Per-market overrides (OBO_STORE_URL_<CC>), keyed by upper-case ISO alpha-2 code. Win over storeBaseUrl.
  storeUrlsByMarket: Readonly<Record<string, string>>;
  treeRule: TreeRule;
  // Shared secret Shopify Flow sends as X-OBO-Secret to the validate endpoint. Null disables the endpoint.
  validateSecret: string | null;
  attributes: OboAttributeNames;
}

export function oboConfig(env: Env = process.env, attributes: Partial<OboAttributeNames> = {}): OboConfig | null {
  const storeBaseUrl = env.OBO_STORE_URL?.trim();
  if (!storeBaseUrl) return null;
  if (!/^https?:\/\//.test(storeBaseUrl)) throw new Error("OBO_STORE_URL must be an absolute http(s) URL");
  return {
    storeBaseUrl,
    storeUrlsByMarket: marketUrls(env, "OBO_STORE_URL_"),
    treeRule: oboTreeRule(env),
    validateSecret: env.OBO_VALIDATE_SECRET?.trim() || null,
    attributes: { ...DEFAULT_ATTRIBUTE_NAMES, ...attributes },
  };
}

// OBO_TREE_RULE alone, for callers that need the rule without a store URL (the orders intake).
export function oboTreeRule(env: Env = process.env): TreeRule {
  const raw = env.OBO_TREE_RULE;
  const value = raw?.trim().toLowerCase();
  if (!value || value === "any") return "any";
  if (value === "direct") return "direct";
  throw new Error(`OBO_TREE_RULE must be "any" or "direct", got "${raw}"`);
}

// The store URL for a market: OBO_STORE_URL_<CC> if set, else OBO_STORE_URL with {market} filled in.
// Null when the URL needs a market and none is known, or the market isn't a two-letter code: never a guess.
export function storeUrlFor(config: Pick<OboConfig, "storeBaseUrl" | "storeUrlsByMarket">, market: string | null | undefined): string | null {
  const code = market?.trim().toUpperCase() ?? "";
  const valid = /^[A-Z]{2}$/.test(code);
  if (valid && config.storeUrlsByMarket[code]) return config.storeUrlsByMarket[code];
  if (!config.storeBaseUrl.includes("{market}")) return config.storeBaseUrl;
  return valid ? config.storeBaseUrl.replaceAll("{market}", code.toLowerCase()) : null;
}

// <prefix><CC>=url entries (e.g. OBO_STORE_URL_GB), keyed by upper-case code. Throws on a non-http(s) value.
export function marketUrls(env: Env, prefix: string): Record<string, string> {
  const urls: Record<string, string> = {};
  for (const [key, raw] of Object.entries(env)) {
    const match = key.startsWith(prefix) ? /^([A-Za-z]{2})$/.exec(key.slice(prefix.length)) : null;
    const value = raw?.trim();
    if (!match || !value) continue;
    if (!/^https?:\/\//.test(value)) throw new Error(`${key} must be an absolute http(s) URL`);
    urls[match[1].toUpperCase()] = value;
  }
  return urls;
}
