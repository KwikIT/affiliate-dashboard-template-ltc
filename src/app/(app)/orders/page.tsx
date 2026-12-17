import type { Metadata } from "next";
import { getData } from "@/lib/data";
import { downline, ordersIn, productMix, type Leg, type Tree } from "@/lib/data/queries";
import { rowContext, toRow } from "./_shared/rows";
import { OrdersSummaryClient, type MixRow } from "./OrdersSummaryClient";

export const metadata: Metadata = { title: "Order Summary" };

const round2 = (n: number) => Math.round(n * 100) / 100;

export default function Page() {
  const ds = getData();
  const ctx = rowContext(ds);
  const reps = downline(ds);
  const rows = ordersIn(ds, reps, 180).map((o) => toRow(o, ctx));
  const markets = [...new Set(reps.map((r) => r.market))].sort((a, b) => (a === "US" ? -1 : b === "US" ? 1 : a.localeCompare(b)));

  // Product-family mix for every filter combination the client offers (period × leg × tree × market).
  const mix: Record<string, MixRow[]> = {};
  const legs: Leg[] = ["both", "left", "right"];
  const trees: Tree[] = ["binary", "personal"];
  for (const days of [30, 90, 180]) for (const leg of legs) for (const tree of trees) for (const market of ["All", ...markets]) {
    mix[`${days}|${leg}|${tree}|${market}`] = productMix(ds, downline(ds, { leg, tree, market }), days).map((m) => ({ family: m.family, qv: m.qv, orders: m.orders, sales: round2(m.sales), share: m.share }));
  }

  return <OrdersSummaryClient rows={rows} markets={markets} mix={mix} today={ds.today} />;
}
