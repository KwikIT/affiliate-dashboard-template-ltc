import type { Metadata } from "next";
import { getData, getMe, RANKS } from "@/lib/data";
import { daysAgo } from "@/lib/data/queries";
import { RecognitionClient, type PersonMeta, type RecognitionProps, type Window } from "./RecognitionClient";

export const metadata: Metadata = { title: "Recognition" };

const WINDOWS: Window[] = [7, 30, 90];

export default function Page() {
  const ds = getData();
  const me = getMe(ds);
  const rec = ds.recognition;
  const downline = ds.reps.filter((r) => r.id !== me.id && !r.cancelled);
  const repIds = new Set(downline.map((r) => r.id));

  // Compact per-person meta so the four filters (leg · tree · market) run client-side.
  const people: Record<string, PersonMeta> = {};
  for (const r of downline) people[r.id] = { name: r.name, first: r.first, leg: r.path.startsWith("0") ? "left" : "right", personal: r.sponsorId === me.id, market: r.market, rankIdx: r.paidAsRankIdx, level: r.level, tone: r.tone };

  // Weeks since the advancement before this one, from the per-week rank history (oldest → newest).
  const weeksSinceLast: Record<string, number | null> = {};
  for (const a of rec.rankAdvancements) {
    const hist = ds.rankHistoryByRep[a.repId] ?? [];
    const L = hist.length - 1;
    let found: number | null = null;
    for (let k = L - 1; k >= 1; k--) if (hist[k] > hist[k - 1]) { found = L - k; break; }
    weeksSinceLast[a.repId] = found;
  }

  // Team velocity recomputed for each period window from the real orders / join dates.
  const custOwner: Record<string, string> = {};
  for (const c of ds.customers) custOwner[c.id] = c.sponsorId;
  type Agg = { volume: number[]; orders: number[]; customers: number[]; distributors: number[] };
  const agg: Record<string, Agg> = {};
  const bucket = (id: string) => (agg[id] ??= { volume: [0, 0, 0], orders: [0, 0, 0], customers: [0, 0, 0], distributors: [0, 0, 0] });
  for (const o of ds.orders) {
    if (o.status === "Void" || o.status === "Returned") continue;
    const d = daysAgo(ds.today, o.date);
    if (d > 90) continue;
    const owner = o.buyerType === "rep" ? o.buyerId : custOwner[o.buyerId];
    if (!owner || !repIds.has(owner)) continue;
    const b = bucket(owner);
    WINDOWS.forEach((w, i) => { if (d <= w) { b.volume[i] += o.qv; b.orders[i] += 1; } });
  }
  for (const c of ds.customers) {
    if (!repIds.has(c.sponsorId)) continue;
    const d = daysAgo(ds.today, c.joinDate);
    WINDOWS.forEach((w, i) => { if (d <= w) bucket(c.sponsorId).customers[i] += 1; });
  }
  for (const r of downline) {
    const sponsorId = r.sponsorId;
    if (!sponsorId || !repIds.has(sponsorId)) continue;
    const d = daysAgo(ds.today, r.joinDate);
    WINDOWS.forEach((w, i) => { if (d <= w) bucket(sponsorId).distributors[i] += 1; });
  }
  const sellers = Object.fromEntries(WINDOWS.map((w, i) => [w, Object.entries(agg).filter(([, a]) => a.volume[i] > 0).map(([repId, a]) => ({ repId, volume: Math.round(a.volume[i]), orders: a.orders[i] })).sort((a, b) => b.volume - a.volume).slice(0, 15)])) as RecognitionProps["velocity"]["sellers"];
  const enrollers = Object.fromEntries(WINDOWS.map((w, i) => [w, Object.entries(agg).filter(([, a]) => a.customers[i] + a.distributors[i] > 0).map(([repId, a]) => ({ repId, customers: a.customers[i], distributors: a.distributors[i] })).sort((a, b) => b.customers + b.distributors - a.customers - a.distributors).slice(0, 15)])) as RecognitionProps["velocity"]["enrollers"];

  const props: RecognitionProps = {
    today: ds.today,
    me: { first: me.first, name: me.name, rankName: RANKS[me.paidAsRankIdx].name },
    markets: Array.from(new Set(downline.map((r) => r.market))).sort(),
    people,
    rank: {
      advancements: rec.rankAdvancements.map((a) => ({ ...a, weeksSinceLast: weeksSinceLast[a.repId] ?? null })),
      close: rec.closeToNextRank,
      firstChecks: rec.firstChecks,
      personalHighs: rec.personalHighs,
    },
    velocity: { sellers, enrollers, firstCustomer: rec.firstCustomer, firstDistributor: rec.firstDistributor },
  };
  return <RecognitionClient {...props} />;
}
