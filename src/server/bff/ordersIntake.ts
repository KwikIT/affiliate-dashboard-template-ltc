// NEWU's wiring for @kwikit/shopify-orders-intake. The webhook route and the sync script use this.
//
// Attribution, per client in env (defaults = NEWU, Nov 2026; see newuAttributionKeys):
//   - the order's rep: SHOPIFY_REP_ATTRIBUTION_KEY, default the customer metafield apex.rep_id (the buyer's own RepDID);
//   - the sponsor: SHOPIFY_SPONSOR_ATTRIBUTION_KEY, default the order metafield apex.sponsor_id, else the customer's.
// Volume, only from ByDesign, first answer wins (NEWU: Volume1 = CV, Volume2 = QV):
//   1. the ByDesign order behind the Shopify order (IntegrationReference; the reference value is
//      unconfirmed, see BYDESIGN_ORDER_REFERENCE);
//   2. ByDesign product volume (InventoryPrice) × quantity, when every applicable row agrees.
// Not the order's apex.volume1 / apex.volume2 metafields: they're copied from cart metafields at
// checkout, which the buyer's browser can set. Without ByDesign config, orders are stored with no volume.
// OBO (order on behalf): an allowed OBO order goes to the recipient; see withNewuOboAttribution.
// Store credentials: env (SHOPIFY_* / SHOPIFY_STORES). With SHOPIFY_SECRETS_KEY set, a store's Admin token and
// webhook secret stored encrypted in shopify_store_secrets win over env (storeSecrets().set(...) writes them).
// Stores added on /admin/stores (shopify_stores, see shopifyStores.ts) join the env stores; they need SHOPIFY_SECRETS_KEY.

import { BffError } from "@kwikit/bff-core";
import { byDesignConfig, createByDesignClient } from "@kwikit/bydesign-client";
import { createShopifyAdminClient } from "@kwikit/shopify-admin-client";
import {
  byDesignVolume,
  cachedStoreRegistry,
  createOrdersIntake,
  createStoreSecrets,
  intakeStores,
  intakeStoresFromEnv,
  parseAttributionKey,
  secretsKeyFromEnv,
  type AttributionKey,
  type IntakeStore,
  type OrdersIntake,
  type StoreRegistry,
  type StoreSecrets,
  type VolumeResolver,
} from "@kwikit/shopify-orders-intake";
import { createDrizzleOrderStore, createDrizzleSecretStore, createDrizzleStoreRegistry } from "@kwikit/shopify-orders-intake/drizzle";
import { db } from "@/server/db";
import { withNewuOboAttribution } from "./obo";

let shared: OrdersIntake | undefined;
let secrets: StoreSecrets | null | undefined;
let registry: StoreRegistry | undefined;

// The encrypted per-store credentials, or null without SHOPIFY_SECRETS_KEY (env only).
export function storeSecrets(): StoreSecrets | null {
  if (secrets !== undefined) return secrets;
  const key = secretsKeyFromEnv();
  secrets = key ? createStoreSecrets({ store: createDrizzleSecretStore(db()), key }) : null;
  return secrets;
}

// The stores added on /admin/stores (cached 30 s; writes through it clear the cache).
export function storeRegistry(): StoreRegistry {
  registry ??= cachedStoreRegistry(createDrizzleStoreRegistry(db()));
  return registry;
}

// The configured stores (env, then active admin stores), with stored credentials applied. The sync script lists
// stores with it. Without SHOPIFY_SECRETS_KEY: env stores only.
export function configuredStores(): Promise<IntakeStore[]> {
  const secrets = storeSecrets();
  return intakeStores({ secrets, registry: secrets ? storeRegistry() : null });
}

// Throws BffError NOT_CONFIGURED when no store or no database is configured.
export function ordersIntake(): OrdersIntake {
  if (shared) return shared;
  let stores: IntakeStore[] | (() => Promise<IntakeStore[]>);
  if (storeSecrets()) {
    // Re-read per call (cached 30 s), so a credential changed in the database applies without a restart.
    stores = configuredStores;
  } else {
    try {
      stores = intakeStoresFromEnv();
    } catch (err) {
      throw new BffError("NOT_CONFIGURED", { upstream: "shopify", detail: err instanceof Error ? err.message : "invalid store config" });
    }
    if (!stores.length) throw new BffError("NOT_CONFIGURED", { upstream: "shopify" });
  }

  shared = createOrdersIntake({
    stores,
    adminClientFor: (store) => createShopifyAdminClient(store),
    // OBO orders are credited to the recipient, not the paying rep (see withNewuOboAttribution).
    store: withNewuOboAttribution(createDrizzleOrderStore(db())),
    attribution: {
      ...newuAttributionKeys(),
      // NEWU RepDIDs are numeric. apex.sponsor_id also holds names and placeholder codes on some orders.
      repDidPattern: /^\d{1,12}$/,
    },
    volume: newuVolume(),
    flowToken: process.env.SHOPIFY_FLOW_TOKEN?.trim() || null,
  });
  return shared;
}

export const DEFAULT_REP_ATTRIBUTION = "customer_metafield:apex.rep_id";
export const DEFAULT_SPONSOR_ATTRIBUTION = "order_metafield:apex.sponsor_id,customer_metafield:apex.sponsor_id";

// Which Shopify fields name the order's rep and sponsor. Comma-separated keys, tried in order:
// customer_metafield:<ns>.<key> | order_metafield:<ns>.<key> | note_attribute:<name> | tag:<prefix>.
// Unset or empty = NEWU's defaults. A malformed value: NOT_CONFIGURED (never a silent fallback).
export function newuAttributionKeys(env: Record<string, string | undefined> = process.env): { rep: AttributionKey[]; sponsor: AttributionKey[] } {
  const keys = (name: string, fallback: string) => {
    const specs = (env[name]?.trim() || fallback).split(",").map((s) => s.trim()).filter(Boolean);
    try {
      return specs.map(parseAttributionKey);
    } catch (err) {
      throw new BffError("NOT_CONFIGURED", { upstream: "shopify", detail: `${name}: ${err instanceof Error ? err.message : "invalid"}` });
    }
  };
  return { rep: keys("SHOPIFY_REP_ATTRIBUTION_KEY", DEFAULT_REP_ATTRIBUTION), sponsor: keys("SHOPIFY_SPONSOR_ATTRIBUTION_KEY", DEFAULT_SPONSOR_ATTRIBUTION) };
}

function newuVolume(): VolumeResolver | undefined {
  const config = byDesignConfig();
  if (!config) return undefined;
  const reference = process.env.BYDESIGN_ORDER_REFERENCE === "order_name" ? "order_name" : "order_id";
  const priceType = process.env.BYDESIGN_VOLUME_PRICE_TYPE?.trim() || undefined;
  return byDesignVolume({ client: createByDesignClient(config), columns: { cv: "volume1", qv: "volume2" }, referenceId: reference, inventory: { priceType } });
}
