import type { Metadata } from "next";
import { getData, getMe, RANKS, LOYALTY_MIN_QV, LOYALTY_TIERS, retailTier } from "@/lib/data";
import { downline } from "@/lib/data/queries";
import { RewardsClient, type MonthCell, type CreditRow, type TeamNear } from "./RewardsClient";

export const metadata: Metadata = { title: "New U Rewards" };

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export default function Page() {
  const ds = getData();
  const me = getMe(ds);
  const autoship = ds.autoships.find((a) => a.id === me.autoshipId) ?? null;

  // ── Streak calendar: last 12 months from my autoship orders; months older than the order history come from the loyalty record.
  const myAuto = ds.orders.filter((o) => o.buyerId === me.id && o.type === "Autoship" && o.status !== "Void");
  // Orders are newest first; the oldest Autoship order marks where the generated order history begins (enrollment orders go back further).
  const oldestAutoship = [...ds.orders].reverse().find((o) => o.type === "Autoship");
  const historyFrom = oldestAutoship ? oldestAutoship.date.slice(0, 7) : ds.today.slice(0, 7);
  const byMonth = new Map<string, { qv: number; number: string; date: string; status: string }>();
  for (const o of myAuto) {
    const k = o.date.slice(0, 7);
    const cur = byMonth.get(k);
    if (!cur || o.qv > cur.qv) byMonth.set(k, { qv: o.qv, number: o.number, date: o.date, status: o.status });
  }
  const t = new Date(ds.today + "T12:00:00Z");
  const months: MonthCell[] = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - i, 1));
    const key = d.toISOString().slice(0, 7);
    const label = `${MONTH_SHORT[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`;
    const o = byMonth.get(key);
    const inHistory = key > historyFrom; // the first month of the history can be partial, so it falls back to the loyalty record
    if (o) {
      const qualifying = o.qv > LOYALTY_MIN_QV && o.status !== "Returned";
      months.push({ key, label, state: qualifying ? "qualified" : "low", qv: o.qv, orderNumber: o.number, date: o.date, source: "order", current: i === 0 });
    } else if (inHistory) {
      months.push({ key, label, state: i === 0 ? "pending" : "missed", qv: 0, orderNumber: null, date: null, source: "order", current: i === 0 });
    } else {
      // Older than the order history: infer from the loyalty record (streak counted back from last month, one strike just before it).
      const monthsBack = i; // 11 = oldest
      const inStreak = monthsBack <= me.loyalty.months;
      const isStrike = !inStreak && me.loyalty.strikes > 0 && monthsBack === me.loyalty.months + 1;
      months.push({ key, label, state: inStreak ? "qualified" : isStrike ? "missed" : "none", qv: inStreak ? (autoship?.qv ?? 0) : 0, orderNumber: null, date: null, source: "record", current: false });
    }
  }

  // ── Product credits from the retail tiers, per weekly period.
  const credits: CreditRow[] = ds.weekly.map((w) => {
    const tier = retailTier(w.cvq);
    return { id: w.id, start: w.start, end: w.end, status: w.status, cvq: w.cvq, pct: tier.pct, credits: tier.credits };
  });

  // ── Team loyalty.
  const team = downline(ds).filter((r) => r.autoshipId);
  const byTier = LOYALTY_TIERS.map((tier) => ({ status: tier.status, count: team.filter((r) => r.loyalty.status === tier.status).length }));
  const near: TeamNear[] = team
    .filter((r) => r.loyalty.nextStatus && r.loyalty.monthsToNext === 1)
    .sort((a, b) => b.loyalty.months - a.loyalty.months || a.name.localeCompare(b.name))
    .slice(0, 12)
    .map((r) => ({ id: r.id, name: r.name, rank: RANKS[r.paidAsRankIdx].name, level: r.level, status: r.loyalty.status, nextStatus: r.loyalty.nextStatus!, months: r.loyalty.months, strikes: r.loyalty.strikes, tone: r.tone }));
  const noAutoship = downline(ds).filter((r) => !r.autoshipId).length;

  return (
    <RewardsClient
      me={{ first: me.first, name: me.name, id: me.id, loyalty: me.loyalty }}
      autoship={autoship ? { id: autoship.id, productName: autoship.productName, qty: autoship.qty, frequency: autoship.frequency, dayOfMonth: autoship.dayOfMonth, nextDate: autoship.nextDate, lastDate: autoship.lastDate, status: autoship.status, qv: autoship.qv, cv: autoship.cv, amount: autoship.amount, successfulOrders: autoship.successfulOrders, createdDate: autoship.createdDate } : null}
      months={months}
      credits={credits}
      team={{ total: team.length, noAutoship, byTier, near }}
      today={ds.today}
    />
  );
}
