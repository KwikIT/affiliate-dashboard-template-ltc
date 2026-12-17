// Postgres tables for the intake. Exported from "@kwikit/shopify-orders-intake/drizzle": list them in the
// app's drizzle schema so its migrations create them alongside the app's own tables (see SKILL.md).

import { index, integer, jsonb, numeric, pgTable, primaryKey, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import type { AdminOrderNode, IntakeLine, IntakeRefund } from "../order";

export const shopifyOrders = pgTable(
  "shopify_orders",
  {
    id: serial("id").primaryKey(),
    shopDomain: text("shop_domain").notNull(),
    // Shopify's numeric order id. Unique per store only, so the key is (shop_domain, shopify_order_id).
    shopifyOrderId: text("shopify_order_id").notNull(),
    name: text("name").notNull(),
    // open | paid | partially_refunded | refunded | cancelled | voided
    status: text("status").notNull(),
    financialStatus: text("financial_status"),
    fulfillmentStatus: text("fulfillment_status"),
    currency: text("currency").notNull(),
    totalPrice: numeric("total_price").notNull(),
    currentTotalPrice: numeric("current_total_price"),
    totalRefunded: numeric("total_refunded").notNull(),
    refunds: jsonb("refunds").$type<IntakeRefund[]>().notNull(),
    customerId: text("customer_id"),
    customerEmail: text("customer_email"),
    tags: jsonb("tags").$type<string[]>().notNull(),
    sourceName: text("source_name"),
    noteAttributes: jsonb("note_attributes").$type<{ name: string; value: string }[]>().notNull(),
    lineItems: jsonb("line_items").$type<IntakeLine[]>().notNull(),
    metafields: jsonb("metafields").$type<Record<string, string | null>>().notNull(),
    repDid: text("rep_did"),
    repSource: text("rep_source"),
    sponsorRepDid: text("sponsor_rep_did"),
    sponsorSource: text("sponsor_source"),
    // Only ever written by setVolume, from a VolumeResolver. Null = not known yet.
    qv: numeric("qv"),
    cv: numeric("cv"),
    // bydesign_order | bydesign_inventory
    volumeSource: text("volume_source"),
    volumeDetail: jsonb("volume_detail").$type<Record<string, unknown>>(),
    volumeResolvedAt: timestamp("volume_resolved_at", { withTimezone: true }),
    raw: jsonb("raw").$type<AdminOrderNode>().notNull(),
    shopCreatedAt: timestamp("shop_created_at", { withTimezone: true }).notNull(),
    shopProcessedAt: timestamp("shop_processed_at", { withTimezone: true }),
    shopUpdatedAt: timestamp("shop_updated_at", { withTimezone: true }).notNull(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    ingestedAt: timestamp("ingested_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("shopify_orders_shop_order_uq").on(t.shopDomain, t.shopifyOrderId),
    index("shopify_orders_rep_idx").on(t.repDid),
    index("shopify_orders_sponsor_idx").on(t.sponsorRepDid),
    index("shopify_orders_created_idx").on(t.shopCreatedAt),
  ],
);

// Where each store's re-sync pass stopped.
export const shopifySyncCursors = pgTable("shopify_sync_cursors", {
  shopDomain: text("shop_domain").primaryKey(),
  cursor: text("cursor"),
  since: text("since"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Orders a re-sync page couldn't store, retried by the next run (retryFailedOrders).
export const shopifySyncFailures = pgTable(
  "shopify_sync_failures",
  {
    shopDomain: text("shop_domain").notNull(),
    shopifyOrderId: text("shopify_order_id").notNull(),
    code: text("code").notNull(),
    attempts: integer("attempts").notNull().default(1),
    firstFailedAt: timestamp("first_failed_at", { withTimezone: true }).notNull().defaultNow(),
    lastFailedAt: timestamp("last_failed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.shopDomain, t.shopifyOrderId] })],
);

// Encrypted per-store credentials (createStoreSecrets): AES-256-GCM ciphertext and the last 4 characters.
export const shopifyStoreSecrets = pgTable(
  "shopify_store_secrets",
  {
    storeKey: text("store_key").notNull(),
    // adminToken | webhookSecret
    kind: text("kind").notNull(),
    enc: text("enc").notNull(),
    last4: text("last4").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    updatedBy: text("updated_by"),
  },
  (t) => [primaryKey({ columns: [t.storeKey, t.kind] })],
);

// Stores added at runtime (createDrizzleStoreRegistry). Their secrets are in shopify_store_secrets, not here.
export const shopifyStores = pgTable(
  "shopify_stores",
  {
    key: text("key").primaryKey(),
    shopDomain: text("shop_domain").notNull(),
    apiVersion: text("api_version").notNull(),
    market: text("market"),
    shopName: text("shop_name"),
    currency: text("currency"),
    // active | disabled
    status: text("status").notNull(),
    webhookIds: jsonb("webhook_ids").$type<string[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: text("created_by"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    updatedBy: text("updated_by"),
  },
  (t) => [uniqueIndex("shopify_stores_domain_uq").on(t.shopDomain)],
);
