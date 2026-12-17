import type { Metadata } from "next";
import { getData, getMe, RANKS } from "@/lib/data";
import type { WeeklyPeriod } from "@/lib/data";
import { CommissionsClient, type SummaryTotals } from "./CommissionsClient";

export const metadata: Metadata = { title: "Commission Summary" };

const round2 = (n: number) => Math.round(n * 100) / 100;
const sum = <T,>(rows: T[], f: (r: T) => number) => round2(rows.reduce((a, r) => a + f(r), 0));

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const ds = getData();
  const me = getMe(ds);
  const year = ds.today.slice(0, 4);
  const closed = ds.weekly.filter((w) => w.status !== "Open");
  const ytd = closed.filter((w) => w.end.startsWith(year));
  const highest = closed.reduce<WeeklyPeriod | null>((best, w) => (!best || w.payout > best.payout ? w : best), null);
  const monthlyClosed = ds.monthly.filter((m) => m.status !== "Open");

  const totals: SummaryTotals = {
    year,
    ytdGross: sum(ytd, (w) => w.gross),
    ytdPayout: sum(ytd, (w) => w.payout),
    ytdPeriods: ytd.length,
    trailing4: sum(closed.slice(0, 4), (w) => w.gross),
    trailing12: sum(closed.slice(0, 12), (w) => w.gross),
    highest: highest?.payout ?? 0,
    highestId: highest?.id ?? null,
    lifetimeGross: sum(closed, (w) => w.gross),
    monthlyYtd: sum(monthlyClosed.filter((m) => m.start.startsWith(year)), (m) => m.total),
    monthlyPeriods: monthlyClosed.length,
  };

  // detail-row counts per period and bonus (for the breakdown table and the "view details" links)
  const rowsByPeriod: Record<string, Record<string, number>> = {};
  for (const d of ds.details) {
    const bucket = (rowsByPeriod[d.periodId] ??= {});
    bucket[d.bonusKey] = (bucket[d.bonusKey] ?? 0) + 1;
  }

  const lastUpdated = ds.volumes.reduce((max, v) => (v.updated > max ? v.updated : max), ds.volumes[0]?.updated ?? ds.today);
  const initialPeriod = typeof sp.period === "string" && ds.weekly.some((w) => w.id === sp.period) ? sp.period : undefined;

  return (
    <CommissionsClient
      me={{ name: me.name, first: me.first, rankName: RANKS[me.paidAsRankIdx].name }}
      periods={ds.weekly}
      monthly={ds.monthly}
      rowsByPeriod={rowsByPeriod}
      totals={totals}
      lastUpdated={lastUpdated}
      initialPeriod={initialPeriod}
      counts={{ summary: ds.weekly.length, details: ds.details.length, volumes: ds.volumes.length }}
    />
  );
}
