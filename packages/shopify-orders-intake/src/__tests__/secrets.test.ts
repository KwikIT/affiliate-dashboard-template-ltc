// Encrypted store credentials (ported tests, see AVA-REVIEW.md), plus the package's wiring: the key from
// env, per-store env fallbacks, the cache, and stores resolved through intakeStores().
import { describe, expect, it, vi } from "vitest";
import { intakeStores, intakeStoresFromEnv } from "../config";
import { createDrizzleSecretStore } from "../drizzle/store";
import { createOrdersIntake } from "../intake";
import { createMemorySecretStore, createStoreSecrets, decryptSecret, encryptSecret, secretsKeyFromEnv, type SecretStore } from "../secrets";
import { ATTRIBUTION, STORE_A, STORES, fakeAdmin, node, pgliteDb, webhook } from "./helpers";

const TOKEN = "shpat_0123456789abcdefWXYZ";
const KEY = secretsKeyFromEnv({ SHOPIFY_SECRETS_KEY: "k".repeat(32) })!;
const OTHER_KEY = secretsKeyFromEnv({ SHOPIFY_SECRETS_KEY: "rotated-".repeat(4) })!;

const SECRET_STORES: [string, () => Promise<SecretStore>][] = [
  ["memory", async () => createMemorySecretStore()],
  ["postgres (drizzle + pglite)", async () => createDrizzleSecretStore(await pgliteDb())],
];

describe("secretsKeyFromEnv", () => {
  it("is off without SHOPIFY_SECRETS_KEY, and refuses a short key", () => {
    expect(secretsKeyFromEnv({})).toBeNull();
    expect(secretsKeyFromEnv({ SHOPIFY_SECRETS_KEY: "  " })).toBeNull();
    expect(() => secretsKeyFromEnv({ SHOPIFY_SECRETS_KEY: "short" })).toThrow(/32 characters/);
    expect(KEY).toHaveLength(32);
  });
});

describe("encryptSecret / decryptSecret", () => {
  it("round-trips and never stores the plain value", () => {
    const blob = encryptSecret(TOKEN, KEY);
    expect(blob).not.toContain(TOKEN);
    expect(blob).toMatch(/^v1:/);
    expect(decryptSecret(blob, KEY)).toBe(TOKEN);
  });

  it("fails to decrypt once the key changes, or when the value was tampered with", () => {
    const blob = encryptSecret(TOKEN, KEY);
    expect(() => decryptSecret(blob, OTHER_KEY)).toThrow();
    const [v, iv, tag, ct] = blob.split(":");
    const flipped = Buffer.from(ct, "base64");
    flipped[0] ^= 1;
    expect(() => decryptSecret([v, iv, tag, flipped.toString("base64")].join(":"), KEY)).toThrow();
    expect(() => decryptSecret("plain-text", KEY)).toThrow(/format/);
  });
});

describe.each(SECRET_STORES)("store secrets on %s", (_label, makeStore) => {
  async function setup(env: Record<string, string> = {}, key = KEY) {
    const store = await makeStore();
    return { store, secrets: createStoreSecrets({ store, key, env }) };
  }

  it("falls back to the store's env var when nothing is stored", async () => {
    const { secrets } = await setup({ SHOPIFY_ADMIN_ACCESS_TOKEN: "shpat_from_env_000000" });
    expect(await secrets.get("default", "adminToken")).toEqual({ value: "shpat_from_env_000000", source: "env" });
    expect(await secrets.get("us", "adminToken")).toEqual({ value: null, source: null });
  });

  it("prefers the stored value over env, per store, and clearing restores env", async () => {
    const { store, secrets } = await setup({ SHOPIFY_US_ADMIN_ACCESS_TOKEN: "shpat_from_env_000000" });
    await secrets.set("us", { adminToken: TOKEN }, "admin@example.com");
    expect(JSON.stringify(await store.readAll())).not.toContain(TOKEN);
    expect(await secrets.get("us", "adminToken")).toEqual({ value: TOKEN, source: "stored" });
    expect((await secrets.get("hk", "adminToken")).source).toBeNull();

    await secrets.set("us", { adminToken: null }, "admin@example.com");
    expect(await secrets.get("us", "adminToken")).toEqual({ value: "shpat_from_env_000000", source: "env" });
  });

  it("uses each store's own webhook secret env var as the fallback", async () => {
    const { secrets } = await setup({ SHOPIFY_WEBHOOK_SECRET: "whsec_default_env_0000", SHOPIFY_US_WEBHOOK_SECRET: "whsec_us_env_000000" });
    await secrets.set("hk", { webhookSecret: "whsec_hk_stored_0000" });
    expect(await secrets.get("default", "webhookSecret")).toEqual({ value: "whsec_default_env_0000", source: "env" });
    expect(await secrets.get("us", "webhookSecret")).toEqual({ value: "whsec_us_env_000000", source: "env" });
    expect(await secrets.get("hk", "webhookSecret")).toEqual({ value: "whsec_hk_stored_0000", source: "stored" });
  });

  it("falls back to env when the stored value can't be decrypted", async () => {
    const { store } = await setup();
    await createStoreSecrets({ store, key: KEY }).set("us", { adminToken: TOKEN });
    const rotated = createStoreSecrets({ store, key: OTHER_KEY, env: { SHOPIFY_US_ADMIN_ACCESS_TOKEN: "shpat_from_env_000000" } });
    expect(await rotated.get("us", "adminToken")).toEqual({ value: "shpat_from_env_000000", source: "env" });
    expect((await rotated.status(["us"])).us.adminToken.undecryptable).toBe(true);
  });

  it("reports source, last 4 and who set it, never the value", async () => {
    const { secrets } = await setup();
    await secrets.set("us", { adminToken: TOKEN }, "admin@example.com");
    const status = await secrets.status(["us"]);
    expect(status.us.adminToken).toMatchObject({ source: "stored", last4: "WXYZ", updatedBy: "admin@example.com", undecryptable: false });
    expect(status.us.webhookSecret.source).toBeNull();
    expect(JSON.stringify(status)).not.toContain(TOKEN);
  });

  it("sees a value another instance stored once the cache expires", async () => {
    const store = await makeStore();
    let clock = 0;
    const reader = createStoreSecrets({ store, key: KEY, cacheTtlMs: 30_000, now: () => clock });
    expect((await reader.get("us", "adminToken")).source).toBeNull();
    await createStoreSecrets({ store, key: KEY }).set("us", { adminToken: TOKEN });
    expect((await reader.get("us", "adminToken")).source).toBeNull();
    clock += 30_000;
    expect(await reader.get("us", "adminToken")).toEqual({ value: TOKEN, source: "stored" });
  });
});

describe("store secrets when the database can't be read", () => {
  it("falls back to env instead of failing", async () => {
    const broken: SecretStore = { readAll: vi.fn(async () => { throw new Error("db down"); }), put: vi.fn() };
    const secrets = createStoreSecrets({ store: broken, key: KEY, env: { SHOPIFY_ADMIN_ACCESS_TOKEN: "shpat_from_env_000000" } });
    expect(await secrets.get("default", "adminToken")).toEqual({ value: "shpat_from_env_000000", source: "env" });
  });
});

describe("intakeStores", () => {
  const env = {
    SHOPIFY_API_VERSION: "2026-07", SHOPIFY_STORES: "us,hk",
    SHOPIFY_US_SHOP_DOMAIN: "brand-us.myshopify.com", SHOPIFY_US_ADMIN_ACCESS_TOKEN: "shpat_env_us", SHOPIFY_US_WEBHOOK_SECRET: "whsec_env_us",
    // Only the domain in env: the token and webhook secret are stored encrypted.
    SHOPIFY_HK_SHOP_DOMAIN: "brand-hk.myshopify.com",
  };

  it("is exactly intakeStoresFromEnv without an encrypted store (env-only config keeps working)", async () => {
    const single = { SHOPIFY_API_VERSION: "2026-07", SHOPIFY_SHOP_DOMAIN: "brand-a.myshopify.com", SHOPIFY_ADMIN_ACCESS_TOKEN: "t", SHOPIFY_WEBHOOK_SECRET: "s" };
    expect(await intakeStores({ env: single })).toEqual(intakeStoresFromEnv(single));
    expect(await intakeStores({ env: single, secrets: null })).toEqual(intakeStoresFromEnv(single));
    await expect(intakeStores({ env: { ...env } })).rejects.toThrow(/SHOPIFY_HK_SHOP_DOMAIN/);
  });

  it("takes each store's token and webhook secret from the encrypted store first, env second", async () => {
    const secrets = createStoreSecrets({ store: createMemorySecretStore(), key: KEY, env });
    await secrets.set("hk", { adminToken: "shpat_stored_hk", webhookSecret: "whsec_stored_hk" });
    await secrets.set("us", { webhookSecret: "whsec_stored_us" });
    const stores = await intakeStores({ env, secrets });
    expect(stores.map((s) => [s.key, s.shopDomain, s.accessToken, s.webhookSecret])).toEqual([
      ["us", "brand-us.myshopify.com", "shpat_env_us", "whsec_stored_us"],
      ["hk", "brand-hk.myshopify.com", "shpat_stored_hk", "whsec_stored_hk"],
    ]);
  });

  it("refuses \"default\" as a listed store key", () => {
    expect(() => intakeStoresFromEnv({ ...env, SHOPIFY_STORES: "default" })).toThrow(/reserved/);
  });

  it.each(STORES)("verifies webhooks with the stored secret, not the env one (%s)", async (_label, makeStore) => {
    const store = await makeStore();
    const single = { SHOPIFY_API_VERSION: "2026-07", SHOPIFY_SHOP_DOMAIN: STORE_A.shopDomain, SHOPIFY_ADMIN_ACCESS_TOKEN: "t", SHOPIFY_WEBHOOK_SECRET: "env-secret" };
    const secrets = createStoreSecrets({ store: createMemorySecretStore(), key: KEY, env: single });
    await secrets.set("default", { webhookSecret: "stored-secret" });
    const admin = fakeAdmin(new Map([[node().id, node()]]));
    const intake = createOrdersIntake({ stores: () => intakeStores({ env: single, secrets }), adminClientFor: () => admin.client, store, attribution: ATTRIBUTION });

    const withEnvSecret = webhook("orders/create", { id: 5001 }, { ...STORE_A, webhookSecret: "env-secret" });
    expect((await intake.handleWebhook(withEnvSecret.raw, withEnvSecret.header)).status).toBe(401);
    expect(await store.getOrder(STORE_A.shopDomain, "5001")).toBeNull();

    const withStoredSecret = webhook("orders/create", { id: 5001 }, { ...STORE_A, webhookSecret: "stored-secret" });
    expect((await intake.handleWebhook(withStoredSecret.raw, withStoredSecret.header)).status).toBe(200);
    expect(await store.getOrder(STORE_A.shopDomain, "5001")).not.toBeNull();
  });
});
