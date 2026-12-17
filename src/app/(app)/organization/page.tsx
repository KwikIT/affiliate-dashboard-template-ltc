import type { Metadata } from "next";
import { getData, getMe, RANKS } from "@/lib/data";
import { downline, orgSummary, atRisk, productMix } from "@/lib/data/queries";
import { OrganizationOverviewClient } from "./OrganizationOverviewClient";
import { PERIODS, LEGS, TREES, MARKETS, keyOf, type OrgSummaryRow, type PersonRow } from "./orgFilters";

export const metadata: Metadata = { title: "Organization" };

export default function Page() {
  const ds = getData();
  const me = getMe(ds);
  const asById = Object.fromEntries(ds.autoships.map((a) => [a.id, a]));

  /* Every filter combination is computed once here (4 periods × 3 legs × 2 trees × 6 markets) so the client switches instantly. */
  const summaries: Record<string, OrgSummaryRow> = {};
  const risk: Record<string, string[]> = {};
  for (const leg of LEGS) for (const tree of TREES) for (const market of MARKETS) {
    const base = { leg, tree, market };
    risk[keyOf(0, leg, tree, market)] = atRisk(ds, base).map((r) => r.id);
    const reps = downline(ds, base);
    for (const days of PERIODS) {
      const sm = orgSummary(ds, { ...base, days });
      summaries[keyOf(days, leg, tree, market)] = {
        total: sm.total, active: sm.active, activeLeft: sm.activeLeft, activeRight: sm.activeRight, totalLeft: sm.totalLeft, totalRight: sm.totalRight,
        earners: sm.earners, onSubscription: sm.onSubscription, notOnSubscription: sm.notOnSubscription,
        orders: sm.orders, orderVolume: sm.orderVolume, orderSales: sm.orderSales, newReps: sm.newReps,
        byRank: sm.byRank.map((b) => b.count),
        mix: productMix(ds, reps, days).map((m) => ({ family: m.family, qv: m.qv, orders: m.orders, sales: Math.round(m.sales * 100) / 100, share: m.share })),
      };
    }
  }

  const people: PersonRow[] = downline(ds).map((r) => {
    const as = r.autoshipId ? asById[r.autoshipId] : null;
    return {
      id: r.id, name: r.name, rank: r.paidAsRankIdx, pvq: r.pvq, active: r.active,
      autoship: as ? as.status : null, lastOrderDate: r.lastOrderDate,
      leg: r.path.startsWith("0") ? "left" : "right", personal: r.sponsorId === me.id, market: r.market,
      joinDate: r.joinDate, level: r.level, customers: r.customerIds.length, earned: r.earnedThisPeriod,
    };
  });

  return (
    <OrganizationOverviewClient
      me={{ name: me.name, first: me.first, rank: RANKS[me.paidAsRankIdx].name, lvq: me.lvq, rvq: me.rvq, wklq: me.wklq }}
      today={ds.today}
      summaries={summaries}
      risk={risk}
      people={people}
    />
  );
}
