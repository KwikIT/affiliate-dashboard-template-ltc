// Nightly jobs (F7/F8): ByDesign's autoship data for every rep under the root, copied into
// newu_subscription_orders and newu_active_subscriptions. One ByDesign call per rep per job; nothing is summed or
// derived (the totals are ByDesign's own). A rep that fails keeps last night's rows and is listed in the run.

import type { ByDesignClient } from "@kwikit/bydesign-client";
import { eachRep, resolveReps, type RepList, type SyncJob } from "@kwikit/sync-core";
import { eq, sql } from "drizzle-orm";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { getActiveSubscriptions, getSubscriptionOrders } from "@/server/bff/bydesign/subscriptions";
import { resolveWindow } from "@/server/bff/loaders/bydesignSubscriptions";
import { newuActiveSubscriptions, newuSubscriptionOrders } from "./schema";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = PgDatabase<any, any, any>;

export const SUBSCRIPTION_ORDERS_JOB = "subscription_orders";
export const ACTIVE_SUBSCRIPTIONS_JOB = "active_subscriptions";
// Whole history for the orders, like the binary legs job.
const HISTORY_START = "2000-01-01";

interface Options {
  db: Db;
  client: ByDesignClient;
  reps: RepList;
  today?: () => Date;
  concurrency?: number;
}

export function subscriptionOrdersJob({ db, client, reps, today = () => new Date(), concurrency }: Options): SyncJob {
  return {
    name: SUBSCRIPTION_ORDERS_JOB,
    async run(ctx) {
      const endDate = new Date(today().getTime() + 86_400_000).toISOString().slice(0, 10);
      return eachRep(ctx, await resolveReps(reps, ctx), async (repDid) => {
        const { orders } = await getSubscriptionOrders(client, repDid, { startDate: HISTORY_START, endDate }, { cache: false });
        const rows = orders.map((o) => ({ ...o, repDid, runId: ctx.runId, syncedAt: new Date() }));
        await db.transaction(async (tx) => {
          await tx.delete(newuSubscriptionOrders).where(eq(newuSubscriptionOrders.repDid, repDid));
          if (rows.length) await tx.insert(newuSubscriptionOrders).values(rows).onConflictDoUpdate({
            target: newuSubscriptionOrders.orderId,
            // An order ByDesign now lists under this rep moves here.
            set: { repDid, orderDate: sql`excluded.order_date`, qv: sql`excluded.qv`, cv: sql`excluded.cv`, runId: ctx.runId, syncedAt: new Date() },
          });
        });
        return { fetched: orders.length, written: rows.length };
      }, { concurrency, job: SUBSCRIPTION_ORDERS_JOB });
    },
  };
}

export function activeSubscriptionsJob({ db, client, reps, today = () => new Date(), concurrency }: Options): SyncJob {
  return {
    name: ACTIVE_SUBSCRIPTIONS_JOB,
    async run(ctx) {
      // The page's default window, so the stored totals match what the page shows live.
      const window = resolveWindow({}, today());
      return eachRep(ctx, await resolveReps(reps, ctx), async (repDid) => {
        const a = await getActiveSubscriptions(client, repDid, window, { cache: false });
        const row = {
          repDid, windowStart: window.startDate, windowEnd: window.endDate,
          totalActiveSubscriptions: a.totalActiveSubscriptions, totalUniqueActiveMembers: a.totalUniqueActiveMembers,
          totalQV: a.totalQV, totalCV: a.totalCV, treeType: a.treeType, representatives: a.representatives,
          runId: ctx.runId, syncedAt: new Date(),
        };
        await db.insert(newuActiveSubscriptions).values(row).onConflictDoUpdate({ target: newuActiveSubscriptions.repDid, set: row });
        return { fetched: 1 + a.representatives.length, written: 1 };
      }, { concurrency, job: ACTIVE_SUBSCRIPTIONS_JOB });
    },
  };
}
