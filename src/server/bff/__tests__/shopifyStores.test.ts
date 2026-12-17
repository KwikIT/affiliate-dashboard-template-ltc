import { randomBytes } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { BffError } from "@kwikit/bff-core";
import type { ShopifyAdminClient, ShopifyAdminConfig } from "@kwikit/shopify-admin-client";
import { createMemorySecretStore, createMemoryStoreRegistry, createStoreSecrets } from "@kwikit/shopify-orders-intake";
import { StoreInputError, createStoreAdmin, webhookUri } from "../shopifyStores";

const SCOPES = ["read_orders", "read_customers", "read_all_orders", "read_products"];
const ORIGIN = "https://dash.example.com";

function fakeShopify({ scopes = SCOPES, existing = [] as { id: string; topic: string }[], denied = false } = {}) {
  const calls: { kind: "query" | "mutate"; gql: string; vars?: Record<string, unknown>; config: ShopifyAdminConfig }[] = [];
  let n = 0;
  const clientFor = (config: ShopifyAdminConfig) => ({
    async query(gql: string, vars?: Record<string, unknown>) {
      calls.push({ kind: "query", gql, vars, config });
      if (denied) throw new BffError("UPSTREAM_DENIED", { upstream: "shopify" });
      if (gql.includes("webhookSubscriptions")) return { webhookSubscriptions: { nodes: existing } };
      return { shop: { name: "Brand MY", currencyCode: "MYR", myshopifyDomain: config.shopDomain }, currentAppInstallation: { accessScopes: scopes.map((handle) => ({ handle })) } };
    },
    async mutate(gql: string, vars?: Record<string, unknown>) {
      calls.push({ kind: "mutate", gql, vars, config });
      if (gql.includes("webhookSubscriptionCreate")) return { webhookSubscriptionCreate: { webhookSubscription: { id: `gid://shopify/WebhookSubscription/${++n}` }, userErrors: [] } };
      return { webhookSubscriptionDelete: { deletedWebhookSubscriptionId: vars?.id, userErrors: [] } };
    },
    async ping() { return true; },
  }) as unknown as ShopifyAdminClient;
  return { calls, clientFor };
}

function setup(opts: Parameters<typeof fakeShopify>[0] = {}, env: Record<string, string> = {}) {
  const shopify = fakeShopify(opts);
  const registry = createMemoryStoreRegistry();
  const fullEnv = { SHOPIFY_API_VERSION: "2026-10", ...env };
  const secrets = createStoreSecrets({ store: createMemorySecretStore(), key: randomBytes(32), env: fullEnv });
  const syncPage = vi.fn(async () => ({ ingested: 3, failed: 0, hasMore: false, cursor: null }));
  const admin = createStoreAdmin({
    registry, secrets, env: fullEnv, adminClientFor: shopify.clientFor,
    intake: () => ({ syncPage }) as never, now: () => new Date("2026-12-10T12:00:00Z"),
  });
  return { admin, registry, secrets, shopify, syncPage };
}

const INPUT = { key: "my", shopDomain: "brand-my.myshopify.com", market: "MY", adminToken: "shpat_abcdef1234", webhookSecret: "secret_9876" };

describe("createStoreAdmin: add", () => {
  it("checks the token, stores the secrets encrypted, registers four webhooks and saves the store", async () => {
    const { admin, registry, secrets, shopify, syncPage } = setup();
    const { store, background } = await admin.add(INPUT, "1939099", ORIGIN);

    expect(store).toMatchObject({ key: "my", source: "admin", status: "active", shopName: "Brand MY", currency: "MYR", market: "MY", apiVersion: "2026-10", webhooks: 4 });
    expect(store.adminToken).toMatchObject({ source: "stored", last4: "1234", updatedBy: "1939099" });
    expect(JSON.stringify(store)).not.toContain("shpat_abcdef1234");
    expect((await secrets.get("my", "webhookSecret")).value).toBe("secret_9876");

    const creates = shopify.calls.filter((c) => c.kind === "mutate");
    expect(creates.map((c) => c.vars?.topic)).toEqual(["ORDERS_CREATE", "ORDERS_UPDATED", "ORDERS_CANCELLED", "REFUNDS_CREATE"]);
    expect(creates[0].vars?.sub).toEqual({ uri: `${ORIGIN}/api/webhooks/shopify/orders`, format: "JSON" });
    expect((await registry.list())[0].webhookIds).toHaveLength(4);

    await background();
    expect(syncPage).toHaveBeenCalledWith("my", { since: "2000-01-01" });
  });

  it("reuses webhooks that already point at this deployment", async () => {
    const { admin, shopify } = setup({ existing: [{ id: "gid://shopify/WebhookSubscription/77", topic: "ORDERS_CREATE" }] });
    const { store } = await admin.add(INPUT, "1939099", ORIGIN);
    expect(shopify.calls.filter((c) => c.kind === "mutate")).toHaveLength(3);
    expect(store.webhooks).toBe(4);
  });

  it("refuses a token missing a scope, and saves nothing", async () => {
    const { admin, registry, secrets } = setup({ scopes: ["read_orders", "read_customers"] });
    await expect(admin.add(INPUT, "1939099", ORIGIN)).rejects.toMatchObject({ field: "adminToken", message: expect.stringContaining("read_all_orders, read_products") });
    expect(await registry.list()).toEqual([]);
    expect((await secrets.get("my", "adminToken")).value).toBeNull();
  });

  it("turns a refused token into a form error on the token", async () => {
    const { admin } = setup({ denied: true });
    await expect(admin.add(INPUT, "1939099", ORIGIN)).rejects.toMatchObject({ name: "StoreInputError", field: "adminToken" });
  });

  it.each([
    [{ key: "MY STORE" }, "key"],
    [{ key: "default" }, "key"],
    [{ shopDomain: "brand.com" }, "shopDomain"],
    [{ apiVersion: "2026-11" }, "apiVersion"],
    [{ adminToken: "" }, "adminToken"],
    [{ webhookSecret: " " }, "webhookSecret"],
  ])("validates %o", async (change, field) => {
    const { admin, shopify } = setup();
    await expect(admin.add({ ...INPUT, ...change }, "1939099", ORIGIN)).rejects.toMatchObject({ field });
    expect(shopify.calls).toEqual([]);
  });

  it("normalizes the domain and refuses a key or domain already used by an env store", async () => {
    const env = { SHOPIFY_STORES: "us", SHOPIFY_US_SHOP_DOMAIN: "brand-us.myshopify.com", SHOPIFY_US_ADMIN_ACCESS_TOKEN: "t", SHOPIFY_US_WEBHOOK_SECRET: "s" };
    const { admin } = setup({}, env);
    await expect(admin.add({ ...INPUT, key: "us" }, "1", ORIGIN)).rejects.toMatchObject({ field: "key" });
    await expect(admin.add({ ...INPUT, shopDomain: "https://Brand-US.myshopify.com/" }, "1", ORIGIN)).rejects.toMatchObject({ field: "shopDomain" });
  });
});

describe("createStoreAdmin: list, secrets, status", () => {
  it("lists env stores read-only next to admin stores", async () => {
    const env = { SHOPIFY_SHOP_DOMAIN: "demo.myshopify.com", SHOPIFY_ADMIN_ACCESS_TOKEN: "tok_env_5555", SHOPIFY_WEBHOOK_SECRET: "s" };
    const { admin } = setup({}, env);
    await admin.add(INPUT, "1", ORIGIN);
    const stores = await admin.list();
    expect(stores.map((s) => [s.key, s.source])).toEqual([["default", "env"], ["my", "admin"]]);
    expect(stores[0].adminToken).toMatchObject({ source: "env", last4: "5555" });
  });

  it("checks a new token before replacing it", async () => {
    const { admin, secrets, shopify } = setup();
    await admin.add(INPUT, "1", ORIGIN);
    const before = shopify.calls.length;
    await admin.updateSecrets("my", { adminToken: "shpat_new_0000" }, "2");
    expect(shopify.calls[before].config.accessToken).toBe("shpat_new_0000");
    expect((await secrets.get("my", "adminToken")).value).toBe("shpat_new_0000");
    expect((await secrets.get("my", "webhookSecret")).value).toBe("secret_9876");
    await expect(admin.updateSecrets("my", {}, "2")).rejects.toBeInstanceOf(StoreInputError);
    await expect(admin.updateSecrets("nope", { adminToken: "x" }, "2")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("disable deletes the webhooks; enable registers them again", async () => {
    const { admin, registry, shopify } = setup();
    await admin.add(INPUT, "1", ORIGIN);
    const disabled = await admin.setStatus("my", "disabled", "2", ORIGIN);
    expect(disabled).toMatchObject({ status: "disabled", webhooks: 0 });
    expect(shopify.calls.filter((c) => c.gql.includes("webhookSubscriptionDelete"))).toHaveLength(4);
    const enabled = await admin.setStatus("my", "active", "2", ORIGIN);
    expect(enabled).toMatchObject({ status: "active", webhooks: 4 });
    expect((await registry.list())[0].updatedBy).toBe("2");
  });
});

describe("webhookUri", () => {
  it("prefers PUBLIC_APP_URL over the request origin", () => {
    expect(webhookUri("https://x.vercel.app", {})).toBe("https://x.vercel.app/api/webhooks/shopify/orders");
    expect(webhookUri("https://x.vercel.app", { PUBLIC_APP_URL: "https://dash.example.com/" })).toBe("https://dash.example.com/api/webhooks/shopify/orders");
  });
});
