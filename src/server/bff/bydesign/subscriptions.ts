// Phase A subscriptions (F7, LTC-2875): what NEWU's ByDesign tenant reports about autoships, read through its
// Fluid endpoints. Shapes confirmed on the sandbox 2026-12-14 with api-NULDashboard (scripts/bydesign-f7-detail.mts):
//
// - api/Personal/Organization/SubscriptionOrders?repDID&startDate&endDate
//     The rep's OWN orders produced by autoship in the window: { RepDID, RepName, Orders: [{ OrderID, OrderDate,
//     OrderQV, OrderCV }] }. Orders only: no subscription id, status, frequency, product or next date.
// - api/Personal/Organization/ActiveSubscriptions?repDID&startDate&endDate[&treeType]
//     Reps in the rep's binary DOWNLINE (the rep itself excluded) with active subscriptions, and ByDesign's totals:
//     { TotalActiveSubscriptions, TotalUniqueActiveMembers, TotalQV, TotalCV, StartDate, EndDate, TreeType,
//     Representatives: [{ RepDID, RepName, LastOrderDate, ActiveSubscriptionCount, TotalQV, TotalCV, BillCountry,
//     BinaryLeg }] }. treeType=Sponsorship answers 400 "Invalid column name 'BinaryLeg'" (ByDesign bug), so only
//     the default (Binary) is called.
//
// Values are copied as ByDesign sent them: no sums, no rounding, no conversion. The subscription itself (status
// Active/Paused/Cancelled, product, next billing) isn't in ByDesign's answers: that comes from NetFi
// (@kwikit/netfi-subscriptions) once the client gives its API.

import { assertRepDID, type ByDesignClient } from "@kwikit/bydesign-client";

export interface SubscriptionWindow {
  // YYYY-MM-DD, as ByDesign takes them.
  startDate: string;
  endDate: string;
}

export interface SubscriptionOrder {
  orderId: string;
  // As ByDesign sent it, e.g. "2026-12-13T00:00:00".
  orderDate: string | null;
  qv: number | null;
  cv: number | null;
}

export interface SubscriptionOrders {
  repDid: string;
  orders: SubscriptionOrder[];
}

export interface ActiveSubscriptionRep {
  repDid: string;
  repName: string | null;
  lastOrderDate: string | null;
  activeSubscriptionCount: number | null;
  totalQV: number | null;
  totalCV: number | null;
  billCountry: string | null;
  // The member's side under its own binary upline, as ByDesign sent it ("Left" / "Right").
  binaryLeg: string | null;
}

export interface ActiveSubscriptions {
  // ByDesign's own totals for the window, never added up here.
  totalActiveSubscriptions: number | null;
  totalUniqueActiveMembers: number | null;
  totalQV: number | null;
  totalCV: number | null;
  startDate: string | null;
  endDate: string | null;
  treeType: string | null;
  representatives: ActiveSubscriptionRep[];
}

type Row = Record<string, unknown>;

// cache: false for the nightly sync, which always reads fresh.
export interface ReadOptions {
  cache?: boolean;
}

export async function getSubscriptionOrders(bd: ByDesignClient, repDid: string, window: SubscriptionWindow, { cache = true }: ReadOptions = {}): Promise<SubscriptionOrders> {
  assertRepDID(repDid);
  const res = await bd.get<{ Orders?: unknown[] }>("api/Personal/Organization/SubscriptionOrders", {
    params: { repDID: repDid, startDate: window.startDate, endDate: window.endDate },
    cache,
  });
  return {
    repDid,
    orders: rows(res?.Orders)
      .filter((o) => str(o.OrderID))
      .map((o) => ({ orderId: str(o.OrderID)!, orderDate: str(o.OrderDate), qv: numOrNull(o.OrderQV), cv: numOrNull(o.OrderCV) })),
  };
}

export async function getActiveSubscriptions(bd: ByDesignClient, repDid: string, window: SubscriptionWindow, { cache = true }: ReadOptions = {}): Promise<ActiveSubscriptions> {
  assertRepDID(repDid);
  const res = await bd.get<Row>("api/Personal/Organization/ActiveSubscriptions", {
    params: { repDID: repDid, startDate: window.startDate, endDate: window.endDate },
    cache,
  });
  return {
    totalActiveSubscriptions: numOrNull(res?.TotalActiveSubscriptions),
    totalUniqueActiveMembers: numOrNull(res?.TotalUniqueActiveMembers),
    totalQV: numOrNull(res?.TotalQV),
    totalCV: numOrNull(res?.TotalCV),
    startDate: str(res?.StartDate),
    endDate: str(res?.EndDate),
    treeType: str(res?.TreeType),
    representatives: rows(res?.Representatives)
      .filter((r) => str(r.RepDID))
      .map((r) => ({
        repDid: str(r.RepDID)!,
        repName: str(r.RepName),
        lastOrderDate: str(r.LastOrderDate),
        activeSubscriptionCount: numOrNull(r.ActiveSubscriptionCount),
        totalQV: numOrNull(r.TotalQV),
        totalCV: numOrNull(r.TotalCV),
        billCountry: str(r.BillCountry),
        binaryLeg: str(r.BinaryLeg),
      })),
  };
}

function rows(value: unknown): Row[] {
  return Array.isArray(value) ? value.filter((v): v is Row => !!v && typeof v === "object" && !Array.isArray(v)) : [];
}

function str(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

// A number ByDesign sent as a number or a numeric string; anything else is null (shown as "—"), never 0.
function numOrNull(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}
