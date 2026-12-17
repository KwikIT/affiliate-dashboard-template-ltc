// Team orders (F6): Shopify orders attributed to reps in the signed-in rep's downline, from the local copy
// (shopify_orders, written by the intake). Who counts as downline is rep-scope's live ByDesign genealogy
// (REP_SCOPE_TREE_RULE), never a tree built here; the rep's own orders are not included.
//
// A list, newest first, paged by a cursor. No totals, no sums and no currency conversion: each order keeps
// its own store's currency and amounts exactly as Shopify sent them; QV/CV only as ByDesign answered them
// (null = not known yet, shown as "—").

import { BffError } from "@kwikit/bff-core";
import { assertInScope, downlineOrders, type RepScope } from "@kwikit/rep-scope";
import { scopeWhere } from "@kwikit/rep-scope/drizzle";
import { shopifyOrders } from "@kwikit/shopify-orders-intake/drizzle";
import { and, desc, eq, lt, or, type SQL } from "drizzle-orm";
import type { PgDatabase } from "drizzle-orm/pg-core";

export const TEAM_ORDERS_MAX = 100;

export interface TeamOrder {
  // Unique: store + Shopify order id.
  key: string;
  shopDomain: string;
  name: string;
  createdAt: string;
  status: string;
  financialStatus: string | null;
  fulfillmentStatus: string | null;
  currency: string;
  totalPrice: string;
  currentTotalPrice: string | null;
  totalRefunded: string;
  repDid: string;
  repName: string | null;
  qv: string | null;
  cv: string | null;
  volumeSource: string | null;
}

export interface TeamOrdersPage {
  orders: TeamOrder[];
  // Pass back as ?cursor= for the next page; null at the end.
  nextCursor: string | null;
}

export interface TeamOrdersQuery {
  // Only this member's orders; must be in the downline (403 otherwise).
  repDid?: string | null;
  shopDomain?: string | null;
  cursor?: string | null;
  limit?: number;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = PgDatabase<any, any, any>;

export async function loadTeamOrders(
  { db, scope, names }: { db: Db; scope: RepScope; names?: () => Promise<Map<string, string>> },
  query: TeamOrdersQuery = {},
): Promise<TeamOrdersPage> {
  const limit = Math.min(Math.max(Math.trunc(query.limit ?? 50) || 50, 1), TEAM_ORDERS_MAX);
  const where: SQL[] = [scopeWhere(await downlineOrders(scope), { rep: shopifyOrders.repDid })];
  if (query.repDid) {
    const member = await assertInScope(scope, query.repDid);
    if (member === scope.self) throw new BffError("FORBIDDEN");
    where.push(eq(shopifyOrders.repDid, member));
  }
  if (query.shopDomain) where.push(eq(shopifyOrders.shopDomain, query.shopDomain));
  const after = query.cursor ? decodeCursor(query.cursor) : null;
  if (after) where.push(or(lt(shopifyOrders.shopCreatedAt, after.at), and(eq(shopifyOrders.shopCreatedAt, after.at), lt(shopifyOrders.id, after.id)))!);

  const rows = await db
    .select({
      id: shopifyOrders.id, shopDomain: shopifyOrders.shopDomain, shopifyOrderId: shopifyOrders.shopifyOrderId, name: shopifyOrders.name,
      createdAt: shopifyOrders.shopCreatedAt, status: shopifyOrders.status, financialStatus: shopifyOrders.financialStatus,
      fulfillmentStatus: shopifyOrders.fulfillmentStatus, currency: shopifyOrders.currency, totalPrice: shopifyOrders.totalPrice,
      currentTotalPrice: shopifyOrders.currentTotalPrice, totalRefunded: shopifyOrders.totalRefunded, repDid: shopifyOrders.repDid,
      qv: shopifyOrders.qv, cv: shopifyOrders.cv, volumeSource: shopifyOrders.volumeSource,
    })
    .from(shopifyOrders)
    .where(and(...where))
    .orderBy(desc(shopifyOrders.shopCreatedAt), desc(shopifyOrders.id))
    .limit(limit + 1);

  const page = rows.slice(0, limit);
  // Names are a nicety: ByDesign down only drops them.
  const nameOf = await (names?.().catch(() => new Map<string, string>()) ?? Promise.resolve(new Map<string, string>()));
  const last = page.at(-1);
  return {
    orders: page.map((r) => ({
      key: `${r.shopDomain}:${r.shopifyOrderId}`, shopDomain: r.shopDomain, name: r.name, createdAt: r.createdAt.toISOString(),
      status: r.status, financialStatus: r.financialStatus, fulfillmentStatus: r.fulfillmentStatus, currency: r.currency,
      totalPrice: r.totalPrice, currentTotalPrice: r.currentTotalPrice, totalRefunded: r.totalRefunded,
      repDid: r.repDid!, repName: nameOf.get(r.repDid!) || null, qv: r.qv, cv: r.cv, volumeSource: r.volumeSource,
    })),
    nextCursor: rows.length > limit && last ? encodeCursor(last.createdAt, last.id) : null,
  };
}

function encodeCursor(at: Date, id: number): string {
  return Buffer.from(`${at.toISOString()}|${id}`).toString("base64url");
}

function decodeCursor(cursor: string): { at: Date; id: number } {
  const [iso, id] = Buffer.from(cursor, "base64url").toString().split("|");
  const at = new Date(iso ?? "");
  const n = Number(id);
  if (Number.isNaN(at.getTime()) || !Number.isInteger(n)) throw new BffError("BAD_REQUEST");
  return { at, id: n };
}
