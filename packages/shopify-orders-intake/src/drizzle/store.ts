// OrderStore on Postgres through Drizzle. Works with any Drizzle Postgres driver (node-postgres,
// Neon, PGlite in tests).

import { and, asc, eq, isNull, ne, or, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { SecretKind } from "../config";
import type { SecretStore, StoredSecrets } from "../secrets";
import type { RegisteredStore, StoreRegistry } from "../registry";
import type { OrderStore, StoredOrder } from "../store";
import type { VolumeSource } from "../volume";
import { shopifyOrders, shopifyStoreSecrets, shopifyStores, shopifySyncCursors, shopifySyncFailures } from "./schema";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyPgDatabase = PgDatabase<PgQueryResultHKT, any>;

export function createDrizzleOrderStore(db: AnyPgDatabase): OrderStore {
  return {
    async upsertOrder(order, attribution) {
      const values = {
        shopDomain: order.shopDomain,
        shopifyOrderId: order.shopifyOrderId,
        name: order.name,
        status: order.status,
        financialStatus: order.financialStatus,
        fulfillmentStatus: order.fulfillmentStatus,
        currency: order.currency,
        totalPrice: order.totalPrice,
        currentTotalPrice: order.currentTotalPrice,
        totalRefunded: order.totalRefunded,
        refunds: order.refunds,
        customerId: order.customerId,
        customerEmail: order.customerEmail,
        tags: order.tags,
        sourceName: order.sourceName,
        noteAttributes: order.noteAttributes,
        lineItems: order.lines,
        metafields: order.metafields,
        repDid: attribution.repDid,
        repSource: attribution.repSource,
        sponsorRepDid: attribution.sponsorRepDid,
        sponsorSource: attribution.sponsorSource,
        raw: order.raw,
        shopCreatedAt: new Date(order.createdAt),
        shopProcessedAt: order.processedAt ? new Date(order.processedAt) : null,
        shopUpdatedAt: new Date(order.updatedAt),
        cancelledAt: order.cancelledAt ? new Date(order.cancelledAt) : null,
      };
      const { repDid, repSource, sponsorRepDid, sponsorSource, shopDomain, shopifyOrderId, ...changing } = values;
      const rows = await db
        .insert(shopifyOrders)
        .values(values)
        .onConflictDoUpdate({
          target: [shopifyOrders.shopDomain, shopifyOrders.shopifyOrderId],
          set: {
            ...changing,
            // Keep an attribution once stored; fill it only when it was empty.
            repDid: sql`coalesce(${shopifyOrders.repDid}, excluded.rep_did)`,
            repSource: sql`case when ${shopifyOrders.repDid} is null then excluded.rep_source else ${shopifyOrders.repSource} end`,
            sponsorRepDid: sql`coalesce(${shopifyOrders.sponsorRepDid}, excluded.sponsor_rep_did)`,
            sponsorSource: sql`case when ${shopifyOrders.sponsorRepDid} is null then excluded.sponsor_source else ${shopifyOrders.sponsorSource} end`,
            updatedAt: sql`now()`,
          },
          // An older event than what's stored changes nothing.
          setWhere: sql`${shopifyOrders.shopUpdatedAt} <= excluded.shop_updated_at`,
        })
        .returning({ id: shopifyOrders.id });
      return rows.length > 0;
    },

    async getOrder(shopDomain, shopifyOrderId) {
      const [row] = await db.select().from(shopifyOrders).where(and(eq(shopifyOrders.shopDomain, shopDomain), eq(shopifyOrders.shopifyOrderId, shopifyOrderId))).limit(1);
      return row ? toStored(row) : null;
    },

    async setVolume(shopDomain, shopifyOrderId, volume) {
      await db
        .update(shopifyOrders)
        .set({ qv: String(volume.qv), cv: String(volume.cv), volumeSource: volume.source, volumeDetail: volume.detail ?? null, volumeResolvedAt: new Date(), updatedAt: new Date() })
        .where(and(eq(shopifyOrders.shopDomain, shopDomain), eq(shopifyOrders.shopifyOrderId, shopifyOrderId)));
    },

    async listOrdersNeedingVolume(shopDomain, limit) {
      const rows = await db
        .select()
        .from(shopifyOrders)
        .where(and(eq(shopifyOrders.shopDomain, shopDomain), or(isNull(shopifyOrders.volumeSource), ne(shopifyOrders.volumeSource, "bydesign_order"))))
        .orderBy(asc(shopifyOrders.shopCreatedAt))
        .limit(limit);
      return rows.map(toStored);
    },

    async getSyncCursor(shopDomain) {
      const [row] = await db.select().from(shopifySyncCursors).where(eq(shopifySyncCursors.shopDomain, shopDomain)).limit(1);
      return row ? { cursor: row.cursor, since: row.since } : null;
    },

    async setSyncCursor(shopDomain, state) {
      await db
        .insert(shopifySyncCursors)
        .values({ shopDomain, ...state })
        .onConflictDoUpdate({ target: shopifySyncCursors.shopDomain, set: { ...state, updatedAt: sql`now()` } });
    },

    async recordSyncFailure(shopDomain, shopifyOrderId, code) {
      await db
        .insert(shopifySyncFailures)
        .values({ shopDomain, shopifyOrderId, code })
        .onConflictDoUpdate({
          target: [shopifySyncFailures.shopDomain, shopifySyncFailures.shopifyOrderId],
          set: { code, attempts: sql`${shopifySyncFailures.attempts} + 1`, lastFailedAt: sql`now()` },
        });
    },

    async listSyncFailures(shopDomain, limit) {
      const rows = await db
        .select()
        .from(shopifySyncFailures)
        .where(eq(shopifySyncFailures.shopDomain, shopDomain))
        .orderBy(asc(shopifySyncFailures.firstFailedAt), asc(shopifySyncFailures.shopifyOrderId))
        .limit(limit);
      return rows.map((r) => ({ shopifyOrderId: r.shopifyOrderId, code: r.code, attempts: r.attempts, firstFailedAt: r.firstFailedAt.toISOString(), lastFailedAt: r.lastFailedAt.toISOString() }));
    },

    async clearSyncFailure(shopDomain, shopifyOrderId) {
      await db.delete(shopifySyncFailures).where(and(eq(shopifySyncFailures.shopDomain, shopDomain), eq(shopifySyncFailures.shopifyOrderId, shopifyOrderId)));
    },
  };
}

// SecretStore on Postgres: one row per store and kind, ciphertext only.
export function createDrizzleSecretStore(db: AnyPgDatabase): SecretStore {
  return {
    async readAll() {
      const out: StoredSecrets = {};
      for (const row of await db.select().from(shopifyStoreSecrets)) {
        (out[row.storeKey] ??= {})[row.kind as SecretKind] = { enc: row.enc, last4: row.last4, updatedAt: row.updatedAt.toISOString(), updatedBy: row.updatedBy };
      }
      return out;
    },

    async put(storeKey, kind, secret) {
      if (!secret) {
        await db.delete(shopifyStoreSecrets).where(and(eq(shopifyStoreSecrets.storeKey, storeKey), eq(shopifyStoreSecrets.kind, kind)));
        return;
      }
      const values = { enc: secret.enc, last4: secret.last4, updatedAt: new Date(secret.updatedAt), updatedBy: secret.updatedBy };
      await db
        .insert(shopifyStoreSecrets)
        .values({ storeKey, kind, ...values })
        .onConflictDoUpdate({ target: [shopifyStoreSecrets.storeKey, shopifyStoreSecrets.kind], set: values });
    },
  };
}

export function createDrizzleStoreRegistry(db: AnyPgDatabase): StoreRegistry {
  return {
    async list() {
      const rows = await db.select().from(shopifyStores).orderBy(asc(shopifyStores.createdAt));
      return rows.map((row): RegisteredStore => ({
        key: row.key,
        shopDomain: row.shopDomain,
        apiVersion: row.apiVersion,
        market: row.market,
        shopName: row.shopName,
        currency: row.currency,
        status: row.status === "disabled" ? "disabled" : "active",
        webhookIds: row.webhookIds ?? [],
        createdAt: row.createdAt.toISOString(),
        createdBy: row.createdBy,
        updatedAt: row.updatedAt.toISOString(),
        updatedBy: row.updatedBy,
      }));
    },

    async save(store) {
      const values = {
        shopDomain: store.shopDomain,
        apiVersion: store.apiVersion,
        market: store.market,
        shopName: store.shopName,
        currency: store.currency,
        status: store.status,
        webhookIds: store.webhookIds,
        updatedAt: new Date(store.updatedAt),
        updatedBy: store.updatedBy,
      };
      await db
        .insert(shopifyStores)
        .values({ key: store.key, ...values, createdAt: new Date(store.createdAt), createdBy: store.createdBy })
        .onConflictDoUpdate({ target: shopifyStores.key, set: values });
    },
  };
}

function toStored(row: typeof shopifyOrders.$inferSelect): StoredOrder {
  return {
    shopDomain: row.shopDomain,
    shopifyOrderId: row.shopifyOrderId,
    name: row.name,
    status: row.status as StoredOrder["status"],
    financialStatus: row.financialStatus,
    fulfillmentStatus: row.fulfillmentStatus,
    currency: row.currency,
    totalPrice: row.totalPrice,
    currentTotalPrice: row.currentTotalPrice,
    totalRefunded: row.totalRefunded,
    refunds: row.refunds,
    customerId: row.customerId,
    customerEmail: row.customerEmail,
    tags: row.tags,
    sourceName: row.sourceName,
    noteAttributes: row.noteAttributes,
    lines: row.lineItems,
    metafields: row.metafields,
    createdAt: row.shopCreatedAt.toISOString(),
    processedAt: row.shopProcessedAt?.toISOString() ?? null,
    updatedAt: row.shopUpdatedAt.toISOString(),
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    raw: row.raw,
    repDid: row.repDid,
    repSource: row.repSource,
    sponsorRepDid: row.sponsorRepDid,
    sponsorSource: row.sponsorSource,
    volume: row.volumeSource && row.qv !== null && row.cv !== null
      ? { qv: Number(row.qv), cv: Number(row.cv), source: row.volumeSource as VolumeSource, detail: row.volumeDetail ?? undefined, resolvedAt: row.volumeResolvedAt?.toISOString() ?? "" }
      : null,
  };
}
