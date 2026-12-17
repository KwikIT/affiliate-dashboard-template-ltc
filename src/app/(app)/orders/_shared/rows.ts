/** Compact order rows shared by every /orders page. Built on the server from the dataset; the client filters further. */
import type { Dataset, Order, Rep, Customer, Autoship, OrderType, OrderStatus, Address } from "@/lib/data/types";
import { RANKS } from "@/lib/data/compplan";
import { daysAgo } from "@/lib/data/queries";

export type Freq = "Monthly" | "Bimonthly";
export type Leg = "L" | "R" | "";

/** qv / cv are null when the source has no volumes yet (live Shopify orders: ByDesign volumes come later). */
export interface OrderRowItem { sku: string; name: string; qty: number; price: number; qv: number | null; cv: number | null }

export interface OrderRow {
  id: string;
  number: string;
  date: string;
  ageDays: number;
  type: OrderType;
  status: OrderStatus;
  buyerId: string;
  buyerName: string;
  buyerType: "rep" | "customer";
  buyerMeta: string;
  buyerEmail: string;
  buyerPhone: string;
  /** The distributor this order rolls up to: the buyer, or the customer's sponsor */
  ownerRepId: string;
  ownerRepName: string;
  leg: Leg;
  /** Rolls up to a distributor you personally sponsor */
  personal: boolean;
  level: number;
  market: string;
  frequency: Freq | null;
  subtotal: number;
  shipping: number;
  tax: number;
  total: number;
  /** ISO currency of every amount on the row, e.g. "HKD"; omitted means USD (the mock dataset). */
  currency?: string;
  qv: number | null;
  cv: number | null;
  items: OrderRowItem[];
  shipTo: Address;
  payment: { brand: string; last4: string };
  tracking: string | null;
  carrier: string | null;
}

export interface RowContext {
  repById: Record<string, Rep>;
  custById: Record<string, Customer>;
  asById: Record<string, Autoship>;
  meId: string;
  today: string;
}

export function rowContext(ds: Dataset): RowContext {
  return {
    repById: Object.fromEntries(ds.reps.map((r) => [r.id, r])),
    custById: Object.fromEntries(ds.customers.map((c) => [c.id, c])),
    asById: Object.fromEntries(ds.autoships.map((a) => [a.id, a])),
    meId: ds.meId,
    today: ds.today,
  };
}

const legOf = (r: Rep | undefined): Leg => (!r ? "" : r.path.startsWith("0") ? "L" : r.path.startsWith("1") ? "R" : "");

export function toRow(o: Order, ctx: RowContext): OrderRow {
  let buyerMeta = "";
  let buyerEmail = "";
  let buyerPhone = "";
  let owner: Rep | undefined;
  let autoshipId: string | null = null;
  if (o.buyerType === "rep") {
    const r = ctx.repById[o.buyerId];
    owner = r;
    buyerMeta = r ? `${RANKS[r.paidAsRankIdx]?.name ?? "Associate"} · ${r.id}` : "Distributor";
    buyerEmail = r?.email ?? "";
    buyerPhone = r?.phone ?? "";
    autoshipId = r?.autoshipId ?? null;
  } else {
    const c = ctx.custById[o.buyerId];
    owner = ctx.repById[c?.sponsorId ?? o.sponsorId ?? ""];
    buyerMeta = `${c?.type ?? "Retail"} customer · ${o.buyerId}`;
    buyerEmail = c?.email ?? "";
    buyerPhone = c?.phone ?? "";
    autoshipId = c?.autoshipId ?? null;
  }
  const freq = o.type === "Autoship" && autoshipId ? ctx.asById[autoshipId]?.frequency ?? null : null;
  const isMe = owner?.id === ctx.meId;
  return {
    id: o.id,
    number: o.number,
    date: o.date,
    ageDays: daysAgo(ctx.today, o.date),
    type: o.type,
    status: o.status,
    buyerId: o.buyerId,
    buyerName: o.buyerName,
    buyerType: o.buyerType,
    buyerMeta,
    buyerEmail,
    buyerPhone,
    ownerRepId: owner?.id ?? "",
    ownerRepName: owner?.name ?? "",
    leg: legOf(owner),
    personal: isMe ? false : owner?.sponsorId === ctx.meId,
    level: owner?.level ?? 0,
    market: owner?.market ?? o.market,
    frequency: freq,
    subtotal: o.subtotal,
    shipping: o.shipping,
    tax: o.tax,
    total: o.total,
    qv: o.qv,
    cv: o.cv,
    items: o.items.map((i) => ({ sku: i.sku, name: i.name, qty: i.qty, price: i.price, qv: i.qv, cv: i.cv })),
    shipTo: o.shipTo,
    payment: o.payment,
    tracking: o.tracking,
    carrier: o.carrier,
  };
}

export const ORDER_STATUSES: OrderStatus[] = ["Processing", "Posted", "Shipped", "Returned"];
export const ORDER_TYPES: OrderType[] = ["Personal", "Customer", "Autoship", "Enrollment", "Return"];
