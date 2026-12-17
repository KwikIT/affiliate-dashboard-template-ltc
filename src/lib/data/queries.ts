/** Shared organization queries so every page answers the same four filters: period · leg · tree · market. */
import type { Dataset, Rep, Order, Customer } from "./types";
import { ACTIVE_PVQ, RANKS } from "./compplan";
import { PRODUCT_BY_SKU } from "./products";

export type Leg = "both" | "left" | "right";
export type Tree = "personal" | "binary";
export interface OrgFilter { days?: number; leg?: Leg; tree?: Tree; market?: string }

const dayMs = 86400000;
export const daysAgo = (todayIso: string, iso: string | null | undefined) => (iso ? Math.round((new Date(todayIso + "T12:00:00Z").getTime() - new Date(iso.length === 10 ? iso + "T12:00:00Z" : iso).getTime()) / dayMs) : Infinity);

export function downline(ds: Dataset, f: OrgFilter = {}): Rep[] {
  const me = ds.reps.find((r) => r.id === ds.meId)!;
  return ds.reps.filter((r) => {
    if (r.id === me.id || r.cancelled) return false;
    if (f.leg === "left" && !r.path.startsWith("0")) return false;
    if (f.leg === "right" && !r.path.startsWith("1")) return false;
    if (f.tree === "personal" && r.sponsorId !== me.id) return false;
    if (f.market && f.market !== "All" && r.market !== f.market) return false;
    return true;
  });
}

export function ordersIn(ds: Dataset, reps: Rep[], days: number, opts: { includeCustomers?: boolean } = { includeCustomers: true }): Order[] {
  const ids = new Set<string>(reps.map((r) => r.id));
  if (opts.includeCustomers) for (const r of reps) for (const c of r.customerIds) ids.add(c);
  return ds.orders.filter((o) => ids.has(o.buyerId) && o.status !== "Void" && daysAgo(ds.today, o.date) <= days);
}

export function orgSummary(ds: Dataset, f: OrgFilter = {}) {
  const reps = downline(ds, f);
  const days = f.days ?? 30;
  const orders = ordersIn(ds, reps, days);
  const activeIds = new Set(reps.filter((r) => r.active).map((r) => r.id));
  const asById = Object.fromEntries(ds.autoships.map((a) => [a.id, a]));
  const onSub = reps.filter((r) => r.autoshipId && asById[r.autoshipId]?.status === "Active").length;
  const earners = reps.filter((r) => r.earnedThisPeriod >= 20).length;
  const byRank = RANKS.map((rk) => ({ rank: rk, count: reps.filter((r) => r.paidAsRankIdx === rk.idx).length }));
  return {
    total: reps.length,
    active: activeIds.size,
    activeLeft: reps.filter((r) => r.active && r.path.startsWith("0")).length,
    activeRight: reps.filter((r) => r.active && r.path.startsWith("1")).length,
    totalLeft: reps.filter((r) => r.path.startsWith("0")).length,
    totalRight: reps.filter((r) => r.path.startsWith("1")).length,
    earners, onSubscription: onSub, notOnSubscription: reps.length - onSub,
    orders: orders.length, orderVolume: orders.reduce((a, o) => a + o.qv, 0), orderSales: Math.round(orders.reduce((a, o) => a + o.total, 0) * 100) / 100,
    newReps: reps.filter((r) => daysAgo(ds.today, r.joinDate) <= days).length,
    byRank,
  };
}

/** Reps at risk: active today but under 140 PV-Q when the oldest qualification week drops off, with no autoship arriving. */
export function atRisk(ds: Dataset, f: OrgFilter = {}): Rep[] {
  const asById = Object.fromEntries(ds.autoships.map((a) => [a.id, a]));
  return downline(ds, f).filter((r) => r.active && r.pvq < ACTIVE_PVQ * 1.5 && !(r.autoshipId && asById[r.autoshipId]?.status === "Active" && asById[r.autoshipId].qv >= ACTIVE_PVQ)).sort((a, b) => a.pvq - b.pvq);
}

export function productMix(ds: Dataset, reps: Rep[], days = 30) {
  const orders = ordersIn(ds, reps, days);
  const byFamily: Record<string, { qv: number; orders: number; sales: number }> = {};
  for (const o of orders) for (const i of o.items) {
    const fam = PRODUCT_BY_SKU[i.sku]?.family ?? "Other";
    const b = (byFamily[fam] ??= { qv: 0, orders: 0, sales: 0 });
    b.qv += i.qv; b.orders += 1; b.sales += i.price * i.qty;
  }
  const total = Object.values(byFamily).reduce((a, b) => a + b.qv, 0) || 1;
  return Object.entries(byFamily).map(([family, v]) => ({ family, ...v, share: v.qv / total })).sort((a, b) => b.qv - a.qv);
}

export function customersOf(ds: Dataset, reps: Rep[]): Customer[] {
  const ids = new Set(reps.flatMap((r) => r.customerIds));
  return ds.customers.filter((c) => ids.has(c.id));
}
