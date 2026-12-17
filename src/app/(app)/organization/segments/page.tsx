import type { Metadata } from "next";
import { getData, getMe, RANKS, ACTIVE_PVQ, autoshipById } from "@/lib/data";
import { fmtDate } from "@/lib/format";
import { SegmentsClient, type Person, type SegmentDTO } from "./SegmentsClient";

export const metadata: Metadata = { title: "Groups & Segments" };

const dayMs = 86400000;
const parse = (iso: string) => new Date(iso.length === 10 ? iso + "T12:00:00Z" : iso).getTime();

export default function Page() {
  const ds = getData();
  const me = getMe(ds);
  const asById = autoshipById(ds);
  const autoStatus = (id: string | null) => (id ? asById[id]?.status ?? null : null);

  // Current week and rolling 5-week qualification window — used to give customers a real PV-Q / this-week figure.
  const weekStart = parse(ds.weekly[0].start);
  const qualStart = parse(ds.weekly[Math.min(4, ds.weekly.length - 1)].start);
  const counts = (status: string) => status !== "Void" && status !== "Returned";
  const custQv: Record<string, { week: number; qual: number }> = {};
  for (const o of ds.orders) {
    if (o.buyerType !== "customer" || !counts(o.status)) continue;
    const t = parse(o.date);
    if (t < qualStart) continue;
    const b = (custQv[o.buyerId] ??= { week: 0, qual: 0 });
    b.qual += o.qv;
    if (t >= weekStart) b.week += o.qv;
  }

  const reps = ds.reps.filter((r) => r.id !== me.id && !r.cancelled);
  const people: Person[] = [
    ...reps.map((r): Person => {
      const next = RANKS[r.paidAsRankIdx + 1];
      return {
        id: r.id, name: r.name, type: "distributor", rank: r.paidAsRankIdx,
        pvq: Math.round(r.pvq), pvc: Math.round(r.pvc), active: r.active, autoship: autoStatus(r.autoshipId),
        joinDate: r.joinDate, lastOrderDate: r.lastOrderDate, orderCount: r.orderCount, lifetimeSpend: r.lifetimeSpend,
        leg: r.path.startsWith("0") ? "left" : "right", level: r.level,
        personallySponsored: r.sponsorId === me.id, referredByMe: r.sponsorId === me.id,
        referrals: r.personallySponsoredIds.length, wklq: r.wklq,
        nextRankPct: next && next.wklq > 0 ? Math.min(1, r.wklq / next.wklq) : 0,
        market: r.market,
      };
    }),
    ...ds.customers.filter((c) => c.sponsorId === me.id).map((c): Person => {
      const qv = custQv[c.id] ?? { week: 0, qual: 0 };
      return {
        id: c.id, name: c.name, type: "customer", rank: null,
        pvq: Math.round(qv.qual), pvc: Math.round(qv.week), active: qv.qual >= ACTIVE_PVQ, autoship: autoStatus(c.autoshipId),
        joinDate: c.joinDate, lastOrderDate: c.lastOrderDate, orderCount: c.orderCount, lifetimeSpend: c.lifetimeSpend,
        leg: null, level: 0, personallySponsored: true, referredByMe: c.sponsorId === me.id,
        referrals: c.referredIds.length, wklq: 0, nextRankPct: 0, market: c.market,
      };
    }),
  ];

  const segments: SegmentDTO[] = ds.segments.map((s) => ({
    id: s.id, name: s.name, kind: s.kind, description: s.description, rules: s.rules, memberIds: s.memberIds,
    volumeAtStake: s.volumeAtStake, lifetimeValue: s.lifetimeValue, attention: s.attention, channel: s.channel, lastMessaged: s.lastMessaged,
  }));

  return (
    <SegmentsClient
      today={ds.today}
      me={{ first: me.first, name: me.name, rankName: RANKS[me.paidAsRankIdx].name }}
      people={people}
      segments={segments}
      lastRun={`${fmtDate(ds.today)}, 3:10am MT`}
    />
  );
}
