// The standard sync jobs: thin loops over @kwikit/bydesign-client that write what ByDesign returns.
//
// NEVER RECALCULATE. A job copies ByDesign's numbers into rows. It doesn't add, average, round, pro-rate or
// fill in a missing value. AVA computed volume from local orders and disagreed with ByDesign; the sync
// layer exists so the dashboard agrees with ByDesign. A test scans this package for arithmetic on comp values.

import type { ByDesignClient, RepInfo, VolumeEntry, VolumeLabels } from "@kwikit/bydesign-client";
import type { DownlineMember } from "@kwikit/bydesign-client/genealogy";
import { bonusRunPeriodKey, volumePeriodKey } from "../periods";
import type { JobContext, SyncJob } from "../runner";
import type { CommissionRow, OrderLinkRow, PeriodRow, RankRow, RepRow, VolumeRow } from "../types";
import { eachRep, resolveReps, type RepList } from "./each";

export { eachRep, resolveReps, type RepList, type RepStepResult } from "./each";

interface Common {
  // Which reps to sync.
  reps: RepList;
  concurrency?: number;
  // Defaults to the job's standard name. Change it only to run two variants side by side.
  name?: string;
}

// ── Genealogy snapshot ───────────────────────────────────────────────────────────────────────────────

export interface GenealogyJobOptions extends Omit<Common, "reps"> {
  // Whose downline to snapshot: usually the company root (one call returns everyone), or each leader.
  roots: RepList;
  // genealogy.loadDownline from @kwikit/bydesign-client/genealogy (the brand's downline source).
  loadDownline(repDid: string): Promise<DownlineMember[]>;
}

export function genealogyJob({ roots, loadDownline, concurrency = 1, name = "genealogy" }: GenealogyJobOptions): SyncJob {
  return {
    name,
    async run(ctx) {
      return eachRep(ctx, await resolveReps(roots, ctx), async (root) => {
        const members = await loadDownline(root);
        const written = await ctx.store.replaceDownline(root, members.map(({ repDid, parentRepDid, firstName, lastName }) => ({ memberRepDid: repDid, parentRepDid, firstName, lastName })), ctx.runId);
        return { fetched: members.length, written };
      }, { concurrency, job: name });
    },
  };
}

// ── Rep profiles ─────────────────────────────────────────────────────────────────────────────────────

export interface RepsJobOptions extends Common {
  client: Pick<ByDesignClient, "getRepInfo">;
  // Brand fields to keep in `extra`, copied from rep info (never computed).
  extra?: (info: RepInfo) => Record<string, unknown>;
}

export function repsJob({ reps, client, extra, concurrency, name = "reps" }: RepsJobOptions): SyncJob {
  return {
    name,
    async run(ctx) {
      return eachRep(ctx, await resolveReps(reps, ctx), async (repDid) => {
        const info = await client.getRepInfo(repDid);
        await ctx.store.upsertReps([toRepRow(info, extra)], ctx.runId);
        return { fetched: 1, written: 1 };
      }, { concurrency, job: name });
    },
  };
}

export function toRepRow(info: RepInfo, extra?: (info: RepInfo) => Record<string, unknown>): RepRow {
  return {
    repDid: String(info.RepDID).trim(),
    firstName: info.FirstName ?? null,
    lastName: info.LastName ?? null,
    email: info.Email ?? null,
    country: info.BillCountry ?? null,
    sponsorRepDid: info.SponsorRepDID ? String(info.SponsorRepDID) : null,
    uplineRepDid: info.UplineRepDID ? String(info.UplineRepDID) : null,
    rankTypeId: info.RankTypeID ?? null,
    statusTypeId: info.RepStatusTypeID ?? null,
    status: info.RepStatusType ?? null,
    repTypeId: info.RepTypeID ?? null,
    joinDate: info.JoinDate ?? null,
    extra: extra?.(info) ?? {},
  };
}

// ── Volume report ────────────────────────────────────────────────────────────────────────────────────

export interface VolumesJobOptions extends Common {
  client: Pick<ByDesignClient, "getVolumeReport">;
  // Column captions (buildVolumeLabelMap over api/Admin/Volume/VolumeTypeColumn).
  labels?: VolumeLabels | (() => Promise<VolumeLabels>);
  // Delta runs keep only the newest N periods of the report (default 2). Full and backfill keep all.
  recentPeriods?: number;
}

export function volumesJob({ reps, client, labels, recentPeriods = 2, concurrency, name = "volumes" }: VolumesJobOptions): SyncJob {
  return {
    name,
    async run(ctx) {
      const captions = typeof labels === "function" ? await labels() : labels;
      return eachRep(ctx, await resolveReps(reps, ctx), async (repDid) => {
        const report = await client.getVolumeReport(repDid, { labels: captions });
        const entries = ctx.mode === "delta" ? newestPeriods(report, recentPeriods) : report;
        const { periods, volumes } = volumeRows(repDid, entries);
        await ctx.store.upsertPeriods(periods, ctx.runId);
        const written = await ctx.store.upsertVolumes(volumes, ctx.runId);
        return { fetched: report.length, written, skipped: report.length - entries.length };
      }, { concurrency, job: name });
    },
  };
}

export function volumeRows(repDid: string, entries: VolumeEntry[]): { periods: PeriodRow[]; volumes: VolumeRow[] } {
  const periods = new Map<string, PeriodRow>();
  const volumes = new Map<string, VolumeRow>();
  for (const entry of entries) {
    const periodKey = volumePeriodKey(entry);
    periods.set(periodKey, {
      periodKey, kind: "volume", bydesignId: null, calendar: entry.planType, description: entry.description,
      periodStart: entry.periodStart, periodEnd: entry.periodEnd, isOfficial: null, isProjected: null,
    });
    for (const { column, label, value } of entry.volumes) {
      // A repeated (period, column) keeps ByDesign's first row: nothing is merged or summed.
      const key = `${periodKey}|${column}`;
      if (!volumes.has(key)) volumes.set(key, { repDid, periodKey, column, volumeTypeId: entry.volumeTypeId, label, value });
    }
  }
  return { periods: [...periods.values()], volumes: [...volumes.values()] };
}

// Entries of the newest `count` periods, by the start date ByDesign sent (ISO text sorts by date).
function newestPeriods(entries: VolumeEntry[], count: number): VolumeEntry[] {
  const starts = [...new Set(entries.map((entry) => entry.periodStart ?? ""))].sort().reverse().slice(0, count);
  return entries.filter((entry) => starts.includes(entry.periodStart ?? ""));
}

// ── Commissions ──────────────────────────────────────────────────────────────────────────────────────

export interface CommissionsJobOptions extends Common {
  client: Pick<ByDesignClient, "getCommissions">;
  localeId?: number;
}

export function commissionsJob({ reps, client, localeId, concurrency, name = "commissions" }: CommissionsJobOptions): SyncJob {
  return {
    name,
    async run(ctx) {
      return eachRep(ctx, await resolveReps(reps, ctx), async (repDid) => {
        const report = await client.getCommissions(repDid, { localeId });
        const { periods, rows } = commissionRows(repDid, report);
        await ctx.store.upsertPeriods(periods, ctx.runId);
        const written = await ctx.store.replaceCommissions(repDid, rows, ctx.runId);
        return { fetched: rows.length, written };
      }, { concurrency, job: name });
    },
  };
}

export function commissionRows(repDid: string, { bonusRuns, bonusTypes }: Awaited<ReturnType<ByDesignClient["getCommissions"]>>): { periods: PeriodRow[]; rows: CommissionRow[] } {
  const periods = new Map<string, PeriodRow>();
  const seen = new Map<string, number>();
  const rows: CommissionRow[] = [];

  function seq(kind: string, runKey: string, description: string): number {
    const key = `${kind}|${runKey}|${description}`;
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    return n;
  }

  for (const run of bonusRuns) {
    const runKey = run.bonusRunId === null ? "" : String(run.bonusRunId);
    const periodKey = run.bonusRunId === null ? null : bonusRunPeriodKey(run.bonusRunId);
    if (periodKey && !periods.has(periodKey)) {
      periods.set(periodKey, {
        periodKey, kind: "bonus_run", bydesignId: runKey, calendar: null, description: run.description,
        periodStart: run.periodStart, periodEnd: run.periodEnd, isOfficial: run.isOfficial, isProjected: run.isProjected,
      });
    }
    rows.push({
      repDid, kind: "run", bonusRunKey: runKey, description: run.description, seq: seq("run", runKey, run.description), periodKey,
      amount: run.amount, totalEarned: run.totalEarned, currency: run.currencyCode, status: run.status, paidDate: run.paidDate,
    });
  }

  for (const type of bonusTypes) {
    const runKey = type.bonusRunId === null ? "" : String(type.bonusRunId);
    rows.push({
      repDid, kind: "type", bonusRunKey: runKey, description: type.description, seq: seq("type", runKey, type.description),
      periodKey: type.bonusRunId === null ? null : bonusRunPeriodKey(type.bonusRunId),
      amount: type.amount, totalEarned: type.totalEarned, currency: type.currencyCode, status: null, paidDate: null,
    });
  }

  return { periods: [...periods.values()], rows };
}

// ── Ranks (tenant endpoint) ──────────────────────────────────────────────────────────────────────────

export interface RankFetchResult {
  ranks: Omit<RankRow, "repDid">[];
  periods?: PeriodRow[];
}

export interface RanksJobOptions extends Common {
  // The brand's rank call (a tenant rank summary endpoint), mapped to rows field by field.
  // Rank summaries are tenant endpoints, so there is no standard default.
  fetch(repDid: string, ctx: JobContext): Promise<RankFetchResult>;
}

export function ranksJob({ reps, fetch, concurrency, name = "ranks" }: RanksJobOptions): SyncJob {
  return {
    name,
    async run(ctx) {
      return eachRep(ctx, await resolveReps(reps, ctx), async (repDid) => {
        const { ranks, periods = [] } = await fetch(repDid, ctx);
        await ctx.store.upsertPeriods(periods, ctx.runId);
        const written = await ctx.store.upsertRanks(ranks.map((rank) => ({ ...rank, repDid })), ctx.runId);
        return { fetched: ranks.length, written };
      }, { concurrency, job: name });
    },
  };
}

// ── Shopify order → ByDesign order links ─────────────────────────────────────────────────────────────

export interface PendingOrder {
  shopDomain: string;
  shopifyOrderId: string;
  // What the order sync stored as ByDesign's ReferenceID for this order (brand rule, e.g. the order name).
  referenceId: string;
  repDid: string | null;
}

export interface OrderLinksJobOptions {
  // Orders not linked yet (or last seen not_found), oldest first, at most `limit`. From the intake's table.
  pending(limit: number, ctx: JobContext): Promise<PendingOrder[]>;
  client: Pick<ByDesignClient, "getIntegrationReferences">;
  limit?: number;
  concurrency?: number;
  name?: string;
}

export function orderLinksJob({ pending, client, limit = 500, concurrency, name = "order_links" }: OrderLinksJobOptions): SyncJob {
  return {
    name,
    async run(ctx) {
      const orders = await pending(limit, ctx);
      const byKey = new Map(orders.map((order) => [`${order.shopDomain}|${order.shopifyOrderId}`, order]));
      return eachRep(ctx, [...byKey.keys()], async (key) => {
        const order = byKey.get(key)!;
        const refs = await client.getIntegrationReferences({ referenceId: order.referenceId });
        const match = refs.find((ref) => ref.referenceId === order.referenceId && ref.orderId !== null);
        const row: OrderLinkRow = {
          shopDomain: order.shopDomain, shopifyOrderId: order.shopifyOrderId, referenceId: order.referenceId,
          bydesignOrderId: match ? String(match.orderId) : null, repDid: order.repDid, status: match ? "linked" : "not_found",
        };
        await ctx.store.upsertOrderLinks([row], ctx.runId);
        return { fetched: refs.length, written: 1, skipped: match ? 0 : 1 };
      }, { concurrency, job: name });
    },
  };
}
