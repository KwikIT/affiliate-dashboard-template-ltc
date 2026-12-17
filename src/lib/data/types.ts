export type Side = "L" | "R";

export interface Address {
  line1: string;
  city: string;
  state: string;
  zip: string;
  country: string;
}

export type AutoshipStatus = "Active" | "Paused" | "Payment failed" | "Cancelled";
export interface Autoship {
  id: string;
  ownerType: "rep" | "customer";
  ownerId: string;
  ownerName: string;
  sku: string;
  productName: string;
  qty: number;
  frequency: "Monthly" | "Bimonthly";
  dayOfMonth: number;
  createdDate: string;
  lastDate: string | null;
  nextDate: string | null;
  status: AutoshipStatus;
  successfulOrders: number;
  cancelledDate: string | null;
  qv: number;
  cv: number;
  amount: number;
}

export interface Loyalty {
  status: "Member" | "Bronze" | "Silver" | "Gold" | "Platinum";
  months: number;      // consecutive qualifying autoship months
  strikes: number;     // missed months in the trailing 12
  resetDate: string;   // one year from the first qualified order
  nextStatus: string | null;
  monthsToNext: number;
}

export interface Rep {
  id: string;
  name: string;
  first: string;
  last: string;
  email: string;
  phone: string;
  joinDate: string;
  sponsorId: string | null;
  placementId: string | null;
  side: Side | "";
  /** Binary path from the signed-in rep: '' = root, '0' = left child, '01' = left then right … */
  path: string;
  depth: number;
  /** Sponsorship level below the signed-in rep (0 = the rep themself) */
  level: number;
  leftChildId: string | null;
  rightChildId: string | null;
  personallySponsoredIds: string[];
  customerIds: string[];
  market: string;
  address: Address;
  language: string;
  lifetimeRankIdx: number;
  paidAsRankIdx: number;
  prevPaidAsRankIdx: number;
  highestRankIdx: number;
  rankDate: string;
  pvq: number;   // rolling 5-week personal qualifying volume (own + personal customers)
  cvq: number;   // rolling 5-week customer qualifying volume
  pvc: number;   // current period personal commissionable volume
  lvq: number;
  rvq: number;
  wklq: number;
  active: boolean;
  binaryQualified: boolean;
  psActive: number;
  psActiveLeft: number;
  psActiveRight: number;
  autoshipId: string | null;
  loyalty: Loyalty;
  lastOrderDate: string | null;
  orderCount: number;
  lifetimeSpend: number;
  cancelled: boolean;
  earnedThisPeriod: number;
  earnedLast30: number;
  teamCommissionsThisPeriod: number;
  firstCheckDate: string | null;
  highestCheck: number;
  tone: number;
}

export interface Customer {
  id: string;
  name: string;
  first: string;
  last: string;
  email: string;
  phone: string;
  type: "Retail" | "Preferred";
  sponsorId: string;
  joinDate: string;
  lastOrderDate: string | null;
  orderCount: number;
  lifetimeSpend: number;
  autoshipId: string | null;
  address: Address;
  market: string;
  favoriteSku: string;
  referredIds: string[];
  referredById: string | null;
  tone: number;
}

export interface OrderItem {
  sku: string;
  name: string;
  qty: number;
  price: number;
  qv: number;
  cv: number;
}

export type OrderStatus = "Shipped" | "Posted" | "Processing" | "Returned" | "Void";
export type OrderType = "Personal" | "Customer" | "Autoship" | "Enrollment" | "Return";

export interface Order {
  id: string;
  number: string;
  date: string;
  buyerType: "rep" | "customer";
  buyerId: string;
  buyerName: string;
  sponsorId: string | null;
  type: OrderType;
  status: OrderStatus;
  items: OrderItem[];
  subtotal: number;
  shipping: number;
  tax: number;
  total: number;
  qv: number;
  cv: number;
  shipTo: Address;
  payment: { brand: string; last4: string };
  tracking: string | null;
  carrier: string | null;
  market: string;
}

export type WeeklyBonusKey = "retail" | "firstOrder" | "coaching" | "team" | "matching";
export type PeriodStatus = "Paid" | "Committed" | "Open" | "Projected";

export interface WeeklyPeriod {
  id: string;
  index: number;          // 0 = current (open) week, 1 = last week …
  start: string;
  end: string;
  qualStart: string;
  qualEnd: string;
  runDate: string;
  paidDate: string | null;
  status: PeriodStatus;
  paidAsRankIdx: number;
  pvq: number;
  cvq: number;
  pvc: number;
  lvq: number;
  rvq: number;
  wklq: number;
  lv: number;             // current + carryover, left
  rv: number;
  currentL: number;
  currentR: number;
  carryInL: number;
  carryInR: number;
  carryOutL: number;
  carryOutR: number;
  cycles: number;
  cycleValue: number;
  psActive: number;
  psActiveLeft: number;
  psActiveRight: number;
  bonuses: Record<WeeklyBonusKey, number>;
  gross: number;
  clawback: number;
  fee: number;
  payout: number;
  balanceForward: number;
}

export interface MonthlyPeriod {
  id: string;
  label: string;
  start: string;
  end: string;
  status: PeriodStatus;
  minPaidAsRankIdx: number;
  bonuses: { core: number; velocity: number; leadership: number; presidential: number };
  shares: { leadership: number; presidential: number; velocity: number };
  total: number;
}

export interface CommissionDetail {
  id: string;
  periodId: string;
  bonusKey: WeeklyBonusKey | "core" | "velocity" | "leadership" | "presidential" | "clawback" | "fee";
  bonusName: string;
  sourceType: "rep" | "customer" | "order" | "pool" | "system";
  sourceId: string | null;
  sourceName: string;
  level: number | null;
  description: string;
  volume: number | null;
  pct: number | null;
  amount: number;
  date: string;
}

export interface VolumeRecord {
  id: string;
  description: string;
  start: string;
  end: string;
  updated: string;
  pv: number;
  lv: number;
  rv: number;
  kind: "Week" | "Qualification" | "Genealogy";
}

export type AlertCategory =
  | "commission" | "customer-order" | "customer-signup" | "rep-order" | "rep-signup" | "autoship" | "rank" | "system";

export interface Alert {
  id: string;
  category: AlertCategory;
  date: string;
  title: string;
  body: string;
  read: boolean;
  orderNumber: string | null;
  personId: string | null;
  personName: string | null;
  amount: number | null;
  contact: { name: string; phone: string; email: string } | null;
}

export interface Group {
  id: string;
  key: string;
  name: string;
  kind: "distributor" | "customer" | "personal";
  description: string;
  memberIds: string[];
  favorite: boolean;
  createdDate: string;
}

export interface SegmentRule {
  label: string;
  field: string;
}

export interface Segment {
  id: string;
  name: string;
  kind: "people" | "customers" | "distributors" | "personal";
  description: string;
  rules: SegmentRule[];
  memberIds: string[];        // rep or customer ids (prefixed D… or C…)
  volumeAtStake: number;
  lifetimeValue: number;
  attention: string | null;
  channel: "Email" | "SMS" | "In-app";
  lastMessaged: string | null;
}

export interface Recognition {
  rankAdvancements: { repId: string; name: string; fromRankIdx: number; toRankIdx: number; date: string }[];
  closeToNextRank: { repId: string; name: string; rankIdx: number; nextRankIdx: number; pct: number; wklq: number; need: number }[];
  firstChecks: { repId: string; name: string; amount: number; date: string }[];
  personalHighs: { repId: string; name: string; amount: number; previous: number; date: string }[];
  topSellers: { repId: string; name: string; volume: number; orders: number }[];
  topEnrollers: { repId: string; name: string; customers: number; distributors: number }[];
  firstCustomer: { repId: string; name: string; customerName: string; date: string }[];
  firstDistributor: { repId: string; name: string; recruitName: string; date: string }[];
}

export interface Dataset {
  generatedAt: string;
  today: string;
  meId: string;
  reps: Rep[];
  customers: Customer[];
  orders: Order[];
  autoships: Autoship[];
  weekly: WeeklyPeriod[];
  monthly: MonthlyPeriod[];
  details: CommissionDetail[];
  volumes: VolumeRecord[];
  alerts: Alert[];
  groups: Group[];
  segments: Segment[];
  recognition: Recognition;
  /** Team Commissions earned per rep in the current and previous period (for matching + recognition) */
  teamByRep: Record<string, number[]>;
  rankHistoryByRep: Record<string, number[]>;
}
