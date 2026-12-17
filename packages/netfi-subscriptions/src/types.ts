// The contracts the app wires together. The upstream (NetFi once its API exists, a mock until then, or a
// brand's own) is an implementation of SubscriptionSource, chosen in the app. Read-only in this version.

// One shape for every brand. Statuses are the dashboard's, mapped from whatever the source says;
// `statusRaw` keeps the source's word for support and for mapping new values later.
export type SubscriptionStatus = "active" | "paused" | "payment_failed" | "cancelled" | "unknown";

export type OwnerType = "rep" | "customer";

export interface SubscriptionOwner {
  type: OwnerType;
  // The owner's id in the source: a RepDID for reps, the source's customer id for customers.
  id: string;
  name: string | null;
}

// How often it ships. `{ unit: "month", every: 2 }` is bimonthly. Null when the source doesn't say
// or says something we can't read (never guessed).
export interface SubscriptionFrequency {
  unit: "day" | "week" | "month";
  every: number;
}

export interface SubscriptionItem {
  sku: string;
  name: string | null;
  quantity: number;
  // Decimal strings exactly as the source gave them: never floats, never recalculated. Volumes (QV/CV)
  // normally come from ByDesign; null when the source doesn't carry them.
  unitPrice: string | null;
  qv: string | null;
  cv: string | null;
}

// A link to an order this subscription produced, in another system (Shopify, ByDesign…).
export interface SubscriptionOrderRef {
  system: string;
  id: string;
}

export interface Subscription {
  id: string;
  // Which source answered (SubscriptionSource.name).
  source: string;
  owner: SubscriptionOwner;
  // The rep this subscription belongs to for scoping: the owner when a rep, their sponsor when a
  // customer. Every scope check uses this, never the owner id.
  repDid: string;
  status: SubscriptionStatus;
  statusRaw: string | null;
  frequency: SubscriptionFrequency | null;
  // ISO dates (YYYY-MM-DD). Null when the source doesn't say.
  createdOn: string | null;
  lastOrderOn: string | null;
  nextBillingOn: string | null;
  cancelledOn: string | null;
  successfulOrders: number | null;
  // ISO 4217, upper case, and the per-shipment total as a decimal string.
  currency: string | null;
  amount: string | null;
  items: SubscriptionItem[];
  market: string | null;
  orderRefs: SubscriptionOrderRef[];
}

// Where subscriptions come from. Read-only. Throws BffError when the upstream can't answer, so the UI
// shows "try again" and never an empty list.
export interface SubscriptionSource {
  // Short name for logs, e.g. "netfi" or "mock".
  readonly name: string;
  // False for the placeholder source: the UI hides the subscriptions page instead of showing "none".
  readonly live: boolean;
  // Every subscription whose `repDid` is one of these. The source decides how to batch; the service
  // passes the already-scoped list and filters the answer again.
  listForReps(repDids: readonly string[]): Promise<Subscription[]>;
  // One subscription by id, or null when there's none.
  get(id: string): Promise<Subscription | null>;
}
