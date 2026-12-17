import type { Metadata } from "next";
import { Suspense } from "react";
import { getData, getMe, repById, customerById, autoshipById, PRODUCT_BY_SKU } from "@/lib/data";
import type { Alert, Customer } from "@/lib/data";
import type { LogEntry } from "../distributors/shared";
import { CustomerGroupsClient, type CGroupRow, type CustomerRow, type CustomerProfile } from "./CustomerGroupsClient";

export const metadata: Metadata = { title: "Customer Groups" };

function alertKind(a: Alert): LogEntry["kind"] {
  switch (a.category) {
    case "customer-order": case "rep-order": return "order";
    default: return "system";
  }
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const customerId = typeof sp.customer === "string" ? sp.customer : null;
  const ds = getData();
  const me = getMe(ds);
  const reps = repById(ds);
  const custs = customerById(ds);
  const autos = autoshipById(ds);

  const groups: CGroupRow[] = ds.groups
    .filter((g) => g.kind === "customer")
    .map((g) => ({ id: g.id, key: g.key, name: g.name, description: g.description, favorite: g.favorite, createdDate: g.createdDate, memberIds: g.memberIds.filter((id) => id in custs) }));

  const toRow = (c: Customer): CustomerRow => ({
    id: c.id, name: c.name, type: c.type, joinDate: c.joinDate, lastOrderDate: c.lastOrderDate, orderCount: c.orderCount, lifetimeSpend: c.lifetimeSpend,
    autoshipStatus: c.autoshipId ? autos[c.autoshipId]?.status ?? null : null,
    referredBy: c.referredById ? custs[c.referredById]?.name ?? "—" : c.sponsorId === me.id ? "You" : reps[c.sponsorId]?.name ?? "—",
    referredById: c.referredById, favorite: PRODUCT_BY_SKU[c.favoriteSku]?.name ?? c.favoriteSku, tone: c.tone,
  });
  const inScope = new Set<string>([...groups.flatMap((g) => g.memberIds), ...me.customerIds]);
  const rows = ds.customers.filter((c) => inScope.has(c.id)).map(toRow);

  let profile: CustomerProfile | null = null;
  const c = customerId ? custs[customerId] : undefined;
  if (c) {
    const autoship = c.autoshipId ? autos[c.autoshipId] ?? null : null;
    const log: LogEntry[] = [
      ...ds.alerts.filter((a) => a.personId === c.id).map((a) => ({ id: a.id, date: a.date.slice(0, 10), kind: alertKind(a), title: a.title, body: a.body })),
      ...(autoship ? [{ id: "autoship", date: autoship.createdDate, kind: "system" as const, title: `Autoship started · ${autoship.productName}`, body: `${autoship.frequency}, ships on day ${autoship.dayOfMonth}. Status now: ${autoship.status}.` }] : []),
      ...(autoship?.cancelledDate ? [{ id: "autoship-cancel", date: autoship.cancelledDate, kind: "system" as const, title: "Autoship cancelled", body: autoship.productName }] : []),
      { id: "joined", date: c.joinDate, kind: "system" as const, title: `Joined as a ${c.type.toLowerCase()} customer`, body: c.referredById ? `Referred by ${custs[c.referredById]?.name ?? "another customer"}.` : `Sponsored by ${c.sponsorId === me.id ? "you" : reps[c.sponsorId]?.name ?? "—"}.` },
    ].sort((a, b) => (a.date < b.date ? 1 : -1));
    profile = {
      customer: c,
      sponsorName: c.sponsorId === me.id ? "You" : reps[c.sponsorId]?.name ?? null,
      sponsorId: c.sponsorId,
      referredByName: c.referredById ? custs[c.referredById]?.name ?? null : null,
      autoship,
      orders: ds.orders.filter((o) => o.buyerId === c.id).slice(0, 25),
      referred: c.referredIds.map((id) => custs[id]).filter(Boolean).map(toRow),
      favoriteProduct: PRODUCT_BY_SKU[c.favoriteSku]?.name ?? c.favoriteSku,
      log,
    };
  }

  return (
    <Suspense fallback={<main className="nf-main"><div className="nf-skeleton" style={{ height: 32, width: 240 }} /><div className="nf-skeleton" style={{ height: 320 }} /></main>}>
      <CustomerGroupsClient groups={groups} customers={rows} meId={me.id} today={ds.today} profile={profile} requestedCustomer={customerId} />
    </Suspense>
  );
}
