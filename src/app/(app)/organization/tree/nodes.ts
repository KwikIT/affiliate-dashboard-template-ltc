/**
 * Compact placement-tree nodes shared by the Downline Tree and the 3D Explorer.
 * Built on the server from the full dataset; the client only ever sees these rows.
 */
import type { Dataset } from "@/lib/data/types";
import { daysAgo } from "@/lib/data/queries";

export interface TreeNode {
  id: string;
  name: string;
  /** Paid-as rank index into RANKS */
  rank: number;
  lifetimeRank: number;
  pvq: number;
  cvq: number;
  active: boolean;
  autoship: boolean;
  autoshipStatus: string | null;
  autoshipNext: string | null;
  autoshipQV: number;
  path: string;
  side: "L" | "R" | "";
  depth: number;
  level: number;
  leftChildId: string | null;
  rightChildId: string | null;
  placementId: string | null;
  sponsorId: string | null;
  joinDate: string;
  cancelled: boolean;
  /** Joined within the last 30 days */
  newEnroll: boolean;
  legQV: { left: number; right: number };
  wklq: number;
  binaryQualified: boolean;
  personallySponsoredCount: number;
  personallySponsoredIds: string[];
  psActive: number;
  psActiveLeft: number;
  psActiveRight: number;
  customers: number;
  market: string;
  lastOrderDate: string | null;
  orderCount: number;
  phone: string;
  email: string;
}

export function buildTreeNodes(ds: Dataset): TreeNode[] {
  const asById = Object.fromEntries(ds.autoships.map((a) => [a.id, a]));
  return ds.reps.map((r) => {
    const as = r.autoshipId ? asById[r.autoshipId] : null;
    return {
      id: r.id,
      name: r.name,
      rank: r.paidAsRankIdx,
      lifetimeRank: r.lifetimeRankIdx,
      pvq: r.pvq,
      cvq: r.cvq,
      active: r.active,
      autoship: !!(as && as.status === "Active"),
      autoshipStatus: as ? as.status : null,
      autoshipNext: as ? as.nextDate : null,
      autoshipQV: as ? as.qv : 0,
      path: r.path,
      side: r.side,
      depth: r.depth,
      level: r.level,
      leftChildId: r.leftChildId,
      rightChildId: r.rightChildId,
      placementId: r.placementId,
      sponsorId: r.sponsorId,
      joinDate: r.joinDate,
      cancelled: r.cancelled,
      newEnroll: daysAgo(ds.today, r.joinDate) <= 30,
      legQV: { left: r.lvq, right: r.rvq },
      wklq: r.wklq,
      binaryQualified: r.binaryQualified,
      personallySponsoredCount: r.personallySponsoredIds.length,
      personallySponsoredIds: r.personallySponsoredIds,
      psActive: r.psActive,
      psActiveLeft: r.psActiveLeft,
      psActiveRight: r.psActiveRight,
      customers: r.customerIds.length,
      market: r.market,
      lastOrderDate: r.lastOrderDate,
      orderCount: r.orderCount,
      phone: r.phone,
      email: r.email,
    };
  });
}

/** Whole-subtree rollups keyed by node id (client-safe, pure). */
export interface Rollup { count: number; volume: number; active: number; maxDepth: number; customers: number }

export function computeRollups(nodes: TreeNode[]): Record<string, Rollup> {
  const byId: Record<string, TreeNode> = {};
  for (const n of nodes) byId[n.id] = n;
  const out: Record<string, Rollup> = {};
  const sorted = [...nodes].sort((a, b) => b.depth - a.depth);
  for (const n of sorted) {
    const l = n.leftChildId ? out[n.leftChildId] : undefined;
    const r = n.rightChildId ? out[n.rightChildId] : undefined;
    out[n.id] = {
      count: 1 + (l?.count ?? 0) + (r?.count ?? 0),
      volume: (n.cancelled ? 0 : n.pvq) + (l?.volume ?? 0) + (r?.volume ?? 0),
      active: (n.active ? 1 : 0) + (l?.active ?? 0) + (r?.active ?? 0),
      maxDepth: Math.max(n.depth, l?.maxDepth ?? n.depth, r?.maxDepth ?? n.depth),
      customers: n.customers + (l?.customers ?? 0) + (r?.customers ?? 0),
    };
  }
  return out;
}

export const rankTier = (idx: number): "neutral" | "success" | "info" | "brand" | "purple" =>
  idx >= 8 ? "purple" : idx >= 5 ? "brand" : idx >= 2 ? "info" : idx >= 1 ? "success" : "neutral";
