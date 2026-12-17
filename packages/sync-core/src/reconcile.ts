// Nightly reconciliation: for a sample of reps, fetch ByDesign live and compare with the local copy.
// Differences are recorded as drift (sync_drift) and reported. Nothing is corrected: a person reads the
// report and decides (re-sync the rep, fix the source, or ask ByDesign). Silent auto-correction would hide
// exactly the bugs this exists to catch.

import type { ByDesignClient } from "@kwikit/bydesign-client";
import type { DownlineMember } from "@kwikit/bydesign-client/genealogy";
import { commissionRows, eachRep, resolveReps, volumeRows, type RepList } from "./jobs";
import type { SyncJob } from "./runner";
import type { DriftRow, SyncStore } from "./types";

// One comparison for one rep. Returns the drift found (empty when the copy matches).
export interface ReconcileCheck {
  name: string;
  compare(repDid: string, store: SyncStore): Promise<DriftRow[]>;
}

export interface ReconcileJobOptions {
  // Reps the sample is drawn from (e.g. every rep synced tonight).
  reps: RepList;
  // How many to check per night (default 25). Each costs one ByDesign call per check.
  sampleSize?: number;
  checks: ReconcileCheck[];
  // Overridable in tests.
  random?: () => number;
  concurrency?: number;
  name?: string;
}

export function reconcileJob({ reps, sampleSize = 25, checks, random = Math.random, concurrency = 2, name = "reconcile" }: ReconcileJobOptions): SyncJob {
  return {
    name,
    async run(ctx) {
      const sample = pickSample(await resolveReps(reps, ctx), sampleSize, random);
      let drift = 0;
      const result = await eachRep(ctx, sample, async (repDid) => {
        let found = 0;
        for (const check of checks) {
          await ctx.throttle();
          const rows = await check.compare(repDid, ctx.store);
          if (rows.length) found += await ctx.store.recordDrift(rows, ctx.runId);
        }
        drift += found;
        return { fetched: checks.length, written: found };
      }, { concurrency, job: name });
      return { ...result, drift };
    },
  };
}

// Volumes: every (period, column) value, local vs ByDesign's current report.
// ignorePeriod: leave out periods still moving (e.g. today's open week), which differ by design.
export function volumesCheck(client: Pick<ByDesignClient, "getVolumeReport">, { ignorePeriod }: { ignorePeriod?: (periodKey: string) => boolean } = {}): ReconcileCheck {
  return {
    name: "volumes",
    async compare(repDid, store) {
      const remote = volumeRows(repDid, await client.getVolumeReport(repDid)).volumes;
      const local = await store.volumesOf(repDid);
      const keep = (row: { periodKey: string }) => !ignorePeriod?.(row.periodKey);
      return diff("volumes", repDid,
        new Map(local.filter(keep).map((row) => [`${row.periodKey}|${row.column}`, String(row.value)])),
        new Map(remote.filter(keep).map((row) => [`${row.periodKey}|${row.column}`, String(row.value)])));
    },
  };
}

// Commissions: every bonus run and bonus type amount.
export function commissionsCheck(client: Pick<ByDesignClient, "getCommissions">): ReconcileCheck {
  const key = (row: { kind: string; bonusRunKey: string; description: string; seq: number }) => `${row.kind}|${row.bonusRunKey}|${row.description}|${row.seq}`;
  return {
    name: "commissions",
    async compare(repDid, store) {
      const remote = commissionRows(repDid, await client.getCommissions(repDid)).rows;
      const local = await store.commissionsOf(repDid);
      return diff("commissions", repDid,
        new Map(local.map((row) => [key(row), String(row.amount)])),
        new Map(remote.map((row) => [key(row), String(row.amount)])));
    },
  };
}

// Downline: membership of the rep's snapshot vs a live load. For roots whose downline was snapshotted.
export function downlineCheck(loadDownline: (repDid: string) => Promise<DownlineMember[]>): ReconcileCheck {
  return {
    name: "downline",
    async compare(repDid, store) {
      const local = await store.downlineOf(repDid);
      const remote = await loadDownline(repDid);
      return diff("downline", repDid,
        new Map(local.map((row) => [row.memberRepDid, row.parentRepDid ?? ""])),
        new Map(remote.map((member) => [member.repDid, member.parentRepDid ?? ""])));
    },
  };
}

// Compares two key → value maps as text. Numbers are compared as ByDesign sent them, never rounded.
export function diff(check: string, repDid: string, local: Map<string, string>, remote: Map<string, string>): DriftRow[] {
  const rows: DriftRow[] = [];
  for (const [itemKey, value] of remote) {
    if (!local.has(itemKey)) rows.push({ check, repDid, itemKey, kind: "missing_local", local: null, remote: value });
    else if (!sameValue(local.get(itemKey)!, value)) rows.push({ check, repDid, itemKey, kind: "mismatch", local: local.get(itemKey)!, remote: value });
  }
  for (const [itemKey, value] of local) {
    if (!remote.has(itemKey)) rows.push({ check, repDid, itemKey, kind: "missing_remote", local: value, remote: null });
  }
  return rows;
}

// "120" and "120.00" are the same number (Postgres numeric keeps the scale it was given).
function sameValue(a: string, b: string): boolean {
  if (a === b) return true;
  const x = Number(a);
  const y = Number(b);
  return a !== "" && b !== "" && Number.isFinite(x) && Number.isFinite(y) && x === y;
}

export function pickSample<T>(items: T[], size: number, random: () => number = Math.random): T[] {
  const pool = [...items];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.max(0, size));
}
