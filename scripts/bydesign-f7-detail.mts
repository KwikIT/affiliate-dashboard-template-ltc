// F7 step 2: what do SubscriptionOrders and ActiveSubscriptions mean? For each rep given, prints
// - SubscriptionOrders: OrderID, OrderDate, OrderQV, OrderCV (no names, no addresses);
// - ActiveSubscriptions: the totals and, per Representatives row, RepDID, ActiveSubscriptionCount, TotalQV,
//   TotalCV, LastOrderDate, BinaryLeg (RepName and BillCountry left out).
// Then checks whether each listed RepDID is the asked rep itself or in its binary downline.
// Usage: npx tsx --conditions=@kwikit/source --env-file=.env scripts/bydesign-f7-detail.mts <repDID>... [--days 730]
import { byDesignConfig, createByDesignClient } from "@kwikit/bydesign-client";
import { newuDownlineSource } from "../src/server/bff/bydesign/downline";

const args = process.argv.slice(2);
const daysAt = args.indexOf("--days");
const days = daysAt >= 0 ? Number(args[daysAt + 1]) : 730;
const reps = args.filter((a, i) => a !== "--days" && i !== daysAt + 1);
const config = byDesignConfig();
if (!reps.length || !config) throw new Error("usage: <repDID>... [--days N], with BYDESIGN_API_* set");
const bd = createByDesignClient(config, { cacheTtlMs: 0 });
const end = new Date(Date.now() + 86_400_000);
const window = { startDate: new Date(end.getTime() - days * 86_400_000).toISOString().slice(0, 10), endDate: end.toISOString().slice(0, 10) };
const downline = newuDownlineSource(bd);

for (const rep of reps) {
  console.log(`\n=== ${rep}  window ${window.startDate}..${window.endDate}`);
  const so = await bd.get<{ RepDID?: unknown; Orders?: Record<string, unknown>[] }>("api/Personal/Organization/SubscriptionOrders", { params: { repDID: rep, ...window } });
  console.log(`SubscriptionOrders RepDID=${so?.RepDID} orders=${so?.Orders?.length ?? 0}`);
  for (const o of so?.Orders ?? []) console.log(`  order ${o.OrderID}  ${o.OrderDate}  QV=${o.OrderQV}  CV=${o.OrderCV}`);

  const as = await bd.get<Record<string, unknown> & { Representatives?: Record<string, unknown>[] }>("api/Personal/Organization/ActiveSubscriptions", { params: { repDID: rep, ...window } });
  const { Representatives = [], ...totals } = as ?? {};
  console.log(`ActiveSubscriptions ${JSON.stringify(totals)}`);
  const members = new Set((await downline(rep)).map((m) => String(m.RepDID)));
  for (const r of Representatives) {
    const id = String(r.RepDID);
    const where = id === rep ? "self" : members.has(id) ? "downline" : "NOT in downline";
    console.log(`  rep ${id} (${where})  count=${r.ActiveSubscriptionCount}  QV=${r.TotalQV}  CV=${r.TotalCV}  last=${r.LastOrderDate}  leg=${r.BinaryLeg}`);
  }
}
