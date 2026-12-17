// Stores added at runtime: the registry (memory and Postgres) and how intakeStores() lists its active stores.
import { describe, expect, it } from "vitest";
import { intakeStores } from "../config";
import { createDrizzleStoreRegistry } from "../drizzle/store";
import { cachedStoreRegistry, createMemoryStoreRegistry, type RegisteredStore, type StoreRegistry } from "../registry";
import { createMemorySecretStore, createStoreSecrets, secretsKeyFromEnv } from "../secrets";
import { pgliteDb } from "./helpers";

const KEY = secretsKeyFromEnv({ SHOPIFY_SECRETS_KEY: "k".repeat(32) })!;
const AT = "2026-12-10T10:00:00.000Z";

const store = (over: Partial<RegisteredStore> = {}): RegisteredStore => ({
  key: "my", shopDomain: "brand-my.myshopify.com", apiVersion: "2026-10", market: "MY", shopName: "Brand MY", currency: "MYR",
  status: "active", webhookIds: ["gid://shopify/WebhookSubscription/1"], createdAt: AT, createdBy: "1939099", updatedAt: AT, updatedBy: "1939099", ...over,
});

const REGISTRIES: [string, () => Promise<StoreRegistry>][] = [
  ["memory", async () => createMemoryStoreRegistry()],
  ["postgres (drizzle + pglite)", async () => createDrizzleStoreRegistry(await pgliteDb())],
];

describe.each(REGISTRIES)("store registry on %s", (_label, make) => {
  it("saves, lists and updates by key", async () => {
    const registry = await make();
    expect(await registry.list()).toEqual([]);
    await registry.save(store());
    expect(await registry.list()).toEqual([store()]);
    await registry.save(store({ status: "disabled", webhookIds: [], updatedBy: "2000" }));
    expect(await registry.list()).toEqual([store({ status: "disabled", webhookIds: [], updatedBy: "2000" })]);
  });
});

describe("cachedStoreRegistry", () => {
  it("reads once per window, and a write through it clears the cache", async () => {
    const inner = createMemoryStoreRegistry();
    let reads = 0;
    const counting: StoreRegistry = { list: () => { reads++; return inner.list(); }, save: (s) => inner.save(s) };
    let t = 0;
    const cached = cachedStoreRegistry(counting, { ttlMs: 1000, now: () => t });
    await cached.list();
    await cached.list();
    expect(reads).toBe(1);
    await cached.save(store());
    expect(await cached.list()).toHaveLength(1);
    t = 5000;
    await cached.list();
    expect(reads).toBe(3);
  });
});

describe("intakeStores with a registry", () => {
  const env = { SHOPIFY_API_VERSION: "2026-10", SHOPIFY_SHOP_DOMAIN: "brand-a.myshopify.com", SHOPIFY_ADMIN_ACCESS_TOKEN: "shpat_env", SHOPIFY_WEBHOOK_SECRET: "whsec_env" };

  it("adds active registry stores with their stored secrets, after the env stores", async () => {
    const secrets = createStoreSecrets({ store: createMemorySecretStore(), key: KEY, env });
    await secrets.set("my", { adminToken: "shpat_my", webhookSecret: "whsec_my" });
    const registry = createMemoryStoreRegistry();
    await registry.save(store());
    await registry.save(store({ key: "hk", shopDomain: "brand-hk.myshopify.com", status: "disabled" }));
    const stores = await intakeStores({ env, secrets, registry });
    expect(stores.map((s) => [s.key, s.shopDomain, s.apiVersion, s.accessToken, s.webhookSecret])).toEqual([
      ["default", "brand-a.myshopify.com", "2026-10", "shpat_env", "whsec_env"],
      ["my", "brand-my.myshopify.com", "2026-10", "shpat_my", "whsec_my"],
    ]);
  });

  it("skips a registry store without both secrets, or one that clashes with an env store", async () => {
    const secrets = createStoreSecrets({ store: createMemorySecretStore(), key: KEY, env });
    await secrets.set("my", { adminToken: "shpat_my" });
    await secrets.set("dup", { adminToken: "t", webhookSecret: "s" });
    const registry = createMemoryStoreRegistry();
    await registry.save(store());
    await registry.save(store({ key: "dup", shopDomain: "brand-a.myshopify.com" }));
    expect((await intakeStores({ env, secrets, registry })).map((s) => s.key)).toEqual(["default"]);
  });

  it("ignores the registry without an encrypted secret store", async () => {
    const registry = createMemoryStoreRegistry();
    await registry.save(store());
    expect((await intakeStores({ env, registry })).map((s) => s.key)).toEqual(["default"]);
  });
});
