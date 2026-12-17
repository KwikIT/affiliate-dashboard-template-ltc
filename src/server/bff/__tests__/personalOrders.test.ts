import { describe, expect, it } from "vitest";
import type { ShopifyAdminClient } from "@kwikit/shopify-admin-client";
import { loadPersonalOrders, orderStatus, orderType, toOrderRow, type ShopifyOrder } from "../loaders/personalOrders";

const rep = { repId: "1939099", email: "rep@example.com", name: "Alex Morgan" };

const money = (amount: string) => ({ shopMoney: { amount } });

function order(overrides: Partial<ShopifyOrder> = {}): ShopifyOrder {
  return {
    id: "gid://shopify/Order/5551",
    name: "#1440",
    createdAt: "2026-10-01T15:00:00Z",
    cancelledAt: null,
    tags: [],
    sourceName: "web",
    displayFinancialStatus: "PAID",
    displayFulfillmentStatus: "UNFULFILLED",
    subtotalPriceSet: money("90.00"),
    totalShippingPriceSet: money("5.00"),
    totalTaxSet: money("7.20"),
    totalPriceSet: { shopMoney: { amount: "102.20", currencyCode: "HKD" } },
    shippingAddress: { name: "Alex Morgan", address1: "1 Main St", address2: "Apt 2", city: "Lehi", provinceCode: "UT", zip: "84043", countryCodeV2: "US" },
    fulfillments: [],
    transactions: [{ kind: "SALE", status: "SUCCESS", gateway: "shopify_payments", paymentDetails: { company: "Visa", number: "•••• •••• •••• 4242" } }],
    lineItems: { nodes: [{ sku: "NU-TA-001", name: "Tahitian Noni", quantity: 2, originalUnitPriceSet: money("45.00") }] },
    ...overrides,
  };
}

// A client stub: answers the loader's two queries (customer by email, then pages of orders).
function stubClient(customerId: string | null, pages: ShopifyOrder[][]) {
  const calls: (string | null | undefined)[] = [];
  const searches: unknown[] = [];
  const client = {
    ping: async () => ({ shopName: "stub" }),
    query: async (gql: string, variables: Record<string, unknown> = {}) => {
      if (gql.includes("CustomerByEmail")) {
        searches.push(variables.query);
        return { customers: { nodes: customerId ? [{ id: customerId }] : [] } };
      }
      const after = variables.after as string | null;
      calls.push(after);
      const i = after ? Number(after) : 0;
      return { customer: { orders: { nodes: pages[i], pageInfo: { hasNextPage: i + 1 < pages.length, endCursor: i + 1 < pages.length ? String(i + 1) : null } } } };
    },
  } as unknown as ShopifyAdminClient;
  return { client, calls, searches };
}

const customerId = "gid://shopify/Customer/1";

describe("Personal Orders loader (API27)", () => {
  it("maps a Shopify order to an order row", () => {
    const row = toOrderRow(order({ fulfillments: [{ trackingInfo: [{ company: "UPS", number: "1Z999", url: null }] }], displayFulfillmentStatus: "FULFILLED" }), rep, "2026-10-11T15:00:00Z");
    expect(row).toMatchObject({
      id: "5551", number: "1440", date: "2026-10-01T15:00:00Z", ageDays: 10,
      type: "Personal", status: "Shipped",
      buyerId: "1939099", buyerName: "Alex Morgan", ownerRepId: "1939099",
      subtotal: 90, shipping: 5, tax: 7.2, total: 102.2, currency: "HKD",
      qv: null, cv: null,
      items: [{ sku: "NU-TA-001", name: "Tahitian Noni", qty: 2, price: 45, qv: null, cv: null }],
      shipTo: { line1: "1 Main St, Apt 2", city: "Lehi", state: "UT", zip: "84043", country: "US" },
      payment: { brand: "Visa", last4: "4242" },
      tracking: "1Z999", carrier: "UPS", market: "US",
    });
  });

  it("falls back to the gateway name when the payment wasn't a card", () => {
    const row = toOrderRow(order({ transactions: [{ kind: "SALE", status: "SUCCESS", gateway: "manual", paymentDetails: null }] }), rep, "2026-10-01T15:00:00Z");
    expect(row.payment).toEqual({ brand: "manual", last4: "" });
  });

  it.each([
    [{ displayFinancialStatus: "PENDING", displayFulfillmentStatus: "UNFULFILLED" }, "Processing"],
    [{ displayFinancialStatus: "PAID", displayFulfillmentStatus: "UNFULFILLED" }, "Posted"],
    [{ displayFinancialStatus: "PAID", displayFulfillmentStatus: "PARTIALLY_FULFILLED" }, "Shipped"],
    [{ displayFinancialStatus: "REFUNDED", displayFulfillmentStatus: "FULFILLED" }, "Returned"],
    [{ cancelledAt: "2026-10-02T00:00:00Z" }, "Void"],
  ] as const)("maps Shopify statuses %j to %s", (statuses, expected) => {
    expect(orderStatus({ cancelledAt: null, displayFinancialStatus: null, displayFulfillmentStatus: "UNFULFILLED", ...statuses })).toBe(expected);
  });

  it.each([
    [{ tags: ["Autoship"], sourceName: "web" }, "Autoship"],
    [{ tags: [], sourceName: "subscription_contract" }, "Autoship"],
    [{ tags: ["enrollment"], sourceName: "web" }, "Enrollment"],
    [{ tags: ["vip"], sourceName: "web" }, "Personal"],
  ])("reads the order type from %j", (markers, expected) => {
    expect(orderType(markers)).toBe(expected);
  });

  it("follows every page, leaves out cancelled orders and counts statuses", async () => {
    const stub = stubClient(customerId, [
      [order({ id: "gid://shopify/Order/1" }), order({ id: "gid://shopify/Order/2", cancelledAt: "2026-10-02T00:00:00Z" })],
      [order({ id: "gid://shopify/Order/3", displayFinancialStatus: "PENDING" })],
    ]);
    const result = await loadPersonalOrders(rep, stub.client);
    expect(stub.calls).toEqual([null, "1"]);
    expect(result.orders.map((o) => o.id)).toEqual(["1", "3"]);
    expect(result.statusCounts).toEqual({ Processing: 1, Posted: 1, Shipped: 0, Returned: 0, Void: 0 });
    expect(result.totals).toEqual({ count: 2, lastOrder: "2026-10-01T15:00:00Z", currency: "HKD", nextAutoship: null });
  });

  it("returns an empty history when the rep has no Shopify customer", async () => {
    const result = await loadPersonalOrders(rep, stubClient(null, []).client);
    expect(result.orders).toEqual([]);
    expect(result.totals.count).toBe(0);
  });

  it("searches Shopify for the rep's own email only, quoted and lowercased", async () => {
    const stub = stubClient(null, []);
    await loadPersonalOrders({ ...rep, email: ' Rep"x@Example.com ' }, stub.client);
    expect(stub.searches).toEqual(['email:"rep\\"x@example.com"']);
  });

  it("returns an empty history without calling Shopify when the session has no email", async () => {
    const stub = stubClient(customerId, [[order()]]);
    expect((await loadPersonalOrders({ ...rep, email: null }, stub.client)).orders).toEqual([]);
    expect(stub.calls).toEqual([]);
  });

  it("reports NOT_CONFIGURED without Shopify env vars", async () => {
    const saved = { ...process.env };
    delete process.env.SHOPIFY_SHOP_DOMAIN;
    try {
      await expect(loadPersonalOrders(rep)).rejects.toMatchObject({ code: "NOT_CONFIGURED", upstream: "shopify" });
    } finally {
      process.env = saved;
    }
  });
});
