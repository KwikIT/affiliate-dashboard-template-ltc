// The genealogy tree page (F5): a rep's subtree in the sponsorship or binary tree, from last night's sync.
// Members and parents from sync_reps (reader.tree), binary legs from newu_binary_legs, both copied from
// ByDesign; nothing is placed or counted here. The top must be the rep or someone in their live downline
// (rep-scope). Display only: who may see whom stays rep-scope's live genealogy.

import type { RepScope } from "@kwikit/rep-scope";
import { createSyncReader, type TreeMember, type TreeType } from "@kwikit/sync-core/drizzle";
import { inArray } from "drizzle-orm";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { BffError } from "@kwikit/bff-core";
import { newuBinaryLegs } from "@/server/sync/schema";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = PgDatabase<any, any, any>;

export interface TreeNode extends TreeMember {
  // Binary tree only: the member's side under its parent ("L" / "R"), null when ByDesign sent none.
  leg: "L" | "R" | null;
}

export interface TreePage {
  tree: TreeType;
  top: string;
  members: TreeNode[];
  // When the reps sync last finished: show "as of …". Null before the first sync.
  asOf: string | null;
}

export async function loadTree(
  { db, scope }: { db: Db; scope: RepScope },
  query: { tree?: string | null; repDid?: string | null; maxDepth?: string | number | null },
): Promise<TreePage> {
  const tree = query.tree ?? "binary";
  if (tree !== "binary" && tree !== "sponsorship") throw new BffError("BAD_REQUEST");
  const depth = query.maxDepth == null || query.maxDepth === "" ? undefined : Number(query.maxDepth);
  if (depth !== undefined && (!Number.isInteger(depth) || depth < 1)) throw new BffError("BAD_REQUEST");

  const reader = createSyncReader(db);
  const members = await reader.tree(scope, { tree, repDid: query.repDid || undefined, maxDepth: depth });
  const legs = new Map<string, string | null>();
  if (tree === "binary") {
    const ids = members.map((m) => m.repDid);
    for (let i = 0; i < ids.length; i += 5000) {
      const rows = await db.select({ repDid: newuBinaryLegs.repDid, leg: newuBinaryLegs.binaryLeg }).from(newuBinaryLegs).where(inArray(newuBinaryLegs.repDid, ids.slice(i, i + 5000)));
      for (const row of rows) legs.set(row.repDid, row.leg);
    }
  }
  const asOf = await reader.freshness("reps");
  return {
    tree,
    top: query.repDid || scope.self,
    members: members.map((m) => {
      const leg = legs.get(m.repDid);
      return { ...m, leg: leg === "L" || leg === "R" ? leg : null };
    }),
    asOf: asOf?.toISOString() ?? null,
  };
}
