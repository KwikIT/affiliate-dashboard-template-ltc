import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { IntegrationReference, InventoryPrice, OrderLineItem } from "@kwikit/bydesign-client";
import { byDesignVolume } from "../bydesignVolume";
import { createOrdersIntake } from "../intake";
import { mapAdminOrder } from "../order";
import { chainVolumeResolvers, volumeInput, type VolumeInput, type VolumeResolver } from "../volume";
import { ATTRIBUTION, STORE_A, STORES, fakeAdmin, node, webhook } from "./helpers";

const vols = (v1: number, v2: number) => ({ volume1: v1, volume2: v2, volume3: 0, volume4: 0 });
const line = (over: Partial<OrderLineItem> = {}): OrderLineItem => ({ orderId: 9001, orderDetailId: 1, parentOrderDetailId: null, productId: "1001", description: "Noni", quantity: 2, ...vols(60, 50), ...over });
const price = (over: Partial<InventoryPrice> = {}): InventoryPrice => ({ productId: "1001", rankPriceTypeId: 22, rankTypeId: 5, priceType: "Wholesale", web: true, autoShip: true, startDate: "2000-01-01T00:00:00", endDate: "9999-12-31T00:00:00", ...vols(30, 25), ...over });

function byDesign({ refs = [] as IntegrationReference[], lines = [] as OrderLineItem[], prices = {} as Record<string, InventoryPrice[]> } = {}) {
  return {
    getIntegrationReferences: vi.fn(async () => refs),
    getOrderLineItems: vi.fn(async () => lines),
    getInventoryPrices: vi.fn(async (productId: string) => prices[productId] ?? []),
  };
}

const input = (over: Partial<VolumeInput> = {}): VolumeInput => ({ shopDomain: STORE_A.shopDomain, shopifyOrderId: "5001", orderName: "#1001", orderedAt: "2026-10-01T10:00:00Z", lines: [{ sku: "1001", quantity: 2 }], sourceName: "web", tags: [], metafields: {}, ...over });
// A brand mapping where Volume1 is CV and Volume2 is QV.
const COLUMNS = { cv: "volume1", qv: "volume2" } as const;

describe("volume never comes from a price", () => {
  it("gives resolvers no money fields to work with", () => {
    const seen = volumeInput(mapAdminOrder(STORE_A.shopDomain, node(), []));
    expect(JSON.stringify(seen)).not.toMatch(/price|amount|total|refund|currency/i);
    expect(seen).toEqual({ shopDomain: STORE_A.shopDomain, shopifyOrderId: "5001", orderName: "#1001", orderedAt: "2026-10-01T10:00:00.000Z", lines: [{ sku: "1001", quantity: 2 }], sourceName: "web", tags: [], metafields: {} });
  });

  it("has no code that sets qv or cv from a price, amount or total", () => {
    const dir = join(__dirname, "..");
    const files = [...readdirSync(dir), ...readdirSync(join(dir, "drizzle")).map((f) => `drizzle/${f}`)].filter((f) => f.endsWith(".ts"));
    for (const file of files) {
      const code = readFileSync(join(dir, file), "utf8").replace(/\/\/.*$/gm, "");
      expect(code, file).not.toMatch(/\b(qv|cv)\b[^\n;]*[:=][^\n;]*(price|amount|total)/i);
    }
  });

  it.each(STORES)("stores no volume without a resolver, even though the order has prices (%s)", async (_label, makeStore) => {
    const store = await makeStore();
    const admin = fakeAdmin(new Map([[node().id, node()]]));
    const intake = createOrdersIntake({ stores: [STORE_A], adminClientFor: () => admin.client, store, attribution: ATTRIBUTION });
    const { raw, header } = webhook("orders/create", { id: 5001 }, STORE_A);
    await (await intake.handleWebhook(raw, header)).background?.();
    expect((await store.getOrder(STORE_A.shopDomain, "5001"))?.volume).toBeNull();
  });

  it.each(STORES)("stores the resolver's volume with its source, after the response (%s)", async (_label, makeStore) => {
    const store = await makeStore();
    const admin = fakeAdmin(new Map([[node().id, node()]]));
    const resolver: VolumeResolver = vi.fn(async () => ({ qv: 50, cv: 60, source: "bydesign_order" as const, detail: { byDesignOrderId: 9001 } }));
    const intake = createOrdersIntake({ stores: [STORE_A], adminClientFor: () => admin.client, store, attribution: ATTRIBUTION, volume: resolver });
    const { raw, header } = webhook("orders/create", { id: 5001 }, STORE_A);
    const result = await intake.handleWebhook(raw, header);
    expect((await store.getOrder(STORE_A.shopDomain, "5001"))?.volume).toBeNull();
    await result.background?.();
    expect((await store.getOrder(STORE_A.shopDomain, "5001"))?.volume).toMatchObject({ qv: 50, cv: 60, source: "bydesign_order", detail: { byDesignOrderId: 9001 } });
    expect(await store.listOrdersNeedingVolume(STORE_A.shopDomain, 10)).toHaveLength(0);
  });
});

describe("byDesignVolume", () => {
  it("uses the ByDesign order's recorded volume, top-level lines only, with the brand's column mapping", async () => {
    const bd = byDesign({ refs: [{ id: 1, orderId: 9001, referenceId: "5001" }], lines: [line(), line({ orderDetailId: 2, parentOrderDetailId: 1, ...vols(999, 999) }), line({ orderDetailId: 3, ...vols(10, 5) })] });
    expect(await byDesignVolume({ client: bd, columns: COLUMNS, referenceId: "order_id" })(input())).toEqual({
      qv: 55, cv: 70, source: "bydesign_order", detail: { byDesignOrderId: 9001, referenceId: "5001", lines: 2 },
    });
    expect(bd.getIntegrationReferences).toHaveBeenCalledWith({ referenceId: "5001" });
    expect(bd.getInventoryPrices).not.toHaveBeenCalled();
  });

  it("can look the order up by name instead of id", async () => {
    const bd = byDesign({ refs: [{ id: 1, orderId: 9001, referenceId: "#1001" }], lines: [line()] });
    await byDesignVolume({ client: bd, columns: COLUMNS, referenceId: "order_name" })(input());
    expect(bd.getIntegrationReferences).toHaveBeenCalledWith({ referenceId: "#1001" });
  });

  it("falls back to product volume × quantity when every applicable price row agrees", async () => {
    const bd = byDesign({ prices: { "1001": [price(), price({ rankPriceTypeId: 23, rankTypeId: 10 })] } });
    expect(await byDesignVolume({ client: bd, columns: COLUMNS, referenceId: "order_id" })(input())).toMatchObject({ qv: 50, cv: 60, source: "bydesign_inventory" });
  });

  it.each([
    ["price rows disagree", { "1001": [price(), price({ rankPriceTypeId: 23, ...vols(31, 25) })] }, {}],
    ["no row is valid on the order date", { "1001": [price({ endDate: "2026-01-01T00:00:00" })] }, {}],
    ["no row matches the configured price type", { "1001": [price()] }, { priceType: "Retail" }],
    ["the product has no price rows", {}, {}],
  ])("gives no volume when %s", async (_case, prices, inventory) => {
    const bd = byDesign({ prices });
    expect(await byDesignVolume({ client: bd, columns: COLUMNS, referenceId: "order_id", inventory })(input())).toBeNull();
  });

  it("picks the price type per order, e.g. autoship orders their own rows", async () => {
    const bd = byDesign({ prices: { "1001": [price(), price({ priceType: "Wholesale AutoShip", ...vols(27, 22) })] } });
    const resolve = byDesignVolume({ client: bd, columns: COLUMNS, referenceId: "order_id", inventory: { priceType: (i) => (i.tags.includes("autoship") ? "Wholesale AutoShip" : "Wholesale") } });
    expect(await resolve(input())).toMatchObject({ qv: 50, cv: 60, detail: { priceType: "Wholesale" } });
    expect(await resolve(input({ tags: ["autoship"] }))).toMatchObject({ qv: 44, cv: 54, detail: { priceType: "Wholesale AutoShip" } });
    // Without a rule, the two price types disagree: no volume rather than a guess.
    expect(await byDesignVolume({ client: bd, columns: COLUMNS, referenceId: "order_id" })(input())).toBeNull();
  });

  it("narrows rows by the configured rank price type", async () => {
    const bd = byDesign({ prices: { "1001": [price(), price({ rankPriceTypeId: 23, ...vols(31, 25) })] } });
    expect(await byDesignVolume({ client: bd, columns: COLUMNS, referenceId: "order_id", inventory: { rankPriceTypeId: 23 } })(input())).toMatchObject({ qv: 50, cv: 62 });
  });

  it("doesn't pick between two ByDesign orders for one Shopify order", async () => {
    const bd = byDesign({ refs: [{ id: 1, orderId: 9001, referenceId: "5001" }, { id: 2, orderId: 9002, referenceId: "5001" }], prices: {} });
    expect(await byDesignVolume({ client: bd, columns: COLUMNS, referenceId: "order_id", inventory: false })(input())).toBeNull();
    expect(bd.getOrderLineItems).not.toHaveBeenCalled();
  });

  it("skips a line without a ByDesign-style SKU instead of guessing", async () => {
    const bd = byDesign({ prices: { "1001": [price()] } });
    expect(await byDesignVolume({ client: bd, columns: COLUMNS, referenceId: "order_id" })(input({ lines: [{ sku: "1001", quantity: 1 }, { sku: null, quantity: 1 }] }))).toBeNull();
  });

  it("throws when ByDesign can't answer, so the order is retried later", async () => {
    const bd = byDesign();
    bd.getIntegrationReferences.mockRejectedValue(new Error("ByDesign down"));
    await expect(byDesignVolume({ client: bd, columns: COLUMNS, referenceId: "order_id" })(input())).rejects.toThrow();
  });
});

describe("chainVolumeResolvers", () => {
  it("uses the first resolver with an answer", async () => {
    const second: VolumeResolver = vi.fn(async () => ({ qv: 1, cv: 1, source: "bydesign_inventory" as const }));
    const bd = byDesign({ refs: [{ id: 1, orderId: 9001, referenceId: "5001" }], lines: [line()] });
    expect((await chainVolumeResolvers(byDesignVolume({ client: bd, columns: COLUMNS, referenceId: "order_id" }), second)(input()))?.source).toBe("bydesign_order");
    expect(second).not.toHaveBeenCalled();
    const none = chainVolumeResolvers(byDesignVolume({ client: byDesign(), columns: COLUMNS, referenceId: "order_id" }), second);
    expect((await none(input()))?.source).toBe("bydesign_inventory");
  });
});
