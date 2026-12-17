// Normalisers: any upstream's subscription record → the one Subscription shape.
//
// NetFi's subscription API isn't available yet (LTC-3096 is blocked on it), so the key aliases below
// are the spellings other subscription APIs commonly use, not NetFi's. When the real API arrives, add
// its spellings here (or pass `fields`) and record them in SKILL.md. Unknown values give null or
// "unknown", never a guess. Nothing here logs: records identify customers.

import type {
  OwnerType,
  Subscription,
  SubscriptionFrequency,
  SubscriptionItem,
  SubscriptionOrderRef,
  SubscriptionStatus,
} from "./types";

// Canonical field → accepted keys (compared lower case, without "_" and "-").
export const DEFAULT_FIELDS = {
  id: ["id", "subscriptionid", "autoshipid"],
  ownerType: ["ownertype"],
  ownerId: ["ownerid", "customerid", "customernumber"],
  ownerName: ["ownername", "customername", "name"],
  repDid: ["repdid", "sponsorrepdid", "sponsorid", "externalid", "distributorid"],
  status: ["status", "state", "subscriptionstatus"],
  frequency: ["frequency", "interval", "schedule", "cadence"],
  frequencyUnit: ["intervalunit", "frequencyunit"],
  frequencyEvery: ["intervalcount", "frequencycount", "every"],
  createdOn: ["createdon", "createdat", "createddate", "startdate", "created"],
  lastOrderOn: ["lastorderon", "lastorderdate", "lastdate", "lastrunat", "lastbilledat"],
  nextBillingOn: ["nextbillingon", "nextbillingdate", "nextdate", "nextrunat", "nextchargedate", "nextshipdate"],
  cancelledOn: ["cancelledon", "cancelledat", "cancelleddate", "canceledat", "canceleddate"],
  successfulOrders: ["successfulorders", "ordercount", "completedorders"],
  currency: ["currency", "currencycode"],
  amount: ["amount", "total", "price"],
  items: ["items", "lines", "lineitems", "products"],
  market: ["market", "countrycode", "country"],
  orderRefs: ["orderrefs"],
} as const satisfies Record<string, readonly string[]>;

const ITEM_FIELDS = {
  sku: ["sku", "productcode", "itemcode", "itemid"],
  name: ["name", "productname", "description", "title"],
  quantity: ["quantity", "qty"],
  unitPrice: ["unitprice", "price"],
  // ByDesign orders: Volume = CV, Volume2 = QV (Rron, Q17). The Fluid order APIs say OrderQV / OrderCV.
  // NetFi's single "Total BV" isn't mapped until it's known whether it's CV or QV.
  qv: ["qv", "volume2", "orderqv"],
  cv: ["cv", "volume", "ordercv"],
} as const;

export type SubscriptionFields = { [K in keyof typeof DEFAULT_FIELDS]?: readonly string[] };

export interface NormalizeOptions {
  // Name of the source, copied to `Subscription.source`.
  source: string;
  // Extra spellings per field, checked before the defaults.
  fields?: SubscriptionFields;
}

const ID_PATTERN = /^[A-Za-z0-9_.:-]{1,64}$/;
const REP_DID_PATTERN = /^[A-Za-z0-9-]{1,32}$/;

// One upstream record → Subscription, or null when it lacks what scoping needs (an id and a RepDID).
// Owner: `ownerType` when given; otherwise a record with no owner id, or with owner id = RepDID, is the
// rep's own, and one with a different owner id is a customer of that rep.
export function normalizeSubscription(raw: unknown, options: NormalizeOptions): Subscription | null {
  if (!isRecord(raw)) return null;
  const pick = picker(raw, options.fields);

  const id = text(pick("id"));
  const repDid = text(pick("repDid"));
  if (!id || !ID_PATTERN.test(id) || !repDid || !REP_DID_PATTERN.test(repDid)) return null;

  const ownerId = text(pick("ownerId"));
  const ownerType = normalizeOwnerType(pick("ownerType")) ?? (!ownerId || ownerId === repDid ? "rep" : "customer");
  if (ownerType === "customer" && !ownerId) return null;

  const statusRaw = text(pick("status"));
  return {
    id,
    source: options.source,
    owner: { type: ownerType, id: ownerType === "rep" ? repDid : ownerId!, name: text(pick("ownerName")) },
    repDid,
    status: normalizeStatus(statusRaw),
    statusRaw,
    frequency: normalizeFrequency(pick("frequency"), pick("frequencyUnit"), pick("frequencyEvery")),
    createdOn: normalizeDate(pick("createdOn")),
    lastOrderOn: normalizeDate(pick("lastOrderOn")),
    nextBillingOn: normalizeDate(pick("nextBillingOn")),
    cancelledOn: normalizeDate(pick("cancelledOn")),
    successfulOrders: count(pick("successfulOrders")),
    currency: normalizeCurrency(pick("currency")),
    amount: normalizeDecimal(pick("amount")),
    items: normalizeItems(pick("items")),
    market: normalizeMarket(pick("market")),
    orderRefs: normalizeOrderRefs(pick("orderRefs")),
  };
}

// A list answer → Subscriptions. Accepts a bare array or one wrapped in data/items/results/
// subscriptions. Records that don't normalise are dropped and counted, so the caller can log how many.
export function normalizeSubscriptions(raw: unknown, options: NormalizeOptions): { subscriptions: Subscription[]; dropped: number } {
  const rows = listOf(raw);
  const subscriptions: Subscription[] = [];
  for (const row of rows) {
    const sub = normalizeSubscription(row, options);
    if (sub) subscriptions.push(sub);
  }
  return { subscriptions, dropped: rows.length - subscriptions.length };
}

// Source word → dashboard status. Anything unrecognised is "unknown" (shown as is, never as active).
export function normalizeStatus(value: unknown): SubscriptionStatus {
  const word = typeof value === "string" ? value.toLowerCase().replace(/[^a-z]/g, "") : "";
  if (!word) return "unknown";
  if (["active", "enabled", "running", "live", "ongoing"].includes(word)) return "active";
  if (["paused", "onhold", "hold", "suspended"].includes(word)) return "paused";
  if (["paymentfailed", "failed", "declined", "pastdue", "dunning", "paymenterror"].includes(word)) return "payment_failed";
  if (["cancelled", "canceled", "inactive", "terminated", "ended", "expired", "stopped", "closed"].includes(word)) return "cancelled";
  return "unknown";
}

// "Monthly", "every 2 weeks", "30 days", or a unit + count pair → { unit, every }; null otherwise.
// "Bimonthly" is read as every 2 months (the usual autoship meaning), "biweekly" as
// every 2 weeks.
export function normalizeFrequency(value: unknown, unit?: unknown, every?: unknown): SubscriptionFrequency | null {
  const pairUnit = unitOf(unit);
  if (pairUnit) {
    const n = every === undefined || every === null || every === "" ? 1 : count(every);
    return n && n > 0 ? { unit: pairUnit, every: n } : null;
  }
  if (typeof value !== "string") return null;
  const phrase = value.trim().toLowerCase();
  const named: Record<string, SubscriptionFrequency> = {
    daily: { unit: "day", every: 1 },
    weekly: { unit: "week", every: 1 },
    biweekly: { unit: "week", every: 2 },
    fortnightly: { unit: "week", every: 2 },
    monthly: { unit: "month", every: 1 },
    bimonthly: { unit: "month", every: 2 },
    quarterly: { unit: "month", every: 3 },
  };
  const key = phrase.replace(/[^a-z]/g, "");
  if (named[key]) return { ...named[key] };
  const match = phrase.match(/^(?:every\s+)?(\d{1,3})\s*-?\s*(day|week|month)s?$/);
  if (!match) return null;
  const n = Number(match[1]);
  return n > 0 ? { unit: match[2] as SubscriptionFrequency["unit"], every: n } : null;
}

// ISO date or date-time → "YYYY-MM-DD" (the date as written, no timezone shift); null otherwise.
// Locale formats like 03/04/2026 are ambiguous and give null.
export function normalizeDate(value: unknown): string | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  if (typeof value !== "string") return null;
  const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[T ])/);
  if (!match) return null;
  const [, y, m, d] = match;
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  return date.getUTCMonth() === Number(m) - 1 && date.getUTCDate() === Number(d) ? `${y}-${m}-${d}` : null;
}

// A decimal string as given ("12.50" stays "12.50"); a finite number becomes its string. Formatted
// amounts ("$1,200") give null rather than a guess.
export function normalizeDecimal(value: unknown): string | null {
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : null;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return /^-?\d+(\.\d+)?$/.test(trimmed) ? trimmed : null;
}

function normalizeCurrency(value: unknown): string | null {
  const code = text(value)?.toUpperCase();
  return code && /^[A-Z]{3}$/.test(code) ? code : null;
}

function normalizeMarket(value: unknown): string | null {
  const code = text(value)?.toUpperCase();
  return code && /^[A-Z]{2}$/.test(code) ? code : null;
}

function normalizeOwnerType(value: unknown): OwnerType | null {
  const word = text(value)?.toLowerCase();
  if (!word) return null;
  if (["rep", "distributor", "member", "affiliate"].includes(word)) return "rep";
  if (["customer", "retail", "preferred", "client"].includes(word)) return "customer";
  return null;
}

function normalizeItems(value: unknown): SubscriptionItem[] {
  if (!Array.isArray(value)) return [];
  const items: SubscriptionItem[] = [];
  for (const row of value) {
    if (!isRecord(row)) continue;
    const pick = picker(row, undefined, ITEM_FIELDS);
    const sku = text(pick("sku"));
    const quantity = count(pick("quantity"));
    if (!sku || !quantity) continue;
    items.push({
      sku,
      name: text(pick("name")),
      quantity,
      unitPrice: normalizeDecimal(pick("unitPrice")),
      qv: normalizeDecimal(pick("qv")),
      cv: normalizeDecimal(pick("cv")),
    });
  }
  return items;
}

function normalizeOrderRefs(value: unknown): SubscriptionOrderRef[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((row) => {
    if (!isRecord(row)) return [];
    const system = text(row.system);
    const id = text(row.id);
    return system && id ? [{ system: system.toLowerCase(), id }] : [];
  });
}

function unitOf(value: unknown): SubscriptionFrequency["unit"] | null {
  const word = text(value)?.toLowerCase().replace(/s$/, "");
  return word === "day" || word === "week" || word === "month" ? word : null;
}

function count(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" && /^\d+$/.test(value.trim()) ? Number(value) : NaN;
  return Number.isInteger(n) && n >= 0 ? n : null;
}

function text(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed || null;
}

function listOf(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (!isRecord(raw)) return [];
  for (const [key, value] of Object.entries(raw)) {
    if (["data", "items", "results", "subscriptions", "autoships"].includes(squash(key))) {
      const inner = listOf(value);
      if (inner.length) return inner;
    }
  }
  return [];
}

function picker<F extends Record<string, readonly string[]>>(record: Record<string, unknown>, extra?: { [K in keyof F]?: readonly string[] }, fields: F = DEFAULT_FIELDS as unknown as F) {
  const byKey = new Map<string, unknown>();
  for (const [key, value] of Object.entries(record)) if (!byKey.has(squash(key))) byKey.set(squash(key), value);
  return (field: keyof F & string): unknown => {
    for (const key of [...(extra?.[field] ?? []), ...fields[field]]) {
      const value = byKey.get(squash(key));
      if (value !== undefined && value !== null && value !== "") return value;
    }
    return undefined;
  };
}

function squash(key: string): string {
  return key.toLowerCase().replace(/[_-]/g, "");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
