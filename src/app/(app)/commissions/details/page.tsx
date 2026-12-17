import type { Metadata } from "next";
import { getData, RANKS, repById, customerById } from "@/lib/data";
import { fmtDate, fmtRange } from "@/lib/format";
import type { PeriodOption } from "../shared";
import { DetailsClient, type DetailRow } from "./DetailsClient";

export const metadata: Metadata = { title: "Commission Details" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const ds = getData();
  const reps = repById(ds);
  const customers = customerById(ds);
  const orderById = Object.fromEntries(ds.orders.map((o) => [o.id, o]));
  const weeklyById = Object.fromEntries(ds.weekly.map((w) => [w.id, w]));
  const monthlyById = Object.fromEntries(ds.monthly.map((m) => [m.id, m]));

  const rows: DetailRow[] = ds.details.map((d) => {
    const w = weeklyById[d.periodId];
    const m = monthlyById[d.periodId];
    let href: string | null = null;
    let sourceMeta: string | null = null;
    if (d.sourceType === "rep" && d.sourceId) {
      const r = reps[d.sourceId];
      href = `/organization/distributors?member=${d.sourceId}`;
      sourceMeta = r ? `${RANKS[r.paidAsRankIdx].name} · Level ${r.level} · ${r.path.startsWith("0") ? "left" : "right"} leg` : null;
    } else if (d.sourceType === "customer" && d.sourceId) {
      const c = customers[d.sourceId];
      href = `/organization/customers?customer=${d.sourceId}`;
      sourceMeta = c ? `${c.type} customer · ${c.orderCount} orders` : null;
    } else if (d.sourceType === "order" && d.sourceId) {
      const o = orderById[d.sourceId];
      const number = o?.number ?? d.sourceId.replace(/^O/, "");
      href = `/orders/personal?order=${number}`;
      sourceMeta = o ? `Order ${o.number} · ${fmtDate(o.date)} · ${o.status}` : `Order ${number}`;
    } else if (d.sourceType === "pool") {
      sourceMeta = "Monthly pool · 0.5% of company commissionable volume";
    }
    return {
      ...d,
      href,
      sourceMeta,
      periodLabel: w ? fmtRange(w.start, w.end) : m ? m.label : d.periodId,
      periodStatus: w?.status ?? m?.status ?? "Paid",
      periodKind: w ? "weekly" : "monthly",
    };
  });

  const rowCount: Record<string, number> = {};
  for (const d of ds.details) rowCount[d.periodId] = (rowCount[d.periodId] ?? 0) + 1;
  const periods: PeriodOption[] = [
    ...ds.weekly.map((w) => ({ id: w.id, label: fmtRange(w.start, w.end), status: w.status, kind: "weekly" as const, start: w.start, end: w.end })),
    ...ds.monthly.map((m) => ({ id: m.id, label: m.label, status: m.status, kind: "monthly" as const, start: m.start, end: m.end })),
  ];

  const lastUpdated = ds.volumes.reduce((max, v) => (v.updated > max ? v.updated : max), ds.volumes[0]?.updated ?? ds.today);
  const initialPeriod = typeof sp.period === "string" && periods.some((p) => p.id === sp.period) ? sp.period : undefined;
  const initialBonus = typeof sp.bonus === "string" && rows.some((r) => r.bonusKey === sp.bonus) ? sp.bonus : undefined;

  return (
    <DetailsClient
      rows={rows}
      periods={periods}
      rowCount={rowCount}
      initialPeriod={initialPeriod}
      initialBonus={initialBonus}
      lastUpdated={lastUpdated}
      counts={{ summary: ds.weekly.length, details: ds.details.length, volumes: ds.volumes.length }}
    />
  );
}
