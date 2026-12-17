// Shopify Admin API settings for one store, read from env vars.
//
// Returns null when Shopify isn't configured, so callers can report "not configured" instead of
// crashing. A malformed value throws: that's a deploy mistake, not "off".

type Env = Record<string, string | undefined>;

export interface ShopifyAdminConfig {
  // The store's myshopify.com domain, e.g. "brand-us.myshopify.com" (no scheme, no slash).
  shopDomain: string;
  // Admin API access token (shpat_…) of a custom app installed on that store.
  accessToken: string;
  // Admin API version, e.g. "2026-07". Shopify releases one per quarter and supports each for a year.
  apiVersion: string;
}

// Shopify's quarterly versions (YYYY-01/04/07/10), or "unstable".
const API_VERSION = /^(\d{4}-(01|04|07|10)|unstable)$/;
const SHOP_DOMAIN = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;

// One store per config. A brand with several stores (e.g. staging and production) reads one config
// per store and creates one client each.
export function shopifyAdminConfig(env: Env = process.env): ShopifyAdminConfig | null {
  const rawDomain = env.SHOPIFY_SHOP_DOMAIN?.trim();
  const accessToken = env.SHOPIFY_ADMIN_ACCESS_TOKEN?.trim();
  const apiVersion = env.SHOPIFY_API_VERSION?.trim();
  if (!rawDomain || !accessToken || !apiVersion) return null;

  // Tolerates a pasted URL ("https://brand.myshopify.com/").
  const shopDomain = rawDomain.toLowerCase().replace(/^https?:\/\//, "").replace(/\/+$/, "");
  if (!SHOP_DOMAIN.test(shopDomain)) {
    throw new Error("SHOPIFY_SHOP_DOMAIN must be the store's myshopify.com domain, e.g. brand.myshopify.com");
  }
  if (!API_VERSION.test(apiVersion)) {
    throw new Error(`SHOPIFY_API_VERSION must look like 2026-07, got "${apiVersion}"`);
  }
  return { shopDomain, accessToken, apiVersion };
}
