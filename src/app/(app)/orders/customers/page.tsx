import type { Metadata } from "next";
import { getData, getMe, autoshipById, PRODUCT_BY_SKU } from "@/lib/data";
import { rowContext, toRow } from "../_shared/rows";
import { CustomerOrdersClient, type CustomerRollup } from "./CustomerOrdersClient";

export const metadata: Metadata = { title: "Customer Orders" };

const round2 = (n: number) => Math.round(n * 100) / 100;

export default function Page() {
  const ds = getData();
  const me = getMe(ds);
  const ctx = rowContext(ds);
  const asById = autoshipById(ds);
  const orders = ds.orders.filter((o) => o.buyerType === "customer" && o.sponsorId === me.id && o.status !== "Void");
  const rows = orders.map((o) => toRow(o, ctx));
  const customers: CustomerRollup[] = ds.customers.filter((c) => c.sponsorId === me.id).map((c) => {
    const mine = orders.filter((o) => o.buyerId === c.id);
    return {
      id: c.id, name: c.name, type: c.type, joinDate: c.joinDate, email: c.email, phone: c.phone, market: c.market,
      orders: mine.length,
      lastOrderDate: mine[0]?.date ?? c.lastOrderDate,
      spend: round2(mine.reduce((a, o) => a + o.total, 0)),
      qv: mine.reduce((a, o) => a + o.qv, 0),
      autoshipStatus: c.autoshipId ? asById[c.autoshipId]?.status ?? null : null,
      favorite: PRODUCT_BY_SKU[c.favoriteSku]?.name ?? c.favoriteSku,
      tone: c.tone,
    };
  }).sort((a, b) => b.spend - a.spend);
  return <CustomerOrdersClient rows={rows} customers={customers} today={ds.today} />;
}
