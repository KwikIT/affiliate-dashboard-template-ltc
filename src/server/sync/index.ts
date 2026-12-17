// NEWU's wiring for @kwikit/sync-core: which jobs run nightly and in a delta, against which reps, with what
// lock, rate limit and alerts. The cron route (/api/cron/sync) and scripts call syncPlan().
//
// The rep list is the company root's genealogy snapshot, written by the first nightly job.
// Binary legs come from NEWU's Personal/Organization/DrillDown (binaryLegs.ts).
// Ranks come from NEWU's tenant endpoint api/Personal/Rep/RankSummary, copied field by field.
// Order links use the same IntegrationReference rule as the intake (BYDESIGN_ORDER_REFERENCE).

import { BffError, log } from "@kwikit/bff-core";
import { shopifyOrders } from "@kwikit/shopify-orders-intake/drizzle";
import {
  commissionsCheck,
  commissionsJob,
  createSyncRunner,
  genealogyJob,
  orderLinksJob,
  ranksJob,
  reconcileJob,
  repsJob,
  volumesCheck,
  volumesJob,
  type PendingOrder,
  type SyncAlert,
  type SyncJob,
  type SyncRunner,
} from "@kwikit/sync-core";
import { createDrizzleSyncStore, syncDownline, syncOrderLinks } from "@kwikit/sync-core/drizzle";
import { and, asc, eq, isNull, or } from "drizzle-orm";
import { db } from "@/server/db";
import { sharedState } from "@/server/sharedState";
import { byDesignClient } from "@/server/bff/bydesign/client";
import { createNewuGenealogy } from "@/server/bff/bydesign/downline";
import { getRankSummary } from "@/server/bff/bydesign/personal";
import { binaryLegsJob } from "./binaryLegs";
import { activeSubscriptionsJob, subscriptionOrdersJob } from "./subscriptions";
import { syncConfig, type SyncConfig } from "./config";

export interface SyncPlan {
  config: SyncConfig;
  runner: SyncRunner;
  nightly: SyncJob[];
  delta: SyncJob[];
}

// Throws BffError NOT_CONFIGURED when SYNC_ROOT_REP_DID, ByDesign or the database is missing, or when a
// deployment has no Redis (the lock would be per instance, so two runs could overlap).
export function syncPlan(env = process.env): SyncPlan {
  const config = syncConfig(env);
  if (!config) throw new BffError("NOT_CONFIGURED", { upstream: "sync", detail: "SYNC_ROOT_REP_DID unset" });
  if (!env.REDIS_URL && (env.VERCEL || env.NODE_ENV === "production")) {
    throw new BffError("NOT_CONFIGURED", { upstream: "sync", detail: "REDIS_URL unset: the sync lock needs Redis when deployed" });
  }

  const database = db();
  const bydesign = byDesignClient();
  const store = createDrizzleSyncStore(database);
  // The sync always reads a fresh downline.
  const genealogy = createNewuGenealogy(bydesign, { cacheTtlMs: 0 });

  const everyone = async () => {
    const rows = await database.select({ repDid: syncDownline.memberRepDid }).from(syncDownline).where(eq(syncDownline.rootRepDid, config.rootRepDid));
    return [config.rootRepDid, ...rows.map((row) => row.repDid)];
  };

  const ranks = ranksJob({
    reps: everyone,
    // RankSummary has no period id: its period label as sent is the key. No label, no row.
    fetch: async (repDid) => {
      const summary = await getRankSummary(bydesign, repDid);
      const label = summary.CurrentPeriodDescription?.trim();
      return { ranks: label ? [{ periodKey: `rank:${label}`, rankTypeId: null, rank: summary.CurrentPeriodRank || null, values: { ...summary } }] : [] };
    },
  });

  const orderLinks = orderLinksJob({ pending: pendingOrders(database), client: bydesign });

  const runner = createSyncRunner({
    state: sharedState(env),
    store,
    rateLimit: { key: "bydesign", ...config.rateLimit },
    alert: (alert) => sendAlert(config.alertWebhookUrl, alert),
  });

  return {
    config,
    runner,
    nightly: [
      genealogyJob({ roots: [config.rootRepDid], loadDownline: genealogy.loadDownline }),
      repsJob({ reps: everyone, client: bydesign }),
      // Each rep's L/R under its binary upline (DrillDown, one call per rank).
      binaryLegsJob({ db: database, client: bydesign, rootRepDid: config.rootRepDid }),
      // Autoship (F7 phase A): each rep's autoship orders and its downline's active subscriptions, as ByDesign sends them.
      subscriptionOrdersJob({ db: database, client: bydesign, reps: everyone }),
      activeSubscriptionsJob({ db: database, client: bydesign, reps: everyone }),
      volumesJob({ reps: everyone, client: bydesign }),
      commissionsJob({ reps: everyone, client: bydesign }),
      ranks,
      orderLinks,
      reconcileJob({ reps: everyone, sampleSize: config.reconcileSample, checks: [volumesCheck(bydesign), commissionsCheck(bydesign)] }),
    ],
    delta: [volumesJob({ reps: everyone, client: bydesign }), orderLinks],
  };
}

// Shopify orders without a ByDesign link yet (or last seen not_found), oldest first.
function pendingOrders(database: ReturnType<typeof db>) {
  const byName = process.env.BYDESIGN_ORDER_REFERENCE === "order_name";
  return async (limit: number): Promise<PendingOrder[]> => {
    const rows = await database
      .select({ shopDomain: shopifyOrders.shopDomain, shopifyOrderId: shopifyOrders.shopifyOrderId, name: shopifyOrders.name, repDid: shopifyOrders.repDid })
      .from(shopifyOrders)
      .leftJoin(syncOrderLinks, and(eq(syncOrderLinks.shopDomain, shopifyOrders.shopDomain), eq(syncOrderLinks.shopifyOrderId, shopifyOrders.shopifyOrderId)))
      .where(or(isNull(syncOrderLinks.status), eq(syncOrderLinks.status, "not_found")))
      .orderBy(asc(shopifyOrders.shopCreatedAt))
      .limit(limit);
    return rows.map((row) => ({ shopDomain: row.shopDomain, shopifyOrderId: row.shopifyOrderId, referenceId: byName ? row.name : row.shopifyOrderId, repDid: row.repDid }));
  };
}

// Alerts always go to the log; with SYNC_ALERT_WEBHOOK_URL also to that webhook as { text } (Slack and Teams
// incoming webhooks accept it). Only job names, statuses, counts and codes: never rep data.
export async function sendAlert(url: string | null, alert: SyncAlert, fetchImpl: typeof fetch = fetch): Promise<void> {
  const { job, runId, mode, status, counts, errorCode } = alert;
  log("warn", "sync.alert", { job, runId, mode, status, ...counts, errorCode });
  if (!url) return;
  const drift = counts.drift ? `, drift ${counts.drift}` : "";
  const text = `Sync ${job} (${mode}) ${status}: run ${runId}, ${counts.written} written, ${counts.failed} failed${drift}${errorCode ? `, ${errorCode}` : ""}`;
  const response = await fetchImpl(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }), signal: AbortSignal.timeout(5_000) });
  if (!response.ok) throw new BffError("UPSTREAM_ERROR", { upstream: "sync_alert", detail: `webhook ${response.status}` });
}
