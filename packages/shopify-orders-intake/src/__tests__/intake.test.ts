import { afterEach, describe, expect, it, vi } from "vitest";
import type { AdminOrderNode } from "../order";
import { createOrdersIntake, sanitizeFlowJson } from "../intake";
import type { OrderStore } from "../store";
import { ATTRIBUTION, STORE_A, STORE_B, STORES, fakeAdmin, headers, node, sign, webhook } from "./helpers";

afterEach(() => vi.restoreAllMocks());

function setup(store: OrderStore, orders: AdminOrderNode[] = [node()], pages: AdminOrderNode[][] = []) {
  const byId = new Map(orders.map((o) => [o.id, o]));
  const admin = fakeAdmin(byId, pages);
  const intake = createOrdersIntake({ stores: [STORE_A, STORE_B], adminClientFor: () => admin.client, store, attribution: ATTRIBUTION });
  return { intake, admin, byId };
}

describe.each(STORES)("orders intake on %s", (_label, makeStore) => {
  describe("verification: nothing is written before a webhook verifies", () => {
    it.each([
      ["no HMAC", (raw: string) => headers({ "X-Shopify-Topic": "orders/create", "X-Shopify-Shop-Domain": STORE_A.shopDomain }), "bad_signature"],
      ["a wrong HMAC", (raw: string) => headers({ "X-Shopify-Topic": "orders/create", "X-Shopify-Shop-Domain": STORE_A.shopDomain, "X-Shopify-Hmac-Sha256": sign(raw, "not-the-secret") }), "bad_signature"],
      ["another store's secret", (raw: string) => headers({ "X-Shopify-Topic": "orders/create", "X-Shopify-Shop-Domain": STORE_A.shopDomain, "X-Shopify-Hmac-Sha256": sign(raw, STORE_B.webhookSecret) }), "bad_signature"],
      ["an unknown shop", (raw: string) => headers({ "X-Shopify-Topic": "orders/create", "X-Shopify-Shop-Domain": "evil.myshopify.com", "X-Shopify-Hmac-Sha256": sign(raw, STORE_A.webhookSecret) }), "unknown_shop"],
      ["a Flow token while Flow is off", (_raw: string) => headers({ "X-Shopify-Shop-Domain": STORE_A.shopDomain, Authorization: "Bearer anything" }), "bad_signature"],
    ])("rejects %s with 401, without calling Shopify or writing", async (_case, makeHeaders, reason) => {
      const store = await makeStore();
      const { intake, admin } = setup(store);
      const raw = JSON.stringify({ id: 5001 });
      const result = await intake.handleWebhook(raw, makeHeaders(raw));
      expect(result).toMatchObject({ status: 401, body: { ok: false, reason } });
      expect(admin.calls).toHaveLength(0);
      expect(await store.getOrder(STORE_A.shopDomain, "5001")).toBeNull();
    });

    it("rejects a body changed after signing", async () => {
      const store = await makeStore();
      const { intake } = setup(store);
      const { raw, header } = webhook("orders/create", { id: 5001 }, STORE_A);
      expect((await intake.handleWebhook(raw.replace("5001", "5002"), header)).status).toBe(401);
      expect(await store.getOrder(STORE_A.shopDomain, "5002")).toBeNull();
    });

    it("refuses a signed body that isn't JSON instead of storing a stub", async () => {
      const store = await makeStore();
      const { intake, admin } = setup(store);
      const raw = '{"id": 5001, "total":';
      const result = await intake.handleWebhook(raw, headers({ "X-Shopify-Topic": "orders/create", "X-Shopify-Shop-Domain": STORE_A.shopDomain, "X-Shopify-Hmac-Sha256": sign(raw, STORE_A.webhookSecret) }));
      expect(result).toMatchObject({ status: 400, body: { reason: "invalid_json" } });
      expect(admin.calls).toHaveLength(0);
    });

    it("acknowledges topics it doesn't handle without reading the order", async () => {
      const store = await makeStore();
      const { intake, admin } = setup(store);
      const { raw, header } = webhook("customers/create", { id: 5001 }, STORE_A);
      expect(await intake.handleWebhook(raw, header)).toMatchObject({ status: 200, body: { reason: "ignored_topic" } });
      expect(admin.calls).toHaveLength(0);
    });
  });

  describe("orders, cancellations and refunds", () => {
    it("stores an order from orders/create, read fresh from the Admin API", async () => {
      const store = await makeStore();
      const { intake, admin } = setup(store);
      const { raw, header } = webhook("orders/create", { id: 5001, total_price: "999999.00" }, STORE_A);
      expect(await intake.handleWebhook(raw, header)).toMatchObject({ status: 200, body: { ok: true, shopifyOrderId: "5001" } });
      expect(admin.calls[0].variables).toEqual({ id: "gid://shopify/Order/5001" });
      const stored = await store.getOrder(STORE_A.shopDomain, "5001");
      // The webhook body's numbers are never used: the Admin API read is the truth.
      expect(stored).toMatchObject({ name: "#1001", status: "paid", totalPrice: "100.00", totalRefunded: "0.00", repDid: "1939099", sponsorRepDid: "1918963", customerEmail: "rep@example.com", volume: null });
    });

    it("updates status and refund totals on each event", async () => {
      const store = await makeStore();
      const { intake, byId } = setup(store);
      const create = webhook("orders/create", { id: 5001 }, STORE_A);
      await intake.handleWebhook(create.raw, create.header);

      byId.set("gid://shopify/Order/5001", node({
        updatedAt: "2026-10-03T10:00:00Z",
        displayFinancialStatus: "PARTIALLY_REFUNDED",
        currentTotalPriceSet: { shopMoney: { amount: "60.00", currencyCode: "USD" } },
        totalRefundedSet: { shopMoney: { amount: "40.00", currencyCode: "USD" } },
        refunds: [{ id: "gid://shopify/Refund/31", createdAt: "2026-10-03T10:00:00Z", totalRefundedSet: { shopMoney: { amount: "40.00", currencyCode: "USD" } } }],
      }));
      const refund = webhook("refunds/create", { id: 31, order_id: 5001 }, STORE_A);
      await intake.handleWebhook(refund.raw, refund.header);
      expect(await store.getOrder(STORE_A.shopDomain, "5001")).toMatchObject({
        status: "partially_refunded", currentTotalPrice: "60.00", totalRefunded: "40.00", refunds: [{ id: "31", createdAt: "2026-10-03T10:00:00.000Z", amount: "40.00" }],
      });

      byId.set("gid://shopify/Order/5001", node({ updatedAt: "2026-10-04T10:00:00Z", cancelledAt: "2026-10-04T10:00:00Z", displayFinancialStatus: "REFUNDED", totalRefundedSet: { shopMoney: { amount: "100.00", currencyCode: "USD" } } }));
      const cancel = webhook("orders/cancelled", { id: 5001 }, STORE_A);
      await intake.handleWebhook(cancel.raw, cancel.header);
      expect(await store.getOrder(STORE_A.shopDomain, "5001")).toMatchObject({ status: "cancelled", totalRefunded: "100.00", cancelledAt: "2026-10-04T10:00:00.000Z" });
    });

    it("ignores an older event that arrives after a newer one", async () => {
      const store = await makeStore();
      const { intake, byId } = setup(store);
      byId.set("gid://shopify/Order/5001", node({ updatedAt: "2026-10-05T00:00:00Z", displayFinancialStatus: "REFUNDED" }));
      await store.upsertOrder((await import("../order")).mapAdminOrder(STORE_A.shopDomain, byId.get("gid://shopify/Order/5001")!, []), { repDid: null, repSource: null, sponsorRepDid: null, sponsorSource: null });
      expect(await store.upsertOrder((await import("../order")).mapAdminOrder(STORE_A.shopDomain, node({ updatedAt: "2026-10-01T00:00:00Z" }), []), { repDid: null, repSource: null, sponsorRepDid: null, sponsorSource: null })).toBe(false);
      expect((await store.getOrder(STORE_A.shopDomain, "5001"))?.status).toBe("refunded");
    });

    it("keeps an attribution once stored", async () => {
      const store = await makeStore();
      const { intake, byId } = setup(store);
      const create = webhook("orders/create", { id: 5001 }, STORE_A);
      await intake.handleWebhook(create.raw, create.header);
      byId.set("gid://shopify/Order/5001", node({ updatedAt: "2026-10-02T00:00:00Z", repId: "555", sponsorId: null }));
      const update = webhook("orders/updated", { id: 5001 }, STORE_A);
      await intake.handleWebhook(update.raw, update.header);
      expect(await store.getOrder(STORE_A.shopDomain, "5001")).toMatchObject({ repDid: "1939099", sponsorRepDid: "1918963" });
    });

    it("answers 503 when Shopify can't be read, so Shopify retries", async () => {
      const store = await makeStore();
      const { intake, admin } = setup(store);
      vi.spyOn(admin.client, "query").mockRejectedValue(new Error("down"));
      const { raw, header } = webhook("orders/create", { id: 5001 }, STORE_A);
      expect(await intake.handleWebhook(raw, header)).toMatchObject({ status: 503, body: { reason: "retry_later" } });
      expect(await store.getOrder(STORE_A.shopDomain, "5001")).toBeNull();
    });
  });

  describe("multi-store", () => {
    it("verifies each webhook with its own store's secret and stores it under that store", async () => {
      const store = await makeStore();
      const { intake } = setup(store);
      const b = webhook("orders/create", { id: 5001 }, STORE_B);
      expect((await intake.handleWebhook(b.raw, b.header)).status).toBe(200);
      expect(await store.getOrder(STORE_B.shopDomain, "5001")).not.toBeNull();
      expect(await store.getOrder(STORE_A.shopDomain, "5001")).toBeNull();
    });
  });

  describe("re-sync", () => {
    const pages = [
      [node({ id: "gid://shopify/Order/1", name: "#1" }), node({ id: "gid://shopify/Order/2", name: "#2" })],
      [node({ id: "gid://shopify/Order/3", name: "#3" })],
      [node({ id: "gid://shopify/Order/4", name: "#4" })],
    ];

    it("pages through every order, filtered by date, and clears the cursor at the end", async () => {
      const store = await makeStore();
      const { intake, admin } = setup(store, [], pages);
      const results = [await intake.syncPage("a", { since: "2026-10-01" }), await intake.syncPage("a"), await intake.syncPage("a")];
      expect(results.map((r) => [r.ingested, r.hasMore])).toEqual([[2, true], [1, true], [1, false]]);
      expect(admin.calls.map((c) => [c.variables.after, c.variables.query])).toEqual([[null, "created_at:>=2026-10-01"], ["1", "created_at:>=2026-10-01"], ["2", "created_at:>=2026-10-01"]]);
      expect(await store.getSyncCursor(STORE_A.shopDomain)).toEqual({ cursor: null, since: null });
    });

    it("resumes from the saved cursor after a failed page", async () => {
      const store = await makeStore();
      const { intake, admin } = setup(store, [], pages);
      await intake.syncPage("a", { since: "2026-10-01" });
      admin.failOn(1);
      await expect(intake.syncPage("a")).rejects.toThrow();
      expect(await store.getSyncCursor(STORE_A.shopDomain)).toEqual({ cursor: "1", since: "2026-10-01" });
      admin.failOn(null);
      expect(await intake.syncPage("a")).toMatchObject({ ingested: 1, cursor: "2" });
      expect(admin.calls.at(-1)?.variables.after).toBe("1");
    });

    it("is idempotent: syncing twice stores each order once, unchanged", async () => {
      const store = await makeStore();
      const { intake } = setup(store, [], pages);
      for (let pass = 0; pass < 2; pass++) {
        await intake.syncPage("a", { since: "2026-10-01" });
        while ((await intake.syncPage("a")).hasMore);
      }
      for (const id of ["1", "2", "3", "4"]) expect((await store.getOrder(STORE_A.shopDomain, id))?.name).toBe(`#${id}`);
      expect(await store.listOrdersNeedingVolume(STORE_A.shopDomain, 100)).toHaveLength(4);
    });

    it("records an order that fails inside a page, and stores it on the next run although the cursor moved on", async () => {
      const store = await makeStore();
      const { intake, admin, byId } = setup(store, [], pages);
      // Order 2 still exists in Shopify, so the retry can read it by id.
      byId.set("gid://shopify/Order/2", pages[0][1]);
      let failing = true;
      const upsert = store.upsertOrder.bind(store);
      vi.spyOn(store, "upsertOrder").mockImplementation(async (order, attribution) => {
        if (failing && order.shopifyOrderId === "2") throw new Error("db hiccup");
        return upsert(order, attribution);
      });

      expect(await intake.syncPage("a", { since: "2026-10-01" })).toMatchObject({ ingested: 1, failed: 1, cursor: "1" });
      while ((await intake.syncPage("a")).hasMore);
      expect(await store.getSyncCursor(STORE_A.shopDomain)).toEqual({ cursor: null, since: null });
      expect(await store.getOrder(STORE_A.shopDomain, "2")).toBeNull();
      expect(await store.listSyncFailures(STORE_A.shopDomain, 10)).toMatchObject([{ shopifyOrderId: "2", code: "INTERNAL", attempts: 1 }]);

      // Next run, still failing: kept, with one more attempt.
      expect(await intake.retryFailedOrders("a")).toEqual({ retried: 1, failed: 1 });
      expect(await store.listSyncFailures(STORE_A.shopDomain, 10)).toMatchObject([{ shopifyOrderId: "2", attempts: 2 }]);

      // The run after: stored, read fresh by id, and cleared.
      failing = false;
      expect(await intake.retryFailedOrders("a")).toEqual({ retried: 1, failed: 0 });
      expect(admin.calls.at(-1)?.variables).toEqual({ id: "gid://shopify/Order/2" });
      expect((await store.getOrder(STORE_A.shopDomain, "2"))?.name).toBe("#2");
      expect(await store.listSyncFailures(STORE_A.shopDomain, 10)).toEqual([]);
      expect(await intake.retryFailedOrders("a")).toEqual({ retried: 0, failed: 0 });
    });

    it("keeps the cursor when even the failure can't be recorded, so the page is read again", async () => {
      const store = await makeStore();
      const { intake } = setup(store, [], pages);
      await intake.syncPage("a", { since: "2026-10-01" });
      vi.spyOn(store, "upsertOrder").mockRejectedValue(new Error("db down"));
      vi.spyOn(store, "recordSyncFailure").mockRejectedValue(new Error("db down"));
      await expect(intake.syncPage("a")).rejects.toThrow("db down");
      vi.restoreAllMocks();
      expect(await store.getSyncCursor(STORE_A.shopDomain)).toEqual({ cursor: "1", since: "2026-10-01" });
      expect(await intake.syncPage("a")).toMatchObject({ ingested: 1, failed: 0, cursor: "2" });
      expect((await store.getOrder(STORE_A.shopDomain, "3"))?.name).toBe("#3");
    });

    it("refuses an unknown store or a malformed date", async () => {
      const store = await makeStore();
      const { intake } = setup(store, [], pages);
      await expect(intake.syncPage("zz")).rejects.toMatchObject({ code: "BAD_REQUEST" });
      await expect(intake.syncPage("a", { since: "Oct 1" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });
  });
});

describe("Shopify Flow (off unless a token is configured)", () => {
  it.each(STORES)("rejects a wrong Flow token with 401 while Flow is on, without calling Shopify or writing (%s)", async (_label, makeStore) => {
    const store = await makeStore();
    const admin = fakeAdmin(new Map([[node().id, node()]]));
    const intake = createOrdersIntake({ stores: [STORE_A], adminClientFor: () => admin.client, store, attribution: ATTRIBUTION, flowToken: "flow-token" });
    const raw = '{"order_id": "gid://shopify/Order/5001"}';
    for (const authorization of ["Bearer wrong-token", "Bearer flow-token-extra", "flow-token", "Bearer "]) {
      const result = await intake.handleWebhook(raw, headers({ "X-Shopify-Shop-Domain": STORE_A.shopDomain, Authorization: authorization }));
      expect(result, authorization).toMatchObject({ status: 401, body: { ok: false, reason: "bad_signature" } });
    }
    expect(admin.calls).toHaveLength(0);
    expect(await store.getOrder(STORE_A.shopDomain, "5001")).toBeNull();
  });

  it("accepts a Flow post with the bearer token and repairs Flow's broken JSON", async () => {
    const store = await STORES[0][1]();
    const admin = fakeAdmin(new Map([[node().id, node()]]));
    const intake = createOrdersIntake({ stores: [STORE_A], adminClientFor: () => admin.client, store, attribution: ATTRIBUTION, flowToken: "flow-token" });
    const raw = '{"order_id": "gid://shopify/Order/5001", "order_number": , "total": 1';
    const result = await intake.handleWebhook(raw, headers({ "X-Shopify-Shop-Domain": STORE_A.shopDomain, Authorization: "Bearer flow-token" }));
    expect(result).toMatchObject({ status: 200, body: { shopifyOrderId: "5001" } });
    expect(sanitizeFlowJson('{"a": , "b": [1,]')).toBe('{"a": null, "b": [1]}');
  });
});
