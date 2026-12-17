// GET /orders/subscriptions: the rep's own autoship and their organisation's, through
// @kwikit/netfi-subscriptions (rep-scoped). Source today: the dataset mock (see ../subscriptions.ts).
//
// The page's row types carry dataset-only fields (rank, level, binary leg), looked up by RepDID here.
// Subscriptions the page can't show yet (status "unknown", frequency other than monthly/bimonthly)
// are left out and counted in the log.

import { log } from "@kwikit/bff-core";
import type { Subscription } from "@kwikit/netfi-subscriptions";
import type { MyAutoship, SubRow } from "@/app/(app)/orders/subscriptions/SubscriptionsClient";
import { getData, getMe, PRODUCT_BY_SKU, RANKS } from "@/lib/data";
import type { AutoshipStatus } from "@/lib/data/types";
import { mockSubscriptionScope, subscriptionsService } from "../subscriptions";

const STATUS: Record<Subscription["status"], AutoshipStatus | null> = {
  active: "Active",
  paused: "Paused",
  payment_failed: "Payment failed",
  cancelled: "Cancelled",
  unknown: null,
};

export async function loadSubscriptions(): Promise<{ mine: MyAutoship | null; team: SubRow[] }> {
  const ds = getData();
  const me = getMe(ds);
  const scope = mockSubscriptionScope();
  const service = subscriptionsService();
  // Same rows as the page always showed: the downline's autoships (and their customers'), not the rep's own.
  const [own, org] = await Promise.all([service.mine(scope), service.team(scope, { includeSelf: false })]);

  const repById = new Map(ds.reps.map((r) => [r.id, r]));
  const custById = new Map(ds.customers.map((c) => [c.id, c]));
  let skipped = 0;

  const first = own[0];
  const mine = first ? toMine(first) : null;
  if (first && !mine) skipped++;

  const team: SubRow[] = [];
  for (const sub of org) {
    const status = STATUS[sub.status];
    const frequency = frequencyOf(sub);
    const item = sub.items[0];
    if (!status || !frequency || !item) {
      skipped++;
      continue;
    }
    const rep = repById.get(sub.repDid);
    const cust = sub.owner.type === "customer" ? custById.get(sub.owner.id) : undefined;
    team.push({
      id: sub.id,
      ownerId: sub.owner.id,
      ownerName: sub.owner.name ?? sub.owner.id,
      ownerType: sub.owner.type,
      ownerMeta: sub.owner.type === "rep" ? `${RANKS[rep?.paidAsRankIdx ?? 0].name} · Level ${rep?.level ?? 0}` : `${cust?.type ?? "Retail"} customer of ${rep?.name ?? "—"}`,
      sku: item.sku,
      productName: item.name ?? item.sku,
      qty: item.quantity,
      frequency,
      status,
      createdDate: sub.createdOn ?? "",
      lastDate: sub.lastOrderOn,
      nextDate: sub.nextBillingOn,
      cancelledDate: sub.cancelledOn,
      successfulOrders: sub.successfulOrders ?? 0,
      qv: Number(item.qv ?? 0) * item.quantity,
      cv: Number(item.cv ?? 0) * item.quantity,
      amount: Number(sub.amount ?? 0),
      leg: rep?.path.startsWith("0") ? "L" : rep?.path.startsWith("1") ? "R" : "",
      personal: rep?.sponsorId === me.id,
      market: sub.market ?? rep?.market ?? "US",
    });
  }
  team.sort((p, q) => ((p.nextDate ?? "9") < (q.nextDate ?? "9") ? -1 : 1));
  if (skipped) log("warn", "subscriptions.page_skipped", { repDid: scope.self, skipped });
  return { mine, team };
}

function toMine(sub: Subscription): MyAutoship | null {
  const status = STATUS[sub.status];
  const frequency = frequencyOf(sub);
  const item = sub.items[0];
  if (!status || !frequency || !item) return null;
  const unit = Number(item.unitPrice ?? sub.amount ?? 0);
  const dayFrom = sub.nextBillingOn ?? sub.lastOrderOn ?? sub.createdOn;
  return {
    id: sub.id,
    sku: item.sku,
    productName: item.name ?? item.sku,
    short: PRODUCT_BY_SKU[item.sku]?.short ?? "",
    qty: item.quantity,
    frequency,
    dayOfMonth: dayFrom ? Number(dayFrom.slice(8, 10)) : 1,
    createdDate: sub.createdOn ?? "",
    lastDate: sub.lastOrderOn,
    nextDate: sub.nextBillingOn,
    status,
    successfulOrders: sub.successfulOrders ?? 0,
    qv: Number(item.qv ?? 0),
    cv: Number(item.cv ?? 0),
    amount: unit,
    retail: PRODUCT_BY_SKU[item.sku]?.price ?? unit,
  };
}

function frequencyOf(sub: Subscription): MyAutoship["frequency"] | null {
  if (sub.frequency?.unit !== "month") return null;
  return sub.frequency.every === 1 ? "Monthly" : sub.frequency.every === 2 ? "Bimonthly" : null;
}
