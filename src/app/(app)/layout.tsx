import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getData, getMe, RANKS } from "@/lib/data";
import { AppShell, type SearchEntry } from "@/components/shell/AppShell";
import { SHOW_MOCK_FEATURES } from "@/lib/features";
import { repName } from "@/server/bff/loaders/rep";
import { requestScope } from "@/server/scope";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  // Without the mock pages the shell shows only the signed-in rep from the session: no mock search, alerts or rank.
  if (!SHOW_MOCK_FEATURES) {
    // The RepDID through rep-scope, as requireAuth does; the pages themselves refuse a malformed one.
    let id = "";
    try { id = requestScope(session).self; } catch { /* the page shows the error */ }
    return (
      <AppShell me={{ name: repName(session), id, rankName: "" }} unread={0} alertCount={0} search={[]}>
        {children}
      </AppShell>
    );
  }
  const ds = getData();
  const me = getMe(ds);
  const unread = ds.alerts.filter((a) => !a.read).length;
  const search: SearchEntry[] = [
    ...ds.reps.filter((r) => r.id !== me.id).map((r) => ({ name: r.name, id: r.id, meta: `${RANKS[r.paidAsRankIdx].name} · Level ${r.level} · ${r.path.startsWith("0") ? "left" : "right"} leg`, href: `/organization/distributors?member=${r.id}` })),
    ...ds.customers.filter((c) => c.sponsorId === me.id).map((c) => ({ name: c.name, id: c.id, meta: `${c.type} customer`, href: `/organization/customers?customer=${c.id}` })),
    ...ds.orders.filter((o) => o.buyerId === me.id).slice(0, 40).map((o) => ({ name: `Order ${o.number}`, id: o.number, meta: `${o.type} · $${o.total.toFixed(2)}`, href: `/orders/personal?order=${o.number}` })),
  ];
  return (
    <AppShell me={{ name: me.name, id: me.id, rankName: RANKS[me.paidAsRankIdx].name }} unread={unread} alertCount={unread} search={search}>
      {children}
    </AppShell>
  );
}
