import { describe, expect, it, vi } from "vitest";
import { attributeOrder } from "../attribution";
import { intakeStoresFromEnv, parseAttributionKey, type AttributionConfig } from "../config";
import { mapAdminOrder, metafieldRefsFor, orderFields, orderStatus } from "../order";
import { ATTRIBUTION, STORE_A, node } from "./helpers";

const refs = metafieldRefsFor([...ATTRIBUTION.rep, ...(ATTRIBUTION.sponsor ?? [])]);
const order = (over = {}) => mapAdminOrder(STORE_A.shopDomain, node(over), refs);

describe("intakeStoresFromEnv (N stores)", () => {
  const base = { SHOPIFY_API_VERSION: "2026-07" };

  it("reads one default store from the unprefixed vars", () => {
    expect(intakeStoresFromEnv({ ...base, SHOPIFY_SHOP_DOMAIN: "brand-a.myshopify.com", SHOPIFY_ADMIN_ACCESS_TOKEN: "t", SHOPIFY_WEBHOOK_SECRET: "s" }))
      .toEqual([{ key: "default", shopDomain: "brand-a.myshopify.com", accessToken: "t", apiVersion: "2026-07", webhookSecret: "s" }]);
    expect(intakeStoresFromEnv({})).toEqual([]);
  });

  it("reads every store listed in SHOPIFY_STORES, each with its own secret", () => {
    const stores = intakeStoresFromEnv({
      ...base, SHOPIFY_STORES: "us, hk, jp",
      SHOPIFY_US_SHOP_DOMAIN: "brand-us.myshopify.com", SHOPIFY_US_ADMIN_ACCESS_TOKEN: "tu", SHOPIFY_US_WEBHOOK_SECRET: "su",
      SHOPIFY_HK_SHOP_DOMAIN: "brand-hk.myshopify.com", SHOPIFY_HK_ADMIN_ACCESS_TOKEN: "th", SHOPIFY_HK_WEBHOOK_SECRET: "sh", SHOPIFY_HK_API_VERSION: "2026-10",
      SHOPIFY_JP_SHOP_DOMAIN: "brand-jp.myshopify.com", SHOPIFY_JP_ADMIN_ACCESS_TOKEN: "tj", SHOPIFY_JP_WEBHOOK_SECRET: "sj",
    });
    expect(stores.map((s) => [s.key, s.shopDomain, s.apiVersion, s.webhookSecret])).toEqual([
      ["us", "brand-us.myshopify.com", "2026-07", "su"], ["hk", "brand-hk.myshopify.com", "2026-10", "sh"], ["jp", "brand-jp.myshopify.com", "2026-07", "sj"],
    ]);
  });

  it("throws on a store without a webhook secret, an incomplete store or a duplicate domain", () => {
    expect(() => intakeStoresFromEnv({ ...base, SHOPIFY_SHOP_DOMAIN: "brand-a.myshopify.com", SHOPIFY_ADMIN_ACCESS_TOKEN: "t" })).toThrow(/webhook secret/);
    expect(() => intakeStoresFromEnv({ ...base, SHOPIFY_STORES: "us" })).toThrow(/SHOPIFY_US_SHOP_DOMAIN/);
    expect(() => intakeStoresFromEnv({
      ...base, SHOPIFY_STORES: "us,hk",
      SHOPIFY_US_SHOP_DOMAIN: "brand.myshopify.com", SHOPIFY_US_ADMIN_ACCESS_TOKEN: "t", SHOPIFY_US_WEBHOOK_SECRET: "s",
      SHOPIFY_HK_SHOP_DOMAIN: "brand.myshopify.com", SHOPIFY_HK_ADMIN_ACCESS_TOKEN: "t", SHOPIFY_HK_WEBHOOK_SECRET: "s",
    })).toThrow(/share a shop domain/);
  });
});

describe("attribution keys are config", () => {
  it("parses every kind of key, and rejects anything that could inject GraphQL", () => {
    expect(parseAttributionKey("customer_metafield:brand.rep_id")).toEqual({ from: "customer_metafield", namespace: "brand", key: "rep_id" });
    expect(parseAttributionKey("order_metafield:brand.sponsor_id")).toEqual({ from: "order_metafield", namespace: "brand", key: "sponsor_id" });
    expect(parseAttributionKey("note_attribute:sponsor_id")).toEqual({ from: "note_attribute", name: "sponsor_id" });
    expect(parseAttributionKey("tag:rep:")).toEqual({ from: "tag", prefix: "rep:" });
    expect(() => parseAttributionKey('customer_metafield:brand.x") { id } y: metafield(namespace: "a')).toThrow();
    expect(() => parseAttributionKey("email:x")).toThrow(/unknown kind/);
    expect(() => orderFields([{ owner: "order", namespace: 'a"', key: "b" }])).toThrow();
  });

  it("asks Shopify only for the configured metafields", () => {
    const fields = orderFields(refs);
    expect(fields).toContain('mf_0: metafield(namespace: "brand", key: "rep_id")');
    expect(fields).toContain('mf_1: metafield(namespace: "brand", key: "sponsor_id")');
    expect(fields.match(/metafield\(/g)).toHaveLength(3);
  });

  it("attributes the rep and sponsor from the first key with a value, recording which", async () => {
    expect(await attributeOrder(order(), ATTRIBUTION)).toEqual({ repDid: "1939099", repSource: "customer_metafield:brand.rep_id", sponsorRepDid: "1918963", sponsorSource: "order_metafield:brand.sponsor_id" });
    const viaCustomer = order({ mf_1: { value: null }, customer: { id: "gid://shopify/Customer/77", defaultEmailAddress: null, mf_0: { value: null }, mf_2: { value: "1700000" } } });
    expect(await attributeOrder(viaCustomer, ATTRIBUTION)).toEqual({ repDid: null, repSource: null, sponsorRepDid: "1700000", sponsorSource: "customer_metafield:brand.sponsor_id" });
  });

  it("reads note attributes and tags, and gives no attribution when they conflict", async () => {
    const config: AttributionConfig = { rep: [{ from: "note_attribute", name: "rep" }, { from: "tag", prefix: "rep:" }] };
    expect((await attributeOrder(order({ customAttributes: [{ key: "rep", value: "42" }] }), config)).repDid).toBe("42");
    expect((await attributeOrder(order({ tags: ["vip", "rep:43"] }), config)).repDid).toBe("43");
    expect((await attributeOrder(order({ customAttributes: [{ key: "rep", value: "42" }, { key: "rep", value: "44" }] }), config)).repDid).toBeNull();
    expect((await attributeOrder(order({ tags: ["rep:43", "rep:45"] }), config)).repDid).toBeNull();
  });

  it("ignores a value that isn't a RepDID", async () => {
    expect((await attributeOrder(order({ repId: "1939099; drop table" }), ATTRIBUTION)).repDid).toBeNull();
  });

  it("uses the brand's RepDID pattern, so a code like XX-P12345 never attributes", async () => {
    const digitsOnly = { ...ATTRIBUTION, repDidPattern: /^\d{1,12}$/ };
    expect(await attributeOrder(order({ repId: "XX-P12345", sponsorId: "XX-P1" }), ATTRIBUTION)).toMatchObject({ repDid: "XX-P12345" });
    expect(await attributeOrder(order({ repId: "XX-P12345", sponsorId: "XX-P1" }), digitsOnly)).toMatchObject({ repDid: null, sponsorRepDid: null });
    expect((await attributeOrder(order(), digitsOnly)).repDid).toBe("1939099");
  });

  it("never matches by email unless it's turned on", async () => {
    const findRepDidByEmail = vi.fn(async () => "1939099");
    const noKeys: AttributionConfig = { rep: [] };
    expect((await attributeOrder(order(), noKeys)).repDid).toBeNull();
    expect((await attributeOrder(order(), { ...noKeys, emailMatch: undefined })).repDid).toBeNull();
    expect(findRepDidByEmail).not.toHaveBeenCalled();
    expect(await attributeOrder(order(), { rep: [], emailMatch: { enabled: true, findRepDidByEmail } })).toMatchObject({ repDid: "1939099", repSource: "email" });
    expect(findRepDidByEmail).toHaveBeenCalledWith("rep@example.com");
  });
});

describe("orderStatus", () => {
  it.each([
    [{ cancelledAt: "2026-10-02T00:00:00Z", displayFinancialStatus: "REFUNDED" }, "cancelled"],
    [{ cancelledAt: null, displayFinancialStatus: "REFUNDED" }, "refunded"],
    [{ cancelledAt: null, displayFinancialStatus: "PARTIALLY_REFUNDED" }, "partially_refunded"],
    [{ cancelledAt: null, displayFinancialStatus: "PAID" }, "paid"],
    [{ cancelledAt: null, displayFinancialStatus: "VOIDED" }, "voided"],
    [{ cancelledAt: null, displayFinancialStatus: "PENDING" }, "open"],
  ])("%j → %s", (statuses, expected) => {
    expect(orderStatus(statuses)).toBe(expected);
  });
});
