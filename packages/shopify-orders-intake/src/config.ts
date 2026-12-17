// Stores and attribution keys, read from config. Nothing brand-specific is hardcoded: the brand
// says which stores it has and which Shopify field names a rep.

import { log } from "@kwikit/bff-core";
import { shopifyAdminConfig, type ShopifyAdminConfig } from "@kwikit/shopify-admin-client";
import type { RegisteredStore } from "./registry";

type Env = Record<string, string | undefined>;

export interface IntakeStore extends ShopifyAdminConfig {
  // Short name used in logs, scripts and env var names, e.g. "default", "us", "hk".
  key: string;
  // The signing secret Shopify uses for this store's webhooks: the app's client secret for
  // app-registered webhooks, or the key shown under Settings → Notifications → Webhooks.
  webhookSecret: string;
}

// The two per-store secrets, and the env var each one is read from when nothing is stored encrypted.
export type SecretKind = "adminToken" | "webhookSecret";
export const SECRET_KINDS: readonly SecretKind[] = ["adminToken", "webhookSecret"];

export function secretEnvName(storeKey: string, kind: SecretKind): string {
  const prefix = storeKey === "default" ? "SHOPIFY_" : `SHOPIFY_${storeKey.toUpperCase()}_`;
  return `${prefix}${kind === "adminToken" ? "ADMIN_ACCESS_TOKEN" : "WEBHOOK_SECRET"}`;
}

// The keys SHOPIFY_STORES lists, or null for the one unprefixed "default" store.
function listedStoreKeys(env: Env): string[] | null {
  const keys = env.SHOPIFY_STORES?.split(",").map((k) => k.trim().toLowerCase()).filter(Boolean);
  return keys?.length ? keys : null;
}

// N stores. SHOPIFY_STORES="us,hk" reads SHOPIFY_US_SHOP_DOMAIN, SHOPIFY_US_ADMIN_ACCESS_TOKEN,
// SHOPIFY_US_API_VERSION (or the shared SHOPIFY_API_VERSION) and SHOPIFY_US_WEBHOOK_SECRET per key.
// Without SHOPIFY_STORES it's one store, "default", from the unprefixed SHOPIFY_* vars.
// Returns [] when nothing is configured. A store missing its webhook secret is a deploy mistake: throws.
export function intakeStoresFromEnv(env: Env = process.env): IntakeStore[] {
  const keys = listedStoreKeys(env);
  if (!keys) {
    const admin = shopifyAdminConfig(env);
    if (!admin) return [];
    return [withSecret("default", admin, env.SHOPIFY_WEBHOOK_SECRET)];
  }
  const stores = keys.map((key) => {
    if (!/^[a-z0-9]{1,20}$/.test(key)) throw new Error(`SHOPIFY_STORES: "${key}" must be letters and digits`);
    // "default" names the unprefixed store (SHOPIFY_SHOP_DOMAIN…), so it can't be a listed key too.
    if (key === "default") throw new Error('SHOPIFY_STORES: "default" is reserved for the unprefixed SHOPIFY_* store');
    const prefix = `SHOPIFY_${key.toUpperCase()}_`;
    const admin = shopifyAdminConfig({
      SHOPIFY_SHOP_DOMAIN: env[`${prefix}SHOP_DOMAIN`],
      SHOPIFY_ADMIN_ACCESS_TOKEN: env[`${prefix}ADMIN_ACCESS_TOKEN`],
      SHOPIFY_API_VERSION: env[`${prefix}API_VERSION`] ?? env.SHOPIFY_API_VERSION,
    });
    if (!admin) throw new Error(`SHOPIFY_STORES lists "${key}", but ${prefix}SHOP_DOMAIN / ${prefix}ADMIN_ACCESS_TOKEN / API version aren't all set`);
    return withSecret(key, admin, env[`${prefix}WEBHOOK_SECRET`]);
  });
  const domains = new Set(stores.map((s) => s.shopDomain));
  if (domains.size !== stores.length) throw new Error("SHOPIFY_STORES: two stores share a shop domain");
  return stores;
}

// Like intakeStoresFromEnv, with each store's Admin token and webhook secret taken from `secrets`
// (the encrypted store, createStoreSecrets) first and env second. Domains and API versions stay in env.
// Without `secrets` it's exactly intakeStoresFromEnv.
//
// With a `registry` (stores added at runtime, e.g. an admin page) too, its active stores are added after the
// env stores, their secrets read from `secrets` only. An env store wins over a registry store with the same key
// or domain; a registry store without both secrets is skipped (logged), so one bad store never stops the rest.
export async function intakeStores({ env = process.env, secrets, registry }: {
  env?: Env;
  secrets?: { get(storeKey: string, kind: SecretKind): Promise<{ value: string | null }> } | null;
  registry?: { list(): Promise<RegisteredStore[]> } | null;
} = {}): Promise<IntakeStore[]> {
  if (!secrets) return intakeStoresFromEnv(env);
  const resolved: Env = {};
  for (const key of listedStoreKeys(env) ?? ["default"]) {
    for (const kind of SECRET_KINDS) {
      const { value } = await secrets.get(key, kind);
      if (value) resolved[secretEnvName(key, kind)] = value;
    }
  }
  const stores = intakeStoresFromEnv({ ...env, ...resolved });
  if (!registry) return stores;

  for (const entry of await registry.list()) {
    if (entry.status !== "active") continue;
    if (stores.some((s) => s.key === entry.key || s.shopDomain === entry.shopDomain)) {
      log("warn", "orders_intake.registry_store_shadowed", { store: entry.key });
      continue;
    }
    const accessToken = (await secrets.get(entry.key, "adminToken")).value;
    const webhookSecret = (await secrets.get(entry.key, "webhookSecret")).value;
    if (!accessToken || !webhookSecret) {
      log("warn", "orders_intake.registry_store_incomplete", { store: entry.key });
      continue;
    }
    stores.push({ key: entry.key, shopDomain: entry.shopDomain, apiVersion: entry.apiVersion, accessToken, webhookSecret });
  }
  return stores;
}

function withSecret(key: string, admin: ShopifyAdminConfig, secret: string | undefined): IntakeStore {
  const webhookSecret = secret?.trim();
  if (!webhookSecret) throw new Error(`Shopify store "${key}" has no webhook secret (${secretEnvName(key, "webhookSecret")})`);
  return { key, ...admin, webhookSecret };
}

// Where a rep's (or sponsor's) RepDID is read from on an order.
export type AttributionKey =
  | { from: "customer_metafield" | "order_metafield"; namespace: string; key: string }
  | { from: "note_attribute"; name: string }
  // A tag like "rep:1939099": the part after the prefix.
  | { from: "tag"; prefix: string };

export interface AttributionConfig {
  // Tried in order; the first non-empty, valid RepDID wins.
  rep: AttributionKey[];
  sponsor?: AttributionKey[];
  // What a RepDID looks like for this brand, e.g. /^\d{1,12}$/. Values that don't match are ignored
  // (and logged), so made-up codes or names in a metafield never attribute an order.
  // Default: up to 32 letters, digits and dashes.
  repDidPattern?: RegExp;
  // Email matching is off unless the brand turns it on and supplies the lookup. Emails change and
  // are shared, so a match can put an order on the wrong rep.
  emailMatch?: { enabled: true; findRepDidByEmail: (email: string) => Promise<string | null> };
}

const NAME = /^[A-Za-z0-9_-]{1,64}$/;

// "customer_metafield:ns.rep_id", "order_metafield:ns.key", "note_attribute:sponsor_id", "tag:rep:".
export function parseAttributionKey(spec: string): AttributionKey {
  const [from, ...rest] = spec.trim().split(":");
  const value = rest.join(":");
  if (from === "customer_metafield" || from === "order_metafield") {
    const [namespace, key, extra] = value.split(".");
    if (!namespace || !key || extra !== undefined || !NAME.test(namespace) || !NAME.test(key)) {
      throw new Error(`Attribution key "${spec}": expected ${from}:<namespace>.<key>`);
    }
    return { from, namespace, key };
  }
  if (from === "note_attribute" && value && value.length <= 64) return { from, name: value };
  if (from === "tag" && value && value.length <= 32) return { from, prefix: value };
  throw new Error(`Attribution key "${spec}": unknown kind (customer_metafield, order_metafield, note_attribute or tag)`);
}

export function describeKey(key: AttributionKey): string {
  if (key.from === "note_attribute") return `note_attribute:${key.name}`;
  if (key.from === "tag") return `tag:${key.prefix}`;
  return `${key.from}:${key.namespace}.${key.key}`;
}
