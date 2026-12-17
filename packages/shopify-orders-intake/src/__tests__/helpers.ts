import { createHmac } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import type { ShopifyAdminClient } from "@kwikit/shopify-admin-client";
import type { AttributionConfig, IntakeStore } from "../config";
import { createDrizzleOrderStore } from "../drizzle/store";
import * as schema from "../drizzle/schema";
import type { AdminOrderNode } from "../order";
import { createMemoryOrderStore, type OrderStore } from "../store";

export const STORE_A: IntakeStore = { key: "a", shopDomain: "brand-a.myshopify.com", accessToken: "shpat_a", apiVersion: "2026-07", webhookSecret: "secret-a" };
export const STORE_B: IntakeStore = { key: "b", shopDomain: "brand-b.myshopify.com", accessToken: "shpat_b", apiVersion: "2026-07", webhookSecret: "secret-b" };

export const ATTRIBUTION: AttributionConfig = {
  rep: [{ from: "customer_metafield", namespace: "brand", key: "rep_id" }],
  sponsor: [{ from: "order_metafield", namespace: "brand", key: "sponsor_id" }, { from: "customer_metafield", namespace: "brand", key: "sponsor_id" }],
};

const money = (amount: string, currencyCode = "USD") => ({ shopMoney: { amount, currencyCode } });

// An Admin API order node with the aliases the intake asks for: customer mf_0 (rep), order mf_1
// (sponsor), customer mf_2 (sponsor fallback), then any orderMetafields (mf_3…).
export function node(overrides: Partial<AdminOrderNode> & { repId?: string | null; sponsorId?: string | null; extra?: Record<string, string | null> } = {}): AdminOrderNode {
  const { repId = "1939099", sponsorId = "1918963", extra = {}, ...rest } = overrides;
  const extraAliases = Object.fromEntries(Object.entries(extra).map(([alias, value]) => [alias, { value }]));
  return {
    id: "gid://shopify/Order/5001",
    name: "#1001",
    createdAt: "2026-10-01T10:00:00Z",
    processedAt: "2026-10-01T10:00:00Z",
    updatedAt: "2026-10-01T10:00:00Z",
    cancelledAt: null,
    cancelReason: null,
    displayFinancialStatus: "PAID",
    displayFulfillmentStatus: "UNFULFILLED",
    tags: [],
    sourceName: "web",
    totalPriceSet: money("100.00"),
    currentTotalPriceSet: money("100.00"),
    totalRefundedSet: money("0.00"),
    refunds: [],
    customAttributes: [],
    customer: { id: "gid://shopify/Customer/77", defaultEmailAddress: { emailAddress: "Rep@Example.com" }, mf_0: { value: repId }, mf_2: { value: null } },
    mf_1: { value: sponsorId },
    lineItems: { nodes: [{ sku: "1001", name: "Noni", quantity: 2, currentQuantity: 2, originalUnitPriceSet: money("50.00"), variant: { id: "gid://shopify/ProductVariant/9" }, product: { id: "gid://shopify/Product/8" } }] },
    ...extraAliases,
    ...rest,
  };
}

// A fake Admin client: `order(id)` answers from `orders`, `orders(first, after)` pages through `pages`.
export function fakeAdmin(orders: Map<string, AdminOrderNode>, pages: AdminOrderNode[][] = []) {
  const calls: { query: string; variables: Record<string, unknown> }[] = [];
  let failOnPage: number | null = null;
  const client = {
    ping: async () => ({ shopName: "fake" }),
    query: async (query: string, variables: Record<string, unknown> = {}) => {
      calls.push({ query, variables });
      if (query.includes("IntakeOrders(")) {
        const index = variables.after ? Number(variables.after) : 0;
        if (failOnPage === index) throw new Error("Shopify down");
        const hasNextPage = index + 1 < pages.length;
        return { orders: { pageInfo: { hasNextPage, endCursor: hasNextPage ? String(index + 1) : null }, nodes: pages[index] ?? [] } };
      }
      return { order: orders.get(String(variables.id)) ?? null };
    },
  } as unknown as ShopifyAdminClient;
  return { client, calls, failOn: (page: number | null) => { failOnPage = page; } };
}

export function sign(body: string, secret: string): string {
  return createHmac("sha256", secret).update(body, "utf8").digest("base64");
}

export function headers(map: Record<string, string>) {
  const lower = Object.fromEntries(Object.entries(map).map(([k, v]) => [k.toLowerCase(), v]));
  return (name: string) => lower[name.toLowerCase()] ?? null;
}

export function webhook(topic: string, body: unknown, store: IntakeStore, secret = store.webhookSecret) {
  const raw = JSON.stringify(body);
  return { raw, header: headers({ "X-Shopify-Topic": topic, "X-Shopify-Shop-Domain": store.shopDomain, "X-Shopify-Hmac-Sha256": sign(raw, secret), "X-Shopify-Webhook-Id": "wh-1" }) };
}

// A fresh in-process Postgres (PGlite) with the package's tables.
export async function pgliteDb() {
  const { pushSchema } = await import("drizzle-kit/api");
  const db = drizzle(new PGlite());
  const silent = console.log;
  console.log = () => {};
  try {
    await (await pushSchema(schema, db as never)).apply();
  } finally {
    console.log = silent;
  }
  return db;
}

// Both stores, so every storage rule is checked in memory and on real Postgres (PGlite).
export const STORES: [string, () => Promise<OrderStore>][] = [
  ["memory", async () => createMemoryOrderStore()],
  ["postgres (drizzle + pglite)", async () => createDrizzleOrderStore(await pgliteDb())],
];
