// The Shopify Admin client the app's loaders use: one per server instance.

import { BffError } from "@kwikit/bff-core";
import { createShopifyAdminClient, shopifyAdminConfig, SHOPIFY_UPSTREAM, type ShopifyAdminClient } from "@kwikit/shopify-admin-client";

let shared: ShopifyAdminClient | undefined;

// Throws BffError NOT_CONFIGURED when the SHOPIFY_* env vars are missing or malformed.
export function shopifyAdmin(): ShopifyAdminClient {
  if (shared) return shared;
  let config;
  try {
    config = shopifyAdminConfig();
  } catch (err) {
    throw new BffError("NOT_CONFIGURED", { upstream: SHOPIFY_UPSTREAM, detail: err instanceof Error ? err.message : "invalid Shopify config" });
  }
  if (!config) throw new BffError("NOT_CONFIGURED", { upstream: SHOPIFY_UPSTREAM });
  shared = createShopifyAdminClient(config);
  return shared;
}
