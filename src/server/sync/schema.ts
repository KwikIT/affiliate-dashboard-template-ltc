// NEWU's own sync tables (brand columns stay out of @kwikit/sync-core). Listed in drizzle.config.ts.

import { doublePrecision, index, integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import type { ActiveSubscriptionRep } from "@/server/bff/bydesign/subscriptions";

// Each rep's side ("L" / "R") under its binary upline (sync_reps.upline_rep_did), as ByDesign's
// Personal/Organization/DrillDown sends it. Replaced per root on every nightly; null leg = ByDesign sent none.
export const newuBinaryLegs = pgTable("newu_binary_legs", {
  repDid: text("rep_did").primaryKey(),
  rootRepDid: text("root_rep_did").notNull(),
  binaryLeg: text("binary_leg"),
  syncedAt: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
  runId: integer("run_id"),
});

// Orders produced by each rep's own autoship (ByDesign Personal/Organization/SubscriptionOrders, whole history).
// Copied as sent; replaced per rep on every nightly.
export const newuSubscriptionOrders = pgTable("newu_subscription_orders", {
  orderId: text("order_id").primaryKey(),
  repDid: text("rep_did").notNull(),
  orderDate: text("order_date"),
  qv: doublePrecision("qv"),
  cv: doublePrecision("cv"),
  syncedAt: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
  runId: integer("run_id"),
}, (t) => [index("newu_subscription_orders_rep_idx").on(t.repDid)]);

// Per rep: ByDesign's Personal/Organization/ActiveSubscriptions for the window (binary downline reps with active
// subscriptions and ByDesign's own totals), copied as sent. One row per rep, replaced on every nightly.
export const newuActiveSubscriptions = pgTable("newu_active_subscriptions", {
  repDid: text("rep_did").primaryKey(),
  windowStart: text("window_start").notNull(),
  windowEnd: text("window_end").notNull(),
  totalActiveSubscriptions: doublePrecision("total_active_subscriptions"),
  totalUniqueActiveMembers: doublePrecision("total_unique_active_members"),
  totalQV: doublePrecision("total_qv"),
  totalCV: doublePrecision("total_cv"),
  treeType: text("tree_type"),
  representatives: jsonb("representatives").$type<ActiveSubscriptionRep[]>().notNull().default([]),
  syncedAt: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
  runId: integer("run_id"),
});
