// Read helpers for the "served from sync" screens. Every helper takes the request's RepScope
// (@kwikit/rep-scope) and filters through it, so a rep only reads their own rows or their downline's:
//
// - One target rep (from the URL or the rep themself): assertInScope first (403 outside the scope).
// - The rep's team: rep-scope's downline predicate, i.e. the live (cached) ByDesign genealogy, never the
//   local snapshot. An empty downline matches nothing; a ByDesign failure throws (502), never "all".
//
// Rows come back as ByDesign sent them, with syncedAt for "data as of". The helpers don't aggregate:
// totals a screen shows come from ByDesign (a report row), not from adding rows up here.

import { and, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { assertInScope, downlineOrders, requireAdmin, type Access, type RepScope } from "@kwikit/rep-scope";
import { scopeWhere } from "@kwikit/rep-scope/drizzle";
import { syncCommissions, syncDownline, syncDrift, syncPeriods, syncRanks, syncReps, syncRuns, syncVolumes } from "./schema";
import type { SyncDatabase } from "./store";

export interface TargetQuery {
  // Defaults to the signed-in rep.
  repDid?: string;
  // Defaults per helper: "downline" for volumes, ranks, profile and downline; "own" for commissions.
  access?: Access;
}

// The two ByDesign trees, from the synced rep info: "sponsorship" follows SponsorRepDID (who enrolled whom),
// "binary" follows UplineRepDID (placement). Both copied as ByDesign sent them; nothing here moves a rep.
export type TreeType = "sponsorship" | "binary";

export interface TreeMember {
  repDid: string;
  parentRepDid: string;
  // Levels below the tree's top: 1 = directly under it. A position in the tree, not a comp value.
  depth: number;
  firstName: string | null;
  lastName: string | null;
  rankTypeId: number | null;
  status: string | null;
  joinDate: string | null;
}

// A guard against a loop in bad data, far deeper than any real tree.
const MAX_TREE_DEPTH = 200;

export function createSyncReader(db: SyncDatabase) {
  async function target(scope: RepScope, query: TargetQuery, fallback: Access): Promise<string> {
    return assertInScope(scope, query.repDid ?? scope.self, query.access ?? fallback);
  }

  // The rep's team (rep excluded) as a WHERE on a rep column, through rep-scope's downline predicate.
  async function teamWhere(scope: RepScope, repColumn: typeof syncVolumes.repDid | typeof syncRanks.repDid | typeof syncReps.repDid): Promise<SQL> {
    return scopeWhere(await downlineOrders(scope), { rep: repColumn });
  }

  return {
    // One rep's volume rows, optionally for some periods.
    async volumes(scope: RepScope, query: TargetQuery & { periodKeys?: string[] } = {}) {
      const repDid = await target(scope, query, "downline");
      const filters = [eq(syncVolumes.repDid, repDid)];
      if (query.periodKeys?.length) filters.push(inArray(syncVolumes.periodKey, query.periodKeys));
      return db.select().from(syncVolumes).where(and(...filters));
    },

    // Volume rows of everyone in the rep's downline for some periods (team views).
    async teamVolumes(scope: RepScope, { periodKeys }: { periodKeys: string[] }) {
      if (!periodKeys.length) return [];
      return db.select().from(syncVolumes).where(and(await teamWhere(scope, syncVolumes.repDid), inArray(syncVolumes.periodKey, periodKeys)));
    },

    async ranks(scope: RepScope, query: TargetQuery & { periodKeys?: string[] } = {}) {
      const repDid = await target(scope, query, "downline");
      const filters = [eq(syncRanks.repDid, repDid)];
      if (query.periodKeys?.length) filters.push(inArray(syncRanks.periodKey, query.periodKeys));
      return db.select().from(syncRanks).where(and(...filters));
    },

    async teamRanks(scope: RepScope, { periodKeys }: { periodKeys: string[] }) {
      if (!periodKeys.length) return [];
      return db.select().from(syncRanks).where(and(await teamWhere(scope, syncRanks.repDid), inArray(syncRanks.periodKey, periodKeys)));
    },

    // Commissions are personal: "own" unless the route passes another access on purpose.
    async commissions(scope: RepScope, query: TargetQuery = {}) {
      const repDid = await target(scope, query, "own");
      return db.select().from(syncCommissions).where(eq(syncCommissions.repDid, repDid));
    },

    async profile(scope: RepScope, query: TargetQuery = {}) {
      const repDid = await target(scope, query, "downline");
      const [row] = await db.select().from(syncReps).where(eq(syncReps.repDid, repDid));
      return row ?? null;
    },

    // Profiles of the rep's team (for lists). Membership from live genealogy, fields from the snapshot.
    async teamProfiles(scope: RepScope) {
      return db.select().from(syncReps).where(await teamWhere(scope, syncReps.repDid));
    },

    // The genealogy snapshot under a root the rep may see (display only: e.g. a tree as of last night).
    async downlineSnapshot(scope: RepScope, query: TargetQuery = {}) {
      const root = await target(scope, query, "downline");
      return db.select().from(syncDownline).where(eq(syncDownline.rootRepDid, root));
    },

    // A rep's subtree in one tree, from last night's sync_reps (one indexed recursive query, no ByDesign call).
    // The top must be in the rep's scope (themself or their live downline). For display and team pages;
    // who may see whom stays rep-scope's live genealogy.
    async tree(scope: RepScope, query: TargetQuery & { tree: TreeType; maxDepth?: number }): Promise<TreeMember[]> {
      const top = await target(scope, query, "downline");
      const parent = query.tree === "binary" ? sql.raw("upline_rep_did") : sql.raw("sponsor_rep_did");
      const limit = Math.min(Math.max(query.maxDepth ?? MAX_TREE_DEPTH, 1), MAX_TREE_DEPTH);
      const result = await db.execute(sql`
        with recursive t as (
          select rep_did, ${parent} as parent_rep_did, 1 as depth from sync_reps where ${parent} = ${top} and rep_did <> ${top}
          union
          select r.rep_did, r.${parent}, t.depth + 1 from sync_reps r join t on r.${parent} = t.rep_did
          where t.depth < ${limit} and r.rep_did <> ${top}
        )
        select distinct on (t.rep_did) t.rep_did, t.parent_rep_did, t.depth, r.first_name, r.last_name, r.rank_type_id, r.status, r.join_date
        from t join sync_reps r on r.rep_did = t.rep_did
        order by t.rep_did, t.depth`);
      const rows = (Array.isArray(result) ? result : (result as { rows: Record<string, unknown>[] }).rows) as Record<string, unknown>[];
      return rows
        .map((r) => ({
          repDid: String(r.rep_did), parentRepDid: String(r.parent_rep_did), depth: Number(r.depth),
          firstName: (r.first_name as string | null) ?? null, lastName: (r.last_name as string | null) ?? null,
          rankTypeId: r.rank_type_id == null ? null : Number(r.rank_type_id), status: (r.status as string | null) ?? null, joinDate: (r.join_date as string | null) ?? null,
        }))
        .sort((a, b) => a.depth - b.depth || a.repDid.localeCompare(b.repDid));
    },

    // Period rows are not rep data: any signed-in rep may list them.
    async periods({ kind, limit = 50 }: { kind: string; limit?: number }) {
      return db.select().from(syncPeriods).where(eq(syncPeriods.kind, kind)).orderBy(desc(syncPeriods.periodStart)).limit(limit);
    },

    // When the job last finished cleanly, for "data as of …". Null before the first run.
    async freshness(job: string): Promise<Date | null> {
      const [row] = await db.select({ finishedAt: syncRuns.finishedAt }).from(syncRuns)
        .where(and(eq(syncRuns.job, job), inArray(syncRuns.status, ["ok", "partial"])))
        .orderBy(desc(syncRuns.finishedAt)).limit(1);
      return row?.finishedAt ?? null;
    },

    // Admin: recent runs and a run's drift findings.
    async runs(scope: RepScope, { limit = 50 }: { limit?: number } = {}) {
      requireAdmin(scope);
      return db.select().from(syncRuns).orderBy(desc(syncRuns.id)).limit(limit);
    },

    async drift(scope: RepScope, { runId }: { runId?: number } = {}) {
      requireAdmin(scope);
      let id = runId;
      if (id === undefined) {
        const [last] = await db.select({ id: syncRuns.id }).from(syncRuns).where(eq(syncRuns.job, "reconcile")).orderBy(desc(syncRuns.id)).limit(1);
        if (!last) return [];
        id = last.id;
      }
      return db.select().from(syncDrift).where(eq(syncDrift.runId, id));
    },
  };
}

export type SyncReader = ReturnType<typeof createSyncReader>;
