import { describe, expect, it } from "vitest";
import { DEFAULT_ATTRIBUTE_NAMES as NAMES, oboConfig, oboTreeRule, storeUrlFor } from "../config";
import { OBO_REP_SOURCE, placedForMe, placedForOthers, summarizePlacedOrder } from "../orders";
import { scope } from "./helpers";

describe("oboConfig", () => {
  it("is null without a store URL", () => {
    expect(oboConfig({})).toBeNull();
  });

  it("reads the env and defaults to AVA's attribute names and the any-depth rule", () => {
    expect(oboConfig({ OBO_STORE_URL: "https://shop.example.com/", OBO_VALIDATE_SECRET: "s" })).toEqual({
      storeBaseUrl: "https://shop.example.com/",
      storeUrlsByMarket: {},
      treeRule: "any",
      validateSecret: "s",
      attributes: NAMES,
    });
  });

  it("takes brand attribute names and the direct-only rule", () => {
    const config = oboConfig({ OBO_STORE_URL: "https://shop.example.com/", OBO_TREE_RULE: "direct" }, { type: "_t" });
    expect(config?.treeRule).toBe("direct");
    expect(config?.attributes).toEqual({ ...NAMES, type: "_t" });
  });

  it("reads per-market store URLs", () => {
    const config = oboConfig({ OBO_STORE_URL: "https://shop-{market}.example.com/", OBO_STORE_URL_gb: "https://uk.example.com/", OBO_STORE_URL_XYZ: "https://x/" })!;
    expect(config.storeUrlsByMarket).toEqual({ GB: "https://uk.example.com/" });
    expect(storeUrlFor(config, "us")).toBe("https://shop-us.example.com/");
    expect(storeUrlFor(config, "GB")).toBe("https://uk.example.com/");
    expect(storeUrlFor(config, null)).toBeNull();
    expect(storeUrlFor(config, "USA")).toBeNull();
    expect(storeUrlFor({ storeBaseUrl: "https://one.example.com/", storeUrlsByMarket: {} }, null)).toBe("https://one.example.com/");
  });

  it.each([{ OBO_STORE_URL: "shop.example.com" }, { OBO_STORE_URL: "https://x", OBO_STORE_URL_US: "shop-us" }, { OBO_STORE_URL: "https://x", OBO_TREE_RULE: "upline" }])("throws on a bad value (%o)", (env) => {
    expect(() => oboConfig(env)).toThrow();
  });
});

describe("listing predicates", () => {
  it("placed for others: the scope's rep as the configured payer attribute", () => {
    expect(placedForOthers(scope(" PAYER "), { ...NAMES, payerRepDid: "_payer" })).toEqual({
      kind: "contains",
      column: "noteAttributes",
      value: [{ name: "_payer", value: "PAYER" }],
      shape: "placedForOthers",
    });
  });

  it("placed for me: the scope's own orders that OBO attributed", () => {
    expect(placedForMe(scope("R2"))).toEqual({ predicate: { kind: "eq", column: "rep", value: "R2", shape: "own" }, repSource: OBO_REP_SOURCE });
  });

  it("refuses an empty RepDID rather than matching everything", () => {
    expect(() => scope("")).toThrow();
  });
});

describe("oboTreeRule", () => {
  it("reads OBO_TREE_RULE without a store URL", () => {
    expect(oboTreeRule({})).toBe("any");
    expect(oboTreeRule({ OBO_TREE_RULE: " Direct " })).toBe("direct");
    expect(() => oboTreeRule({ OBO_TREE_RULE: "upline" })).toThrow();
  });
});

describe("summarizePlacedOrder", () => {
  it("reads the type from the configured key", () => {
    const order = [
      { name: "__netfi_obo_type", value: "obo" },
      { name: "__netfi_obo_recipient_uuid", value: "uuid-r2" },
      { name: "__netfi_obo_recipient_name", value: "Wei Li" },
      { name: "__obo_payer_rep_did", value: "PAYER" },
    ];
    expect(summarizePlacedOrder(order, NAMES, "Customer")).toEqual({ type: "OBO", recipientName: "Wei Li" });
  });

  it("falls back to the order's customer name", () => {
    expect(summarizePlacedOrder([], NAMES, "Customer")).toEqual({ type: null, recipientName: "Customer" });
  });
});
