import { describe, expect, it } from "vitest";
import { newuAttributionKeys } from "../ordersIntake";

describe("Shopify attribution keys from env", () => {
  it("defaults to NEWU's apex.rep_id / apex.sponsor_id", () => {
    expect(newuAttributionKeys({})).toEqual({
      rep: [{ from: "customer_metafield", namespace: "apex", key: "rep_id" }],
      sponsor: [{ from: "order_metafield", namespace: "apex", key: "sponsor_id" }, { from: "customer_metafield", namespace: "apex", key: "sponsor_id" }],
    });
  });

  it("reads a client's own keys, in order", () => {
    const keys = newuAttributionKeys({ SHOPIFY_REP_ATTRIBUTION_KEY: " customer_metafield:custom.rep_id, note_attribute:rep_id ,tag:rep-", SHOPIFY_SPONSOR_ATTRIBUTION_KEY: "" });
    expect(keys.rep).toEqual([
      { from: "customer_metafield", namespace: "custom", key: "rep_id" },
      { from: "note_attribute", name: "rep_id" },
      { from: "tag", prefix: "rep-" },
    ]);
    expect(keys.sponsor).toHaveLength(2);
  });

  it("refuses a malformed value instead of falling back", () => {
    expect(() => newuAttributionKeys({ SHOPIFY_REP_ATTRIBUTION_KEY: "custom.rep_id" })).toThrow(expect.objectContaining({ code: "NOT_CONFIGURED" }));
  });
});
