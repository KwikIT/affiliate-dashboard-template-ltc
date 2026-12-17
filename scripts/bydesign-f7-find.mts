// F7: find sandbox reps that have autoships. For the root rep and everyone in its downline, prints counts only
// (SubscriptionOrders rows, ActiveSubscriptions totals) and the field names of the first rows found. No values.
// Usage: npx tsx --conditions=@kwikit/source --env-file=.env scripts/bydesign-f7-find.mts <rootRepDID> [days=730]
import { byDesignConfig, createByDesignClient } from "@kwikit/bydesign-client";
import { newuDownlineSource } from "../src/server/bff/bydesign/downline";

const root = process.argv[2];
const days = Number(process.argv[3] ?? 730);
const config = byDesignConfig();
if (!root || !config) throw new Error("usage: <rootRepDID> [days], with BYDESIGN_API_* set");
const bd = createByDesignClient(config, { cacheTtlMs: 0 });
const end = new Date();
const window = { startDate: new Date(end.getTime() - days * 86_400_000).toISOString().slice(0, 10), endDate: end.toISOString().slice(0, 10) };

const shape = (v: unknown): unknown =>
  Array.isArray(v) ? [v.length ? shape(v[0]) : "empty"] : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : v === null ? "null" : typeof v;

const members = (await newuDownlineSource(bd)(root)).map((m) => String(m.RepDID));
const reps = [root, ...members.filter((r) => r !== root)];
let orderShown = false;
let repShown = false;
for (const rep of reps) {
  try {
    const so = await bd.get<{ Orders?: unknown[] }>("api/Personal/Organization/SubscriptionOrders", { params: { repDID: rep, ...window } });
    const as = await bd.get<{ TotalActiveSubscriptions?: number; Representatives?: unknown[] }>("api/Personal/Organization/ActiveSubscriptions", { params: { repDID: rep, ...window } });
    const orders = so?.Orders ?? [];
    const repsList = as?.Representatives ?? [];
    console.log(`${rep.padEnd(10)} SubscriptionOrders=${orders.length}  ActiveSubscriptions total=${as?.TotalActiveSubscriptions ?? "?"} reps=${repsList.length}`);
    if (orders.length && !orderShown) { console.log("  Orders[0] fields:", JSON.stringify(shape(orders[0]))); orderShown = true; }
    if (repsList.length && !repShown) { console.log("  Representatives[0] fields:", JSON.stringify(shape(repsList[0]))); repShown = true; }
  } catch (err) {
    console.log(`${rep.padEnd(10)} error ${(err as { code?: string }).code ?? ""}`);
  }
}
