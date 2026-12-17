import type { Metadata } from "next";
import { Suspense } from "react";
import { getData, getMe, RANKS, repById, customerById, autoshipById } from "@/lib/data";
import type { Alert, Rep } from "@/lib/data";
import type { LogEntry } from "./shared";
import { DistributorGroupsClient, type GroupRow, type MemberRow, type MemberProfile, type CustomerLite, type SponsoredLite } from "./DistributorGroupsClient";

export const metadata: Metadata = { title: "Distributor Groups" };

const legOf = (r: Rep): MemberRow["leg"] => (r.path.startsWith("0") ? "L" : r.path.startsWith("1") ? "R" : "—");

function alertKind(a: Alert): LogEntry["kind"] {
  switch (a.category) {
    case "rep-order": case "customer-order": return "order";
    case "rank": return "rank";
    case "commission": case "autoship": case "rep-signup": case "customer-signup": case "system": default: return "system";
  }
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const memberId = typeof sp.member === "string" ? sp.member : null;
  const ds = getData();
  const me = getMe(ds);
  const reps = repById(ds);
  const custs = customerById(ds);
  const autos = autoshipById(ds);

  const groups: GroupRow[] = ds.groups
    .filter((g) => g.kind === "distributor" || g.kind === "personal")
    .map((g) => ({
      id: g.id, key: g.key, name: g.name, kind: g.kind as GroupRow["kind"], description: g.description, favorite: g.favorite, createdDate: g.createdDate,
      // personal groups can also hold customers — only distributors belong on this page
      memberIds: g.memberIds.filter((id) => id in reps && id !== me.id),
    }));

  const members: MemberRow[] = ds.reps
    .filter((r) => r.id !== me.id)
    .map((r) => ({
      id: r.id, name: r.name, rankIdx: r.paidAsRankIdx, joinDate: r.joinDate, pvq: Math.round(r.pvq), active: r.active,
      leg: legOf(r), level: r.level, lastOrderDate: r.lastOrderDate, tone: r.tone, cancelled: r.cancelled,
    }));

  let profile: MemberProfile | null = null;
  const rep = memberId ? reps[memberId] : undefined;
  if (rep) {
    const buyerIds = new Set<string>([rep.id, ...rep.customerIds]);
    const orders = ds.orders.filter((o) => buyerIds.has(o.buyerId)).slice(0, 10);
    const customers: CustomerLite[] = rep.customerIds.map((id) => custs[id]).filter(Boolean).map((c) => ({
      id: c.id, name: c.name, type: c.type, joinDate: c.joinDate, lastOrderDate: c.lastOrderDate, orderCount: c.orderCount, lifetimeSpend: c.lifetimeSpend,
      autoshipStatus: c.autoshipId ? autos[c.autoshipId]?.status ?? null : null, tone: c.tone,
    }));
    const sponsored: SponsoredLite[] = rep.personallySponsoredIds.map((id) => reps[id]).filter(Boolean).map((r) => ({ id: r.id, name: r.name, rankIdx: r.paidAsRankIdx, active: r.active, leg: legOf(r), tone: r.tone }));
    const log: LogEntry[] = [
      ...ds.alerts.filter((a) => a.personId === rep.id).map((a) => ({ id: a.id, date: a.date.slice(0, 10), kind: alertKind(a), title: a.title, body: a.body })),
      ...(rep.paidAsRankIdx > 0 ? [{ id: "rank", date: rep.rankDate, kind: "rank" as const, title: `Paid as ${RANKS[rep.paidAsRankIdx].name}`, body: `Highest rank so far: ${RANKS[rep.highestRankIdx].name}.` }] : []),
      ...(rep.firstCheckDate ? [{ id: "first-check", date: rep.firstCheckDate, kind: "system" as const, title: "First commission check", body: "Their first weekly payout was issued." }] : []),
      { id: "joined", date: rep.joinDate, kind: "system" as const, title: "Joined New U Life", body: `Sponsored by ${rep.sponsorId ? reps[rep.sponsorId]?.name ?? "—" : "—"} · ${rep.market}` },
    ].sort((a, b) => (a.date < b.date ? 1 : -1));
    profile = {
      rep,
      sponsorName: rep.sponsorId ? reps[rep.sponsorId]?.name ?? null : null,
      placementName: rep.placementId ? reps[rep.placementId]?.name ?? null : null,
      autoship: rep.autoshipId ? autos[rep.autoshipId] ?? null : null,
      orders, customers, sponsored, log,
    };
  }

  return (
    <Suspense fallback={<main className="nf-main"><div className="nf-skeleton" style={{ height: 32, width: 240 }} /><div className="nf-skeleton" style={{ height: 320 }} /></main>}>
      <DistributorGroupsClient groups={groups} members={members} me={{ id: me.id, name: me.name }} today={ds.today} profile={profile} requestedMember={memberId} />
    </Suspense>
  );
}
