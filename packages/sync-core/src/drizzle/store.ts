// SyncStore over Postgres with Drizzle. Upserts in batches; the "replace" writes run in a transaction so a
// reader never sees a half-written snapshot.

import { eq, sql } from "drizzle-orm";
import type { PgDatabase, PgTable } from "drizzle-orm/pg-core";
import type { CommissionRow, DownlineRow, DriftRow, SyncStore, VolumeRow } from "../types";
import { syncCommissions, syncDownline, syncDrift, syncOrderLinks, syncPeriods, syncRanks, syncReps, syncRuns, syncVolumes } from "./schema";

// Any Drizzle Postgres database (node-postgres, PGlite, postgres-js, Neon…).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type SyncDatabase = PgDatabase<any, any, any>;

const BATCH = 500;
const MAX_FAILURES = 100;

export function createDrizzleSyncStore(db: SyncDatabase): SyncStore {
  // Rows in batches, "on conflict do update" for every column but the key.
  async function upsert<T extends object>(table: PgTable, target: unknown[], rows: T[], runId: number): Promise<number> {
    for (let i = 0; i < rows.length; i += BATCH) {
      const stamp = "syncedAt" in table ? { syncedAt: new Date() } : {};
      const batch = rows.slice(i, i + BATCH).map((row) => ({ ...row, runId, ...stamp }));
      const set = Object.fromEntries(Object.keys(batch[0]).map((key) => [key, sql.raw(`excluded.${columnName(table, key)}`)]));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await db.insert(table).values(batch as any).onConflictDoUpdate({ target: target as any, set });
    }
    return rows.length;
  }

  return {
    async startRun(job, mode, lockToken) {
      const [row] = await db.insert(syncRuns).values({ job, mode, status: "running", lockToken }).returning({ id: syncRuns.id });
      return row.id;
    },

    async finishRun(id, { status, counts, failures, errorCode = null }) {
      await db.update(syncRuns)
        .set({ status, counts, failures: failures.slice(0, MAX_FAILURES), errorCode, finishedAt: new Date() })
        .where(eq(syncRuns.id, id));
    },

    async recordRefused(job, mode) {
      const [row] = await db.insert(syncRuns)
        .values({ job, mode, status: "refused", finishedAt: new Date() })
        .returning({ id: syncRuns.id });
      return row.id;
    },

    upsertReps: (rows, runId) => upsert(syncReps, [syncReps.repDid], rows.map(withExtra), runId),

    async replaceDownline(rootRepDid, rows, runId) {
      await db.transaction(async (tx) => {
        await tx.delete(syncDownline).where(eq(syncDownline.rootRepDid, rootRepDid));
        for (let i = 0; i < rows.length; i += BATCH) {
          await tx.insert(syncDownline).values(rows.slice(i, i + BATCH).map((row) => ({ ...row, rootRepDid, runId })));
        }
      });
      return rows.length;
    },

    upsertPeriods: (rows, runId) => upsert(syncPeriods, [syncPeriods.periodKey], rows.map(withExtra), runId),

    upsertVolumes: (rows, runId) =>
      upsert(syncVolumes, [syncVolumes.repDid, syncVolumes.periodKey, syncVolumes.column], rows.map((row) => ({ ...row, value: String(row.value) })), runId),

    upsertRanks: (rows, runId) =>
      upsert(syncRanks, [syncRanks.repDid, syncRanks.periodKey], rows.map((row) => ({ ...withExtra(row), values: row.values ?? {} })), runId),

    async replaceCommissions(repDid, rows, runId) {
      await db.transaction(async (tx) => {
        await tx.delete(syncCommissions).where(eq(syncCommissions.repDid, repDid));
        for (let i = 0; i < rows.length; i += BATCH) {
          await tx.insert(syncCommissions).values(rows.slice(i, i + BATCH).map((row) => ({
            ...withExtra(row),
            amount: String(row.amount),
            totalEarned: row.totalEarned === null ? null : String(row.totalEarned),
            runId,
          })));
        }
      });
      return rows.length;
    },

    upsertOrderLinks: (rows, runId) =>
      upsert(syncOrderLinks, [syncOrderLinks.shopDomain, syncOrderLinks.shopifyOrderId], rows.map((row) => ({ ...row, checkedAt: new Date() })), runId),

    async recordDrift(rows: DriftRow[], runId) {
      for (let i = 0; i < rows.length; i += BATCH) {
        await db.insert(syncDrift).values(rows.slice(i, i + BATCH).map((row) => ({ ...row, runId })));
      }
      return rows.length;
    },

    async volumesOf(repDid) {
      const rows = await db.select().from(syncVolumes).where(eq(syncVolumes.repDid, repDid));
      return rows.map(toVolumeRow);
    },

    async commissionsOf(repDid) {
      const rows = await db.select().from(syncCommissions).where(eq(syncCommissions.repDid, repDid));
      return rows.map(toCommissionRow);
    },

    async downlineOf(rootRepDid) {
      const rows = await db.select().from(syncDownline).where(eq(syncDownline.rootRepDid, rootRepDid));
      return rows.map(({ memberRepDid, parentRepDid, firstName, lastName }): DownlineRow => ({ memberRepDid, parentRepDid, firstName, lastName }));
    },
  };
}

export function toVolumeRow(row: typeof syncVolumes.$inferSelect): VolumeRow {
  return { repDid: row.repDid, periodKey: row.periodKey, column: row.column, volumeTypeId: row.volumeTypeId, label: row.label, value: Number(row.value) };
}

export function toCommissionRow(row: typeof syncCommissions.$inferSelect): CommissionRow {
  return {
    repDid: row.repDid,
    kind: row.kind as CommissionRow["kind"],
    bonusRunKey: row.bonusRunKey,
    description: row.description,
    seq: row.seq,
    periodKey: row.periodKey,
    amount: Number(row.amount),
    totalEarned: row.totalEarned === null ? null : Number(row.totalEarned),
    currency: row.currency,
    status: row.status,
    paidDate: row.paidDate,
    extra: row.extra,
  };
}

function withExtra<T extends { extra?: Record<string, unknown> }>(row: T): T & { extra: Record<string, unknown> } {
  return { ...row, extra: row.extra ?? {} };
}

// The SQL column name for a property of the table (for "excluded.<column>").
function columnName(table: PgTable, key: string): string {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const column = (table as any)[key];
  if (!column?.name) throw new Error(`sync store: unknown column ${key}`);
  return `"${column.name}"`;
}
