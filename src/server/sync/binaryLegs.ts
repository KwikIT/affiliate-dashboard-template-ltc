// Nightly job: the binary leg of every rep under the root, from DrillDown (one call per NEWU rank, with a wide
// window so nobody is left out). Copies RepDID + BinaryLeg only; the rest of the response (email, phone, QV)
// is dropped. A failed call fails the job and keeps last night's legs: never a half list.

import { log } from "@kwikit/bff-core";
import type { ByDesignClient } from "@kwikit/bydesign-client";
import type { JobContext, JobResult, SyncJob } from "@kwikit/sync-core";
import { eq } from "drizzle-orm";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { getOrganizationDrillDown, NEWU_RANK_TYPE_IDS } from "@/server/bff/bydesign/personal";
import { newuBinaryLegs } from "./schema";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = PgDatabase<any, any, any>;

export const BINARY_LEGS_JOB = "binary_legs";
const WINDOW_START = "2000-01-01";

export function binaryLegsJob({ db, client, rootRepDid, rankTypeIds = NEWU_RANK_TYPE_IDS, today = () => new Date() }: {
  db: Db;
  client: ByDesignClient;
  rootRepDid: string;
  rankTypeIds?: readonly number[];
  today?: () => Date;
}): SyncJob {
  return {
    name: BINARY_LEGS_JOB,
    async run(ctx: JobContext): Promise<JobResult> {
      // Through tomorrow (UTC), so today's joins are in whatever ByDesign's zone is.
      const end = new Date(today().getTime() + 86_400_000).toISOString().slice(0, 10);
      const legs = new Map<string, string | null>();
      let fetched = 0;
      for (const rankTypeID of rankTypeIds) {
        if (ctx.signal.aborted) throw new Error("aborted");
        await ctx.throttle();
        const members = await getOrganizationDrillDown(client, rootRepDid, { rankTypeID, treeType: "Binary", startDate: WINDOW_START, endDate: end });
        fetched += members.length;
        for (const m of members) legs.set(m.RepDID, m.BinaryLeg === "L" || m.BinaryLeg === "R" ? m.BinaryLeg : null);
      }
      const rows = [...legs].map(([repDid, binaryLeg]) => ({ repDid, rootRepDid, binaryLeg, runId: ctx.runId, syncedAt: new Date() }));
      await db.transaction(async (tx) => {
        await tx.delete(newuBinaryLegs).where(eq(newuBinaryLegs.rootRepDid, rootRepDid));
        for (let i = 0; i < rows.length; i += 500) await tx.insert(newuBinaryLegs).values(rows.slice(i, i + 500));
      });
      const unknown = rows.filter((r) => !r.binaryLeg).length;
      if (unknown) log("warn", "sync.binary_leg_missing", { runId: ctx.runId, count: unknown });
      return { fetched, written: rows.length, failed: 0, skipped: unknown };
    },
  };
}
