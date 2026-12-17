// Shopify stores managed from the admin page (/admin/stores): add a store, replace its credentials, disable or
// enable it. A store's domain and details live in shopify_stores; its Admin token and webhook secret are
// encrypted in shopify_store_secrets (SHOPIFY_SECRETS_KEY), never shown again: only their last 4 characters.
//
// Adding a store: checks the token against the store and its scopes, saves it, registers the four order webhooks
// on the store (pointing at this deployment) and returns a background first sync. Disabling deletes those webhooks;
// the store's orders stay. Stores configured in env are listed read-only: change them in env.
//
// The webhooks are created through the Admin API, so Shopify signs them with the custom app's API secret key:
// that is the store's webhook secret here (not the key under Settings → Notifications).
//
// No currency conversion and no totals: each order keeps the currency of its own store.

import { BffError, log } from "@kwikit/bff-core";
import { createShopifyAdminClient, type ShopifyAdminClient, type ShopifyAdminConfig } from "@kwikit/shopify-admin-client";
import {
  REGISTRY_STORE_KEY,
  intakeStoresFromEnv,
  type OrdersIntake,
  type RegisteredStore,
  type SecretStatus,
  type StoreRegistry,
  type StoreSecrets,
} from "@kwikit/shopify-orders-intake";

// The scopes the intake needs: orders and their customers, orders older than 60 days, product variants on lines.
export const REQUIRED_SCOPES = ["read_orders", "read_customers", "read_all_orders", "read_products"] as const;
// The order webhook topics (ORDER_TOPICS in the package), as the Admin API names them.
export const WEBHOOK_TOPICS = ["ORDERS_CREATE", "ORDERS_UPDATED", "ORDERS_CANCELLED", "REFUNDS_CREATE"] as const;
export const WEBHOOK_PATH = "/api/webhooks/shopify/orders";

const API_VERSION = /^(\d{4}-(01|04|07|10)|unstable)$/;
const SHOP_DOMAIN = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;

// A form error an admin can fix: which field, and a message safe to show them.
export class StoreInputError extends Error {
  constructor(readonly field: string, message: string) {
    super(message);
    this.name = "StoreInputError";
  }
}

export interface StoreView {
  key: string;
  shopDomain: string;
  // "env": configured in env vars, read-only here. "admin": added on this page.
  source: "env" | "admin";
  status: "active" | "disabled";
  market: string | null;
  shopName: string | null;
  currency: string | null;
  apiVersion: string;
  webhooks: number | null;
  adminToken: SecretStatus | null;
  webhookSecret: SecretStatus | null;
  createdAt: string | null;
  createdBy: string | null;
}

export interface AddStoreInput {
  key?: unknown;
  shopDomain?: unknown;
  apiVersion?: unknown;
  market?: unknown;
  adminToken?: unknown;
  webhookSecret?: unknown;
}

export interface StoreAdminDeps {
  registry: StoreRegistry;
  secrets: StoreSecrets;
  env?: Record<string, string | undefined>;
  adminClientFor?: (config: ShopifyAdminConfig) => ShopifyAdminClient;
  // The intake, for the first sync of a new store. Optional: without it, no background sync.
  intake?: () => OrdersIntake;
  now?: () => Date;
}

export function createStoreAdmin(deps: StoreAdminDeps) {
  const env = deps.env ?? process.env;
  const clientFor = deps.adminClientFor ?? ((config: ShopifyAdminConfig) => createShopifyAdminClient(config));
  const now = deps.now ?? (() => new Date());

  function envStores() {
    try {
      return intakeStoresFromEnv(env);
    } catch {
      // A broken env store is reported by the intake itself; the page still lists the admin stores.
      return [];
    }
  }

  async function list(): Promise<StoreView[]> {
    const fromEnv = envStores();
    const registered = await deps.registry.list();
    const status = await deps.secrets.status([...fromEnv.map((s) => s.key), ...registered.map((s) => s.key)]);
    return [
      ...fromEnv.map((s): StoreView => ({
        key: s.key, shopDomain: s.shopDomain, source: "env", status: "active", market: null, shopName: null, currency: null,
        apiVersion: s.apiVersion, webhooks: null, adminToken: status[s.key]?.adminToken ?? null, webhookSecret: status[s.key]?.webhookSecret ?? null,
        createdAt: null, createdBy: null,
      })),
      ...registered.map((s): StoreView => ({
        key: s.key, shopDomain: s.shopDomain, source: "admin", status: s.status, market: s.market, shopName: s.shopName, currency: s.currency,
        apiVersion: s.apiVersion, webhooks: s.webhookIds.length, adminToken: status[s.key]?.adminToken ?? null, webhookSecret: status[s.key]?.webhookSecret ?? null,
        createdAt: s.createdAt, createdBy: s.createdBy,
      })),
    ];
  }

  async function registered(key: string): Promise<RegisteredStore> {
    const found = (await deps.registry.list()).find((s) => s.key === key);
    if (!found) throw new BffError("NOT_FOUND", { upstream: "shopify", detail: `unknown admin store ${key}` });
    return found;
  }

  // Reads the shop with the token: proves the domain and token belong together, and that the app has every
  // scope the intake needs. Errors become form errors on the token field.
  async function checkToken(config: ShopifyAdminConfig) {
    let data: { shop: { name: string; currencyCode: string; myshopifyDomain: string }; currentAppInstallation: { accessScopes: { handle: string }[] } };
    try {
      data = await clientFor(config).query(SHOP_QUERY);
    } catch (err) {
      const code = err instanceof BffError ? err.code : "INTERNAL";
      log("warn", "shopify_stores.token_check_failed", { shop: config.shopDomain, code });
      if (code === "UPSTREAM_DENIED") throw new StoreInputError("adminToken", "Shopify refused this token for this store. Check the token and the store domain.");
      throw new StoreInputError("shopDomain", "Couldn't reach this store's Admin API. Check the domain and the API version, then try again.");
    }
    const granted = new Set(data.currentAppInstallation.accessScopes.map((s) => s.handle));
    const missing = REQUIRED_SCOPES.filter((scope) => !granted.has(scope));
    if (missing.length) throw new StoreInputError("adminToken", `The app is missing these Admin API scopes: ${missing.join(", ")}. Add them to the app, then try again.`);
    return data.shop;
  }

  // Creates the order webhooks this deployment needs on the store, reusing ones that already point here.
  async function registerWebhooks(client: ShopifyAdminClient, uri: string): Promise<string[]> {
    const existing = await client.query<{ webhookSubscriptions: { nodes: { id: string; topic: string }[] } }>(WEBHOOKS_QUERY, { uri });
    const ids = existing.webhookSubscriptions.nodes.filter((n) => (WEBHOOK_TOPICS as readonly string[]).includes(n.topic)).map((n) => n.id);
    const have = new Set(existing.webhookSubscriptions.nodes.map((n) => n.topic));
    for (const topic of WEBHOOK_TOPICS) {
      if (have.has(topic)) continue;
      const result = await client.mutate<{ webhookSubscriptionCreate: { webhookSubscription: { id: string } | null; userErrors: { message: string }[] } }>(
        CREATE_WEBHOOK, { topic, sub: { uri, format: "JSON" } },
      );
      const created = result.webhookSubscriptionCreate;
      if (!created.webhookSubscription) {
        log("warn", "shopify_stores.webhook_create_failed", { topic, errors: created.userErrors.length });
        throw new BffError("UPSTREAM_ERROR", { upstream: "shopify", detail: `webhookSubscriptionCreate ${topic}: ${created.userErrors[0]?.message ?? "no subscription"}` });
      }
      ids.push(created.webhookSubscription.id);
    }
    return ids;
  }

  async function deleteWebhooks(client: ShopifyAdminClient, ids: string[]): Promise<void> {
    for (const id of ids) {
      const result = await client.mutate<{ webhookSubscriptionDelete: { userErrors: { message: string }[] } }>(DELETE_WEBHOOK, { id });
      // Already gone (deleted in Shopify admin, app reinstalled): nothing left to remove.
      if (result.webhookSubscriptionDelete.userErrors.length) log("warn", "shopify_stores.webhook_delete_failed", { errors: result.webhookSubscriptionDelete.userErrors.length });
    }
  }

  async function configFor(store: RegisteredStore): Promise<ShopifyAdminConfig> {
    const token = (await deps.secrets.get(store.key, "adminToken")).value;
    if (!token) throw new BffError("NOT_CONFIGURED", { upstream: "shopify", detail: `store ${store.key} has no admin token` });
    return { shopDomain: store.shopDomain, accessToken: token, apiVersion: store.apiVersion };
  }

  // The first sync of a store's orders, page by page, until done or out of time (the nightly picks up the rest).
  function firstSync(key: string, budgetMs = 240_000): () => Promise<void> {
    return async () => {
      if (!deps.intake) return;
      const started = Date.now();
      const intake = deps.intake();
      let pages = 0;
      let ingested = 0;
      try {
        for (;;) {
          const page = await intake.syncPage(key, pages === 0 ? { since: "2000-01-01" } : {});
          pages++;
          ingested += page.ingested;
          if (!page.hasMore || Date.now() - started > budgetMs) break;
        }
        log("info", "shopify_stores.first_sync", { store: key, pages, ingested });
      } catch (err) {
        log("warn", "shopify_stores.first_sync_failed", { store: key, pages, code: err instanceof BffError ? err.code : "INTERNAL" });
      }
    };
  }

  async function add(input: AddStoreInput, by: string, origin: string): Promise<{ store: StoreView; background: () => Promise<void> }> {
    const key = text(input.key).toLowerCase();
    const shopDomain = text(input.shopDomain).toLowerCase().replace(/^https?:\/\//, "").replace(/\/+$/, "");
    const apiVersion = text(input.apiVersion) || env.SHOPIFY_API_VERSION?.trim() || "";
    const market = text(input.market).slice(0, 40) || null;
    const adminToken = text(input.adminToken);
    const webhookSecret = text(input.webhookSecret);

    if (!REGISTRY_STORE_KEY.test(key) || key === "default") throw new StoreInputError("key", "Use 1–20 lowercase letters or digits, like \"my\" or \"us\".");
    if (!SHOP_DOMAIN.test(shopDomain)) throw new StoreInputError("shopDomain", "Use the store's myshopify.com domain, like brand-my.myshopify.com.");
    if (!API_VERSION.test(apiVersion)) throw new StoreInputError("apiVersion", "Use an API version like 2026-10.");
    if (!adminToken) throw new StoreInputError("adminToken", "Paste the store's Admin API access token.");
    if (!webhookSecret) throw new StoreInputError("webhookSecret", "Paste the app's API secret key.");

    const taken = [...envStores(), ...(await deps.registry.list())];
    if (taken.some((s) => s.key === key)) throw new StoreInputError("key", "A store already uses this key.");
    if (taken.some((s) => s.shopDomain === shopDomain)) throw new StoreInputError("shopDomain", "This store is already connected.");

    const config = { shopDomain, accessToken: adminToken, apiVersion };
    const shop = await checkToken(config);
    await deps.secrets.set(key, { adminToken, webhookSecret }, by);
    const webhookIds = await registerWebhooks(clientFor(config), webhookUri(origin, env));
    const at = now().toISOString();
    const store: RegisteredStore = {
      key, shopDomain, apiVersion, market, shopName: shop.name, currency: shop.currencyCode,
      status: "active", webhookIds, createdAt: at, createdBy: by, updatedAt: at, updatedBy: by,
    };
    await deps.registry.save(store);
    log("info", "shopify_stores.added", { store: key, webhooks: webhookIds.length });
    return { store: (await list()).find((s) => s.key === key)!, background: firstSync(key) };
  }

  // Replaces the token and/or webhook secret of an admin store. A new token is checked against the store first.
  async function updateSecrets(key: string, input: { adminToken?: unknown; webhookSecret?: unknown }, by: string): Promise<StoreView> {
    const store = await registered(key);
    const adminToken = text(input.adminToken);
    const webhookSecret = text(input.webhookSecret);
    if (!adminToken && !webhookSecret) throw new StoreInputError("adminToken", "Paste a new token or a new API secret key.");
    if (adminToken) await checkToken({ shopDomain: store.shopDomain, accessToken: adminToken, apiVersion: store.apiVersion });
    await deps.secrets.set(key, { ...(adminToken ? { adminToken } : {}), ...(webhookSecret ? { webhookSecret } : {}) }, by);
    await deps.registry.save({ ...store, updatedAt: now().toISOString(), updatedBy: by });
    log("info", "shopify_stores.secrets_replaced", { store: key, adminToken: Boolean(adminToken), webhookSecret: Boolean(webhookSecret) });
    return (await list()).find((s) => s.key === key)!;
  }

  // Disabling deletes the store's webhooks and stops syncing it; its orders stay. Enabling registers them again.
  async function setStatus(key: string, status: "active" | "disabled", by: string, origin: string): Promise<StoreView> {
    const store = await registered(key);
    if (store.status === status) return (await list()).find((s) => s.key === key)!;
    const client = clientFor(await configFor(store));
    let webhookIds = store.webhookIds;
    if (status === "disabled") {
      await deleteWebhooks(client, store.webhookIds);
      webhookIds = [];
    } else {
      webhookIds = await registerWebhooks(client, webhookUri(origin, env));
    }
    await deps.registry.save({ ...store, status, webhookIds, updatedAt: now().toISOString(), updatedBy: by });
    log("info", "shopify_stores.status_changed", { store: key, status });
    return (await list()).find((s) => s.key === key)!;
  }

  return { list, add, updateSecrets, setStatus };
}

export type StoreAdmin = ReturnType<typeof createStoreAdmin>;

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

// Shopify needs a public https URL; PUBLIC_APP_URL wins over the request's origin (e.g. behind a proxy).
export function webhookUri(origin: string, env: Record<string, string | undefined> = process.env): string {
  const base = (env.PUBLIC_APP_URL?.trim() || origin).replace(/\/+$/, "");
  return `${base}${WEBHOOK_PATH}`;
}

const SHOP_QUERY = `{ shop { name currencyCode myshopifyDomain } currentAppInstallation { accessScopes { handle } } }`;
const WEBHOOKS_QUERY = `query StoreWebhooks($uri: String) { webhookSubscriptions(first: 50, uri: $uri) { nodes { id topic } } }`;
const CREATE_WEBHOOK = `mutation StoreWebhookCreate($topic: WebhookSubscriptionTopic!, $sub: WebhookSubscriptionInput!) {
  webhookSubscriptionCreate(topic: $topic, webhookSubscription: $sub) { webhookSubscription { id } userErrors { field message } } }`;
const DELETE_WEBHOOK = `mutation StoreWebhookDelete($id: ID!) { webhookSubscriptionDelete(id: $id) { deletedWebhookSubscriptionId userErrors { field message } } }`;
