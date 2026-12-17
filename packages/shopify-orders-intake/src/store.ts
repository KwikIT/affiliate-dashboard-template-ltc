// Where the intake writes. The package ships a Postgres/Drizzle store (`/drizzle`) and an
// in-memory one for tests and scratch repos; a brand can implement this for another database.

import type { Attribution } from "./attribution";
import type { IntakeOrder } from "./order";
import type { Volume } from "./volume";

export interface StoredOrder extends IntakeOrder, Attribution {
  volume: (Volume & { resolvedAt: string }) | null;
}

export interface OrderStore {
  // Insert, or update when `order.updatedAt` isn't older than what's stored (events can arrive out
  // of order). An attribution already stored is kept: it describes the order when it was placed.
  // Volume is never touched here. Returns false when the stored row was newer.
  upsertOrder(order: IntakeOrder, attribution: Attribution): Promise<boolean>;
  getOrder(shopDomain: string, shopifyOrderId: string): Promise<StoredOrder | null>;
  setVolume(shopDomain: string, shopifyOrderId: string, volume: Volume): Promise<void>;
  // Orders with no volume yet, or volume from a fallback that ByDesign may now replace. Oldest first.
  listOrdersNeedingVolume(shopDomain: string, limit: number): Promise<StoredOrder[]>;
  getSyncCursor(shopDomain: string): Promise<{ cursor: string | null; since: string | null } | null>;
  setSyncCursor(shopDomain: string, state: { cursor: string | null; since: string | null }): Promise<void>;
  // Orders a re-sync page couldn't store. The cursor moves past their page anyway, so they're kept
  // here until a later run stores them (retryFailedOrders). Recording again bumps `attempts`.
  recordSyncFailure(shopDomain: string, shopifyOrderId: string, code: string): Promise<void>;
  // Oldest first.
  listSyncFailures(shopDomain: string, limit: number): Promise<SyncFailure[]>;
  clearSyncFailure(shopDomain: string, shopifyOrderId: string): Promise<void>;
}

export interface SyncFailure {
  shopifyOrderId: string;
  // The error code of the last attempt, e.g. "INTERNAL", "UPSTREAM_TIMEOUT".
  code: string;
  attempts: number;
  firstFailedAt: string;
  lastFailedAt: string;
}

export function createMemoryOrderStore(): OrderStore & { orders: Map<string, StoredOrder> } {
  const orders = new Map<string, StoredOrder>();
  const cursors = new Map<string, { cursor: string | null; since: string | null }>();
  const failures = new Map<string, SyncFailure & { shopDomain: string }>();
  const id = (shop: string, order: string) => `${shop}#${order}`;

  return {
    orders,
    async upsertOrder(order, attribution) {
      const key = id(order.shopDomain, order.shopifyOrderId);
      const existing = orders.get(key);
      if (existing && Date.parse(existing.updatedAt) > Date.parse(order.updatedAt)) return false;
      orders.set(key, {
        ...order,
        repDid: existing?.repDid ?? attribution.repDid,
        repSource: existing?.repDid ? existing.repSource : attribution.repSource,
        sponsorRepDid: existing?.sponsorRepDid ?? attribution.sponsorRepDid,
        sponsorSource: existing?.sponsorRepDid ? existing.sponsorSource : attribution.sponsorSource,
        volume: existing?.volume ?? null,
      });
      return true;
    },
    async getOrder(shop, order) {
      return orders.get(id(shop, order)) ?? null;
    },
    async setVolume(shop, order, volume) {
      const row = orders.get(id(shop, order));
      if (row) row.volume = { ...volume, resolvedAt: new Date().toISOString() };
    },
    async listOrdersNeedingVolume(shop, limit) {
      return [...orders.values()]
        .filter((o) => o.shopDomain === shop && (!o.volume || o.volume.source !== "bydesign_order"))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .slice(0, limit);
    },
    async getSyncCursor(shop) {
      return cursors.get(shop) ?? null;
    },
    async setSyncCursor(shop, state) {
      cursors.set(shop, state);
    },
    async recordSyncFailure(shop, order, code) {
      const at = new Date().toISOString();
      const existing = failures.get(id(shop, order));
      failures.set(id(shop, order), existing
        ? { ...existing, code, attempts: existing.attempts + 1, lastFailedAt: at }
        : { shopDomain: shop, shopifyOrderId: order, code, attempts: 1, firstFailedAt: at, lastFailedAt: at });
    },
    async listSyncFailures(shop, limit) {
      return [...failures.values()]
        .filter((f) => f.shopDomain === shop)
        .sort((a, b) => a.firstFailedAt.localeCompare(b.firstFailedAt))
        .slice(0, limit)
        .map(({ shopDomain: _shop, ...failure }) => failure);
    },
    async clearSyncFailure(shop, order) {
      failures.delete(id(shop, order));
    },
  };
}
