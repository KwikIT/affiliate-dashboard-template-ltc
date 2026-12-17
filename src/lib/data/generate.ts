import { Rng } from "./rng";
import { RANKS, ACTIVE_PVQ, TEAM_COMM_PVQ_COACH, CYCLE_STRONG, CYCLE_WEAK, CYCLE_CAP, cycleValue, retailTier, coachingPct, matchingPcts, CHECK_FEE, MIN_CHECK, LOYALTY_TIERS, LOYALTY_MIN_QV, CORE_BONUS, leadershipShares, presidentialShares } from "./compplan";
import { PRODUCTS, PRODUCT_BY_SKU, ENROLL_PACKS, REORDER_SKUS, type Product } from "./products";
import { FIRST_NAMES, LAST_NAMES, US_CITIES, INTL_CITIES, STREETS, EMAIL_DOMAINS, CARD_BRANDS, CARRIERS } from "./names";
import { toISODate, addDays, daysBetween, parseISO, weekStart, monthStart, monthEnd, monthLabel, utcNoon } from "./dates";
import type { Address, Alert, Autoship, CommissionDetail, Customer, Dataset, Group, Loyalty, MonthlyPeriod, Order, OrderItem, Recognition, Rep, Segment, VolumeRecord, WeeklyPeriod, WeeklyBonusKey } from "./types";

const WEEKS = 30;          // weeks of history
const TARGET_REPS = 486;   // organization size
const MAX_DEPTH = 13;

const round2 = (n: number) => Math.round(n * 100) / 100;

function makeAddress(rng: Rng, market: string): Address {
  const [city, state, zip] = market === "US" ? rng.pick(US_CITIES) : rng.pick(INTL_CITIES[market]);
  const country = market === "US" ? "United States" : market;
  return { line1: `${rng.int(12, 9890)} ${rng.pick(STREETS)}`, city, state, zip, country };
}
function makePhone(rng: Rng, market: string) {
  if (market === "US" || market === "Canada") return `+1-${rng.int(201, 989)}-${rng.int(200, 999)}-${String(rng.int(0, 9999)).padStart(4, "0")}`;
  if (market === "Mexico") return `+52 ${rng.int(33, 81)} ${rng.int(1000, 9999)} ${rng.int(1000, 9999)}`;
  if (market === "Japan") return `+81 ${rng.int(70, 90)}-${rng.int(1000, 9999)}-${rng.int(1000, 9999)}`;
  return `+63 ${rng.int(905, 999)} ${rng.int(100, 999)} ${rng.int(1000, 9999)}`;
}
function makeEmail(rng: Rng, first: string, last: string) {
  const f = first.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]/g, "");
  const l = last.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]/g, "");
  const styles = [`${f}.${l}`, `${f}${l}${rng.int(1, 99)}`, `${f[0]}${l}`, `${f}_${l}`];
  return `${rng.pick(styles)}@${rng.pick(EMAIL_DOMAINS)}`;
}
function pickMarket(rng: Rng): string {
  return ["US", "US", "US", "US", "US", "US", "Canada", "Canada", "Mexico", "Japan", "Philippines"][rng.int(0, 10)];
}

function lineItem(p: Product, qty: number, priceKind: "price" | "retail" | "autoship"): OrderItem {
  return { sku: p.sku, name: p.name, qty, price: p[priceKind], qv: p.qv * qty, cv: p.cv * qty };
}

export function generateDataset(todayInput?: Date): Dataset {
  const rng = new Rng("newulife-backoffice-v1");
  const today = todayInput ? utcNoon(todayInput.getUTCFullYear(), todayInput.getUTCMonth(), todayInput.getUTCDate()) : utcNoon(2026, 9, 7);
  const todayISO = toISODate(today);
  const curWeekStart = weekStart(today);
  const historyStart = addDays(curWeekStart, -7 * (WEEKS - 1));
  const orderWindowStart = addDays(historyStart, -42);

  // ───────────────────────── reps: binary placement tree ─────────────────────────
  const reps: Rep[] = [];
  const repById: Record<string, Rep> = {};
  const usedIds = new Set<string>();
  const newRepId = () => { let id = ""; do { id = "D" + rng.int(1000000, 1999999); } while (usedIds.has(id)); usedIds.add(id); return id; };

  const baseRep = (id: string, first: string, last: string, market: string, joinDate: Date): Rep => ({
    id, name: `${first} ${last}`, first, last, email: makeEmail(rng, first, last), phone: makePhone(rng, market), joinDate: toISODate(joinDate),
    sponsorId: null, placementId: null, side: "", path: "", depth: 0, level: 0, leftChildId: null, rightChildId: null,
    personallySponsoredIds: [], customerIds: [], market, address: makeAddress(rng, market), language: market === "Mexico" ? "Español" : market === "Japan" ? "日本語" : "English",
    lifetimeRankIdx: 0, paidAsRankIdx: 0, prevPaidAsRankIdx: 0, highestRankIdx: 0, rankDate: toISODate(joinDate),
    pvq: 0, cvq: 0, pvc: 0, lvq: 0, rvq: 0, wklq: 0, active: false, binaryQualified: false, psActive: 0, psActiveLeft: 0, psActiveRight: 0,
    autoshipId: null, loyalty: { status: "Member", months: 0, strikes: 0, resetDate: toISODate(addDays(joinDate, 365)), nextStatus: "Bronze", monthsToNext: 3 },
    lastOrderDate: null, orderCount: 0, lifetimeSpend: 0, cancelled: false, earnedThisPeriod: 0, earnedLast30: 0, teamCommissionsThisPeriod: 0,
    firstCheckDate: null, highestCheck: 0, tone: rng.int(0, 4),
  });

  const me = baseRep("D1000482", "Alex", "Morgan", "US", utcNoon(2022, 2, 14));
  me.email = "demo@newulife.com"; me.phone = "+1-801-555-0142";
  me.address = { line1: "2180 Highland Dr", city: "Lehi", state: "UT", zip: "84043", country: "United States" };
  reps.push(me); repById[me.id] = me; usedIds.add(me.id);

  // breadth-first growth; left leg is the stronger leg
  const queue: Rep[] = [me];
  while (queue.length && reps.length < TARGET_REPS) {
    const parent = queue.shift()!;
    if (parent.depth >= MAX_DEPTH) continue;
    for (const side of ["L", "R"] as const) {
      if (reps.length >= TARGET_REPS) break;
      const legBias = parent.path.startsWith("0") || (parent.depth === 0 && side === "L") ? 1.0 : 0.965;
      const p = parent.depth < 2 ? 1 : parent.depth < 9 ? 0.93 * legBias : parent.depth < 11 ? 0.6 * legBias : 0.3;
      if (!rng.chance(p)) continue;
      const market = parent.depth <= 1 ? "US" : rng.chance(0.78) ? parent.market : pickMarket(rng);
      const first = rng.pick(FIRST_NAMES), last = rng.pick(LAST_NAMES);
      const rep = baseRep(newRepId(), first, last, market, today);
      rep.placementId = parent.id; rep.side = side; rep.path = parent.path + (side === "L" ? "0" : "1"); rep.depth = parent.depth + 1;
      if (side === "L") parent.leftChildId = rep.id; else parent.rightChildId = rep.id;
      // sponsor: placement parent (62%), or an ancestor; 'me' sponsors the front line and a share of shallow positions
      let sponsor: Rep;
      if (rep.depth <= 2 || (rep.depth <= 6 && rng.chance(0.1))) sponsor = me;
      else if (rng.chance(0.5)) sponsor = parent;
      else { // any ancestor in the same leg — shallow leaders build wide front lines
        const ancestors: Rep[] = []; let a: Rep | undefined = parent; while (a && a.id !== me.id) { ancestors.push(a); a = a.placementId ? repById[a.placementId] : undefined; }
        sponsor = ancestors.length ? ancestors[Math.floor(rng.float() ** 0.7 * ancestors.length)] : parent; }
      rep.sponsorId = sponsor.id; sponsor.personallySponsoredIds.push(rep.id);
      // join date: after both placement parent and sponsor; deeper → more recent on average
      const floor = Math.max(parseISO(parent.joinDate).getTime(), parseISO(sponsor.joinDate).getTime());
      const span = Math.max(20, daysBetween(new Date(floor), today) - 3);
      // each level joins ~1–8 months after the level above; a slice of deep positions are brand new
      const recent = rep.depth >= 6 && rng.chance(0.07);
      const gap = recent ? span - rng.int(1, 45) : 10 + Math.floor(rng.float() ** 2 * Math.min(span, 240));
      rep.joinDate = toISODate(addDays(new Date(floor), Math.max(1, Math.min(span, gap))));
      rep.cancelled = rep.depth > 3 && rng.chance(0.035);
      reps.push(rep); repById[rep.id] = rep; queue.push(rep);
    }
  }
  // sponsorship level from me
  const levelOf = (r: Rep): number => { let l = 0; let cur: Rep | undefined = r; while (cur && cur.id !== me.id) { l++; cur = cur.sponsorId ? repById[cur.sponsorId] : undefined; } return l; };
  reps.forEach((r) => { r.level = levelOf(r); });

  // ───────────────────────── customers ─────────────────────────
  const customers: Customer[] = [];
  const custById: Record<string, Customer> = {};
  let custSeq = 2001;
  const addCustomer = (sponsor: Rep, joinFloor: Date, referredBy: Customer | null) => {
    const first = rng.pick(FIRST_NAMES), last = rng.pick(LAST_NAMES);
    const market = rng.chance(0.85) ? sponsor.market : pickMarket(rng);
    const span = Math.max(10, daysBetween(joinFloor, today) - 2);
    const join = addDays(joinFloor, Math.floor(rng.float() ** 1.8 * span));
    const c: Customer = {
      id: "C" + (10000 + custSeq++), name: `${first} ${last}`, first, last, email: makeEmail(rng, first, last), phone: makePhone(rng, market),
      type: rng.chance(0.56) ? "Preferred" : "Retail", sponsorId: sponsor.id, joinDate: toISODate(join), lastOrderDate: null, orderCount: 0, lifetimeSpend: 0,
      autoshipId: null, address: makeAddress(rng, market), market, favoriteSku: rng.pick(["10100", "10100", "10100", "10360", "11909", "10639", "10720", "01024871", "10820", "10910"]),
      referredIds: [], referredById: referredBy?.id ?? null, tone: rng.int(0, 4),
    };
    if (referredBy) referredBy.referredIds.push(c.id);
    customers.push(c); custById[c.id] = c; sponsor.customerIds.push(c.id);
    return c;
  };
  for (const r of reps) {
    if (r.cancelled) continue;
    const n = r.id === me.id ? 24 : rng.weighted([30, 28, 18, 11, 6, 4, 2, 1]);
    const mine: Customer[] = [];
    for (let i = 0; i < n; i++) {
      const referrer = mine.length && rng.chance(0.22) ? rng.pick(mine) : null;
      mine.push(addCustomer(r, parseISO(r.joinDate), referrer));
    }
  }

  // ───────────────────────── orders & autoships ─────────────────────────
  const orders: Order[] = [];
  const autoships: Autoship[] = [];
  let orderSeq = 5210000 + rng.int(0, 999);
  const newOrderNumber = () => String(orderSeq += rng.int(1, 9));
  const payment = () => ({ brand: rng.pick(CARD_BRANDS), last4: String(rng.int(1000, 9999)) });

  function pushOrder(o: Omit<Order, "id" | "number" | "subtotal" | "shipping" | "tax" | "total" | "qv" | "cv" | "tracking" | "carrier" | "payment"> & { payment?: Order["payment"] }): Order {
    const subtotal = round2(o.items.reduce((a, i) => a + i.price * i.qty, 0));
    const shipping = subtotal >= 150 ? 0 : o.type === "Autoship" ? 8.75 : 9.95;
    const tax = round2(subtotal * (o.market === "US" ? 0.0685 : o.market === "Canada" ? 0.12 : 0.08));
    const number = newOrderNumber();
    const age = daysBetween(parseISO(o.date), today);
    const status = o.status ?? (age < 1 ? "Processing" : age < 3 ? "Posted" : "Shipped");
    const order: Order = {
      ...o, id: "O" + number, number, status, subtotal, shipping, tax, total: round2(subtotal + shipping + tax),
      qv: o.items.reduce((a, i) => a + i.qv, 0), cv: o.items.reduce((a, i) => a + i.cv, 0),
      payment: o.payment ?? payment(), tracking: status === "Shipped" ? `1Z${rng.int(100, 999)}A${rng.int(10000000, 99999999)}` : null, carrier: status === "Shipped" ? rng.pick(CARRIERS) : null,
    };
    orders.push(order);
    return order;
  }
  const isoAt = (d: Date, h = rng.int(7, 21), m = rng.int(0, 59)) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), h, m)).toISOString();

  function makeAutoship(owner: Rep | Customer, ownerType: "rep" | "customer", sku: string, created: Date): Autoship {
    const p = PRODUCT_BY_SKU[sku];
    const roll = rng.float();
    const status: Autoship["status"] = roll < 0.84 ? "Active" : roll < 0.9 ? "Paused" : roll < 0.945 ? "Payment failed" : "Cancelled";
    const a: Autoship = {
      id: "AS" + rng.int(100000, 999999), ownerType, ownerId: owner.id, ownerName: owner.name, sku, productName: p.name, qty: 1,
      frequency: rng.chance(0.88) ? "Monthly" : "Bimonthly", dayOfMonth: Math.min(28, created.getUTCDate()), createdDate: toISODate(created),
      lastDate: null, nextDate: null, status, successfulOrders: 0, cancelledDate: null, qv: p.qv, cv: p.cv, amount: round2(p.autoship),
    };
    autoships.push(a);
    return a;
  }

  // Runs autoship orders month by month; returns months missed for loyalty tracking
  function runAutoship(a: Autoship, owner: Rep | Customer, ownerType: "rep" | "customer", sponsorId: string | null, market: string, address: Address, pay: Order["payment"]) {
    const p = PRODUCT_BY_SKU[a.sku];
    let d = new Date(parseISO(a.createdDate));
    const step = a.frequency === "Monthly" ? 1 : 2;
    const cancelAt = a.status === "Cancelled" ? addDays(today, -rng.int(5, 120)) : null;
    const months: { date: Date; placed: boolean }[] = [];
    while (d <= today) {
      if (cancelAt && d > cancelAt) break;
      const missed = ownerType === "rep" && (owner as Rep).depth <= 2 ? false : rng.chance(0.08);
      months.push({ date: new Date(d), placed: !missed });
      if (!missed && d >= orderWindowStart) {
        const o = pushOrder({ date: isoAt(d, 6, rng.int(0, 40)), buyerType: ownerType, buyerId: owner.id, buyerName: owner.name, sponsorId, type: "Autoship", status: undefined as unknown as Order["status"], items: [lineItem(p, a.qty, "autoship")], shipTo: address, market, payment: pay });
        if (rng.chance(0.015)) o.status = "Returned";
      }
      if (!missed) { a.successfulOrders++; a.lastDate = toISODate(d); }
      d = utcNoon(d.getUTCFullYear(), d.getUTCMonth() + step, Math.min(28, a.dayOfMonth));
    }
    if (a.status === "Cancelled") { a.cancelledDate = toISODate(cancelAt!); a.nextDate = null; }
    else { a.nextDate = toISODate(d); if (a.status === "Payment failed") { a.lastDate = a.lastDate; } }
    return months;
  }

  function loyaltyFrom(months: { date: Date; placed: boolean }[], qvOk: boolean): Loyalty {
    // consecutive streak counted backwards from the most recent month; 3 misses in 12 months reset
    let streak = 0, strikes = 0;
    const recent = months.slice(-12);
    for (const m of recent) if (!m.placed) strikes++;
    for (let i = months.length - 1; i >= 0; i--) { if (months[i].placed) streak++; else break; }
    if (!qvOk) streak = 0;
    if (strikes >= 3) { streak = Math.min(streak, 1); }
    const tier = [...LOYALTY_TIERS].reverse().find((t) => streak >= t.months) ?? LOYALTY_TIERS[0];
    const next = LOYALTY_TIERS.find((t) => t.months > streak) ?? null;
    const first = months.find((m) => m.placed)?.date ?? today;
    return { status: tier.status, months: streak, strikes: Math.min(strikes, 3), resetDate: toISODate(addDays(first, 365)), nextStatus: next?.status ?? null, monthsToNext: next ? next.months - streak : 0 };
  }

  for (const r of reps) {
    const join = parseISO(r.joinDate);
    const pay = payment();
    // enrollment order
    if (!r.cancelled || rng.chance(0.7)) {
      const pack = r.id === me.id ? ENROLL_PACKS[2] : ENROLL_PACKS[rng.weighted(r.depth <= 2 ? [25, 45, 30] : [58, 32, 10])];
      pushOrder({ date: isoAt(join), buyerType: "rep", buyerId: r.id, buyerName: r.name, sponsorId: r.sponsorId, type: "Enrollment", status: undefined as unknown as Order["status"], items: [lineItem(pack, 1, "price")], shipTo: r.address, market: r.market, payment: pay });
    }
    if (r.cancelled) continue;
    // autoship
    const wantsAutoship = r.id === me.id || r.depth <= 2 || rng.chance(r.depth <= 4 ? 0.84 : 0.64);
    if (wantsAutoship) {
      const sku = r.id === me.id ? "11912" : rng.pick(["10100", "10100", "10100", "10100", "11912", "10363", "11909", "10639", "10720", "01030871"]);
      const created = addDays(join, rng.int(0, 40));
      const a = makeAutoship(r, "rep", sku, created > today ? join : created);
      if (r.id === me.id) { a.status = "Active"; a.dayOfMonth = 12; a.createdDate = "2022-03-28"; }
      r.autoshipId = a.id;
      const months = runAutoship(a, r, "rep", r.sponsorId, r.market, r.address, pay);
      r.loyalty = loyaltyFrom(months, PRODUCT_BY_SKU[sku].qv > LOYALTY_MIN_QV);
      if (r.id === me.id) r.loyalty = { status: "Gold", months: 11, strikes: 1, resetDate: "2027-03-28", nextStatus: "Platinum", monthsToNext: 1 };
    }
    // ad-hoc personal orders
    const extra = r.id === me.id ? 9 : rng.weighted([40, 30, 18, 8, 4]);
    for (let i = 0; i < extra; i++) {
      const d = addDays(orderWindowStart, rng.int(0, daysBetween(orderWindowStart, today)));
      if (d < join) continue;
      const n = rng.weighted([70, 24, 6]) + 1;
      const items: OrderItem[] = [];
      for (let k = 0; k < n; k++) items.push(lineItem(PRODUCT_BY_SKU[rng.pick(REORDER_SKUS)], rng.chance(0.85) ? 1 : 2, "price"));
      const o = pushOrder({ date: isoAt(d), buyerType: "rep", buyerId: r.id, buyerName: r.name, sponsorId: r.sponsorId, type: "Personal", status: undefined as unknown as Order["status"], items, shipTo: r.address, market: r.market, payment: pay });
      if (rng.chance(0.03)) o.status = "Returned";
    }
  }
  for (const c of customers) {
    const sponsor = repById[c.sponsorId];
    const join = parseISO(c.joinDate);
    const pay = payment();
    const fav = PRODUCT_BY_SKU[c.favoriteSku];
    if (c.type === "Preferred") {
      const a = makeAutoship(c, "customer", c.favoriteSku, join);
      c.autoshipId = a.id;
      runAutoship(a, c, "customer", sponsor.id, c.market, c.address, pay);
    } else {
      const n = rng.weighted([30, 35, 20, 10, 5]) + 1;
      for (let i = 0; i < n; i++) {
        const d = i === 0 ? join : addDays(join, rng.int(10, Math.max(11, daysBetween(join, today))));
        if (d > today || d < orderWindowStart) continue;
        const items = [lineItem(fav, 1, "retail")];
        if (rng.chance(0.3)) items.push(lineItem(PRODUCT_BY_SKU[rng.pick(REORDER_SKUS)], 1, "retail"));
        pushOrder({ date: isoAt(d), buyerType: "customer", buyerId: c.id, buyerName: c.name, sponsorId: sponsor.id, type: "Customer", status: undefined as unknown as Order["status"], items, shipTo: c.address, market: c.market, payment: pay });
      }
    }
  }
  // a few guaranteed-fresh events for the signed-in rep's feed
  const freshCustomers = me.customerIds.map((id) => custById[id]).slice(0, 6);
  freshCustomers.forEach((c, i) => {
    pushOrder({ date: isoAt(addDays(today, -i), rng.int(8, 20)), buyerType: "customer", buyerId: c.id, buyerName: c.name, sponsorId: me.id, type: "Customer", status: undefined as unknown as Order["status"], items: [lineItem(PRODUCT_BY_SKU[c.favoriteSku], 1, "retail")], shipTo: c.address, market: c.market });
  });
  orders.sort((a, b) => (a.date < b.date ? 1 : -1));
  // order-derived stats
  for (const o of orders) {
    if (o.status === "Void") continue;
    const owner = o.buyerType === "rep" ? repById[o.buyerId] : custById[o.buyerId];
    owner.orderCount++; owner.lifetimeSpend = round2(owner.lifetimeSpend + o.total);
    if (!owner.lastOrderDate || o.date > owner.lastOrderDate) owner.lastOrderDate = o.date;
  }

  // ───────────────────────── weekly commission engine ─────────────────────────
  const counts = (o: Order) => o.status !== "Void" && o.status !== "Returned";
  const ordersByBuyer: Record<string, Order[]> = {};
  for (const o of orders) (ordersByBuyer[o.buyerId] ??= []).push(o);
  const ownAndCustomerOrders = (r: Rep) => [...(ordersByBuyer[r.id] ?? []), ...r.customerIds.flatMap((c) => ordersByBuyer[c] ?? [])];

  const repsDeepFirst = [...reps].sort((a, b) => b.depth - a.depth);
  const carry: Record<string, [number, number]> = {};
  reps.forEach((r) => (carry[r.id] = [0, 0]));
  const teamByRep: Record<string, number[]> = {}; reps.forEach((r) => (teamByRep[r.id] = []));
  const rankHistoryByRep: Record<string, number[]> = {}; reps.forEach((r) => (rankHistoryByRep[r.id] = []));
  const weekly: WeeklyPeriod[] = [];
  const details: CommissionDetail[] = [];
  const volumes: VolumeRecord[] = [];
  const weeklyPayoutByRep: Record<string, number[]> = {}; reps.forEach((r) => (weeklyPayoutByRep[r.id] = []));

  const within = (iso: string, s: Date, e: Date) => { const t = parseISO(iso).getTime(); return t >= s.getTime() && t <= e.getTime() + 86399999; };

  for (let w = 0; w < WEEKS; w++) {
    const start = addDays(historyStart, 7 * w);
    const end = addDays(start, 6);
    const qualStart = addDays(end, -34);
    const runDate = addDays(end, 5); // Wednesday after the period closes
    const isCurrent = w === WEEKS - 1;

    const pvcW: Record<string, number> = {}, pvq5: Record<string, number> = {}, cvq5: Record<string, number> = {};
    for (const r of reps) {
      let pvc = 0, pvq = 0, cvq = 0;
      for (const o of ownAndCustomerOrders(r)) {
        if (!counts(o)) continue;
        if (within(o.date, start, end)) pvc += o.cv;
        if (within(o.date, qualStart, end)) { pvq += o.qv; if (o.buyerType === "customer") cvq += o.qv; }
      }
      pvcW[r.id] = r.cancelled ? 0 : pvc; pvq5[r.id] = r.cancelled ? 0 : pvq; cvq5[r.id] = r.cancelled ? 0 : cvq;
    }
    // subtree sums (deepest first so children are done)
    const subQV: Record<string, number> = {}, subCV: Record<string, number> = {};
    const legQV: Record<string, [number, number]> = {}, legCV: Record<string, [number, number]> = {};
    const paidAs: Record<string, number> = {};
    const teamW: Record<string, number> = {};
    for (const r of repsDeepFirst) {
      const L = r.leftChildId ? repById[r.leftChildId] : null, R = r.rightChildId ? repById[r.rightChildId] : null;
      const lq = L ? subQV[L.id] : 0, rq = R ? subQV[R.id] : 0, lc = L ? subCV[L.id] : 0, rc = R ? subCV[R.id] : 0;
      legQV[r.id] = [lq, rq]; legCV[r.id] = [lc, rc];
      subQV[r.id] = lq + rq + pvq5[r.id]; subCV[r.id] = lc + rc + pvcW[r.id];
      // rank
      const active = pvq5[r.id] >= ACTIVE_PVQ;
      const ps = r.personallySponsoredIds.map((id) => repById[id]);
      const psActiveL = ps.filter((p) => p.path.startsWith(r.path + "0") && pvq5[p.id] >= ACTIVE_PVQ).length;
      const psActiveR = ps.filter((p) => p.path.startsWith(r.path + "1") && pvq5[p.id] >= ACTIVE_PVQ).length;
      const psActive = ps.filter((p) => pvq5[p.id] >= ACTIVE_PVQ).length;
      const psCoach = ps.filter((p) => (paidAs[p.id] ?? 0) >= 5).length;
      const psAmb = ps.filter((p) => (paidAs[p.id] ?? 0) >= 7).length;
      const weakerIsLeft = lq <= rq;
      const wklq = (weakerIsLeft ? lq : rq) + cvq5[r.id];
      let rank = 0;
      if (active && !r.cancelled) {
        for (const rk of RANKS) {
          if (rk.idx === 0) continue;
          const ok = wklq >= rk.wklq && psActiveL >= rk.psLeft && psActiveR >= rk.psRight && psActive >= rk.psActive && psCoach >= rk.psCoach && psAmb >= rk.psAmb;
          if (ok) rank = rk.idx; else break;
        }
      }
      paidAs[r.id] = rank;
      rankHistoryByRep[r.id].push(rank);
      // team commissions (placement tree, binary cycles)
      const [cL, cR] = carry[r.id];
      const lv = lc + cL, rv = rc + cR;
      let cycles = 0, amount = 0, outL = 0, outR = 0;
      const eligible = rank >= 1 && (rank < 5 || pvq5[r.id] >= TEAM_COMM_PVQ_COACH);
      if (active && !r.cancelled) {
        const strong = Math.max(lv, rv), weak = Math.min(lv, rv);
        if (eligible) {
          cycles = Math.min(Math.floor(strong / CYCLE_STRONG), Math.floor(weak / CYCLE_WEAK), CYCLE_CAP);
          amount = cycles * cycleValue(rank);
        }
        const sRem = strong - cycles * CYCLE_STRONG, wRem = weak - cycles * CYCLE_WEAK;
        if (lv >= rv) { outL = sRem; outR = wRem; } else { outL = wRem; outR = sRem; }
      }
      carry[r.id] = [outL, outR];
      teamW[r.id] = amount;
      teamByRep[r.id].push(amount);
      if (r.id === me.id) {
        // retail commissions
        const tier = retailTier(cvq5[me.id]);
        const bonuses: Record<WeeklyBonusKey, number> = { retail: 0, firstOrder: 0, coaching: 0, team: amount, matching: 0 };
        let clawback = 0;
        const det = (d: Omit<CommissionDetail, "id" | "periodId" | "date">) => details.push({ ...d, id: "CD" + details.length, periodId: "W" + toISODate(start), date: toISODate(end) });
        for (const cid of me.customerIds) for (const o of ordersByBuyer[cid] ?? []) {
          if (!within(o.date, start, end)) continue;
          if (o.status === "Returned") { const amt = round2(o.qv * tier.pct); clawback += amt; det({ bonusKey: "clawback", bonusName: "Clawback", sourceType: "order", sourceId: o.id, sourceName: o.buyerName, level: null, description: `Return on order ${o.number}`, volume: o.qv, pct: tier.pct, amount: -amt }); continue; }
          if (!counts(o)) continue;
          const amt = round2(o.qv * tier.pct); bonuses.retail += amt;
          det({ bonusKey: "retail", bonusName: "Retail Commissions", sourceType: "customer", sourceId: cid, sourceName: o.buyerName, level: null, description: `Order ${o.number} · ${o.items.map((i) => i.name).join(", ")}`, volume: o.qv, pct: tier.pct, amount: amt });
        }
        // first order bonus (PACK2 on personally sponsored reps' purchases)
        for (const pid of me.personallySponsoredIds) for (const o of ordersByBuyer[pid] ?? []) {
          if (!within(o.date, start, end) || !counts(o)) continue;
          const amt = o.items.reduce((a, i) => a + (PRODUCT_BY_SKU[i.sku]?.pack2 ?? 0) * i.qty, 0);
          if (!amt) continue;
          bonuses.firstOrder += amt;
          det({ bonusKey: "firstOrder", bonusName: "First Order Bonus", sourceType: "rep", sourceId: pid, sourceName: o.buyerName, level: 1, description: `Order ${o.number} · ${o.items.map((i) => i.name).join(", ")}`, volume: o.qv, pct: null, amount: amt });
        }
        // coaching bonus: differential on PACK across the sponsorship downline
        const myPct = coachingPct(rank);
        if (myPct > 0) for (const o of orders) {
          if (o.type !== "Enrollment" || !within(o.date, start, end) || !counts(o)) continue;
          const buyer = repById[o.buyerId]; if (!buyer || buyer.level === 0) continue;
          const pack = o.items.reduce((a, i) => a + (PRODUCT_BY_SKU[i.sku]?.pack ?? 0) * i.qty, 0); if (!pack) continue;
          let paidSoFar = 0; let cur = buyer.sponsorId ? repById[buyer.sponsorId] : null;
          while (cur && cur.id !== me.id) { paidSoFar = Math.max(paidSoFar, coachingPct(paidAs[cur.id] ?? 0)); cur = cur.sponsorId ? repById[cur.sponsorId] : null; }
          if (!cur) continue;
          const share = Math.max(0, myPct - paidSoFar); if (!share) continue;
          const amt = round2(pack * share); bonuses.coaching += amt;
          det({ bonusKey: "coaching", bonusName: "Coaching Bonus", sourceType: "rep", sourceId: buyer.id, sourceName: buyer.name, level: buyer.level, description: `${o.items[0].name} · PACK $${pack}`, volume: pack, pct: share, amount: amt });
        }
        // matching bonus on sponsorship-tree team commissions
        const pcts = matchingPcts(rank);
        if (pcts.length) for (const d of reps) {
          if (d.level < 1 || d.level > pcts.length) continue;
          const tc = teamW[d.id] ?? 0; if (!tc) continue;
          const amt = round2(tc * pcts[d.level - 1]); bonuses.matching += amt;
          det({ bonusKey: "matching", bonusName: "Matching Bonus", sourceType: "rep", sourceId: d.id, sourceName: d.name, level: d.level, description: `Level ${d.level} · Team Commissions $${tc.toFixed(2)}`, volume: tc, pct: pcts[d.level - 1], amount: amt });
        }
        if (amount) det({ bonusKey: "team", bonusName: "Team Commissions", sourceType: "system", sourceId: null, sourceName: "Binary placement tree", level: null, description: `${cycles} cycle${cycles === 1 ? "" : "s"} × $${cycleValue(rank)} · ${Math.round(Math.max(lv, rv))} strong / ${Math.round(Math.min(lv, rv))} weak BCV`, volume: Math.min(lv, rv), pct: null, amount });
        for (const k of Object.keys(bonuses) as WeeklyBonusKey[]) bonuses[k] = round2(bonuses[k]);
        const gross = round2(Object.values(bonuses).reduce((a, b) => a + b, 0));
        const net = round2(gross - clawback);
        const fee = net > 0 ? CHECK_FEE : 0;
        const payout = net - fee >= MIN_CHECK ? round2(net - fee) : 0;
        const balanceForward = payout === 0 ? Math.max(0, net) : 0;
        if (fee && payout) det({ bonusKey: "fee", bonusName: "Payout processing fee", sourceType: "system", sourceId: null, sourceName: "Payout", level: null, description: "Direct deposit fee", volume: null, pct: null, amount: -fee });
        const status: WeeklyPeriod["status"] = isCurrent ? "Open" : runDate > today ? "Committed" : "Paid";
        weekly.push({
          id: "W" + toISODate(start), index: WEEKS - 1 - w, start: toISODate(start), end: toISODate(end), qualStart: toISODate(qualStart), qualEnd: toISODate(end), runDate: toISODate(runDate), paidDate: status === "Paid" ? toISODate(addDays(runDate, 2)) : null, status,
          paidAsRankIdx: rank, pvq: pvq5[me.id], cvq: cvq5[me.id], pvc: pvcW[me.id], lvq: lq, rvq: rq, wklq, lv, rv, currentL: lc, currentR: rc, carryInL: cL, carryInR: cR, carryOutL: outL, carryOutR: outR,
          cycles, cycleValue: cycleValue(rank), psActive, psActiveLeft: psActiveL, psActiveRight: psActiveR, bonuses, gross, clawback: round2(clawback), fee, payout, balanceForward,
        });
        volumes.push({ id: "V" + volumes.length, description: `Volume Week ${fmtMDY(start)} thru ${fmtMDY(end)}`, start: toISODate(start), end: toISODate(end), updated: isoAt(runDate < today ? runDate : today, 20, 12), pv: pvcW[me.id], lv: lc, rv: rc, kind: "Week" });
        volumes.push({ id: "V" + volumes.length, description: `Qualification Volume ${fmtMDY(qualStart)} thru ${fmtMDY(end)}`, start: toISODate(qualStart), end: toISODate(end), updated: isoAt(runDate < today ? runDate : today, 20, 13), pv: pvq5[me.id], lv: lq, rv: rq, kind: "Qualification" });
        if (w % 4 === 3) volumes.push({ id: "V" + volumes.length, description: "Volume for Genealogy Report", start: toISODate(start), end: toISODate(end), updated: isoAt(runDate < today ? runDate : today, 20, 11), pv: pvcW[me.id], lv: lc, rv: rc, kind: "Genealogy" });
      }
      // snapshot current-week stats onto the rep
      if (isCurrent) {
        r.pvq = pvq5[r.id]; r.cvq = cvq5[r.id]; r.pvc = pvcW[r.id]; r.lvq = lq; r.rvq = rq; r.wklq = wklq; r.active = active && !r.cancelled;
        r.binaryQualified = psActiveL >= 1 && psActiveR >= 1; r.psActive = psActive; r.psActiveLeft = psActiveL; r.psActiveRight = psActiveR;
        r.paidAsRankIdx = rank; r.teamCommissionsThisPeriod = amount;
      }
    }
    // approximate per-rep weekly payout (team + a retail slice) for recognition
    for (const r of reps) {
      let retail = 0; for (const cid of r.customerIds) for (const o of ordersByBuyer[cid] ?? []) if (within(o.date, start, end) && counts(o)) retail += o.qv * retailTier(cvq5[r.id]).pct;
      weeklyPayoutByRep[r.id].push(round2(teamW[r.id] + retail));
    }
  }
  weekly.reverse(); // index 0 = current week
  volumes.reverse();
  details.sort((a, b) => (a.periodId < b.periodId ? 1 : -1));

  // rank history → lifetime/highest/prev, rank dates
  for (const r of reps) {
    const hist = rankHistoryByRep[r.id];
    r.prevPaidAsRankIdx = hist[hist.length - 2] ?? 0;
    r.highestRankIdx = Math.max(...hist, 0);
    r.lifetimeRankIdx = r.cancelled ? 0 : r.highestRankIdx;
    const firstAtHighest = hist.indexOf(r.highestRankIdx);
    r.rankDate = toISODate(addDays(historyStart, 7 * Math.max(0, firstAtHighest) + 6));
    const pays = weeklyPayoutByRep[r.id];
    r.highestCheck = Math.max(...pays, 0);
    const firstIdx = pays.findIndex((p) => p >= MIN_CHECK);
    r.firstCheckDate = firstIdx >= 0 ? toISODate(addDays(historyStart, 7 * firstIdx + 11)) : null;
    r.earnedThisPeriod = pays[pays.length - 1] ?? 0;
    r.earnedLast30 = round2(pays.slice(-5).reduce((a, b) => a + b, 0));
  }
  me.earnedThisPeriod = weekly[0].gross; me.earnedLast30 = round2(weekly.slice(0, 5).reduce((a, w) => a + w.gross, 0));
  me.highestCheck = Math.max(...weekly.map((w) => w.payout));
  me.firstCheckDate = "2022-04-13"; me.rankDate = weekly.find((w) => w.paidAsRankIdx === me.paidAsRankIdx) ? me.rankDate : me.rankDate;
  me.lifetimeRankIdx = Math.max(me.highestRankIdx, 7); // reached Ambassador in 2025; paid-as rank is recalculated weekly

  // ───────────────────────── monthly periods ─────────────────────────
  const monthly: MonthlyPeriod[] = [];
  for (let m = 0; m < 6; m++) {
    const ms = utcNoon(today.getUTCFullYear(), today.getUTCMonth() - m, 1), meEnd = monthEnd(ms);
    const wks = weekly.filter((w) => w.end >= toISODate(ms) && w.end <= toISODate(meEnd));
    if (!wks.length) continue;
    const minRank = Math.min(...wks.map((w) => w.paidAsRankIdx));
    const psQualified = me.personallySponsoredIds.filter((id) => (ordersByBuyer[id] ?? []).some((o) => counts(o) && within(o.date, ms, meEnd) && o.qv >= CORE_BONUS.psQV)).length
      + me.customerIds.filter((id) => (ordersByBuyer[id] ?? []).some((o) => counts(o) && within(o.date, ms, meEnd) && o.qv >= CORE_BONUS.psQV)).length;
    const core = minRank <= CORE_BONUS.maxRankIdx && psQualified >= CORE_BONUS.ps ? CORE_BONUS.flat + (psQualified >= CORE_BONUS.ps + CORE_BONUS.extraPS ? CORE_BONUS.extra : 0) : 0;
    const lShares = leadershipShares(minRank), pShares = presidentialShares(minRank), vShares = minRank >= 1 && me.psActive >= 1 ? 1 : 0;
    const lPrice = 212.5 + m * 3.75, pPrice = 640, vPrice = 118.4;
    const status: MonthlyPeriod["status"] = m === 0 ? "Open" : m === 1 && today.getUTCDate() < 15 ? "Committed" : "Paid";
    const bonuses = { core, velocity: round2(vShares * vPrice), leadership: round2(lShares * lPrice), presidential: round2(pShares * pPrice) };
    monthly.push({ id: "M" + toISODate(ms).slice(0, 7), label: monthLabel(ms), start: toISODate(ms), end: toISODate(meEnd), status, minPaidAsRankIdx: minRank, bonuses, shares: { leadership: lShares, presidential: pShares, velocity: vShares }, total: round2(Object.values(bonuses).reduce((a, b) => a + b, 0)) });
    if (status !== "Open") {
      if (core) details.push({ id: "CD" + details.length, periodId: "M" + toISODate(ms).slice(0, 7), bonusKey: "core", bonusName: "Core Bonus", sourceType: "system", sourceId: null, sourceName: "Monthly", level: null, description: `${psQualified} personally sponsored with 125+ QV`, volume: psQualified, pct: null, amount: core, date: toISODate(meEnd) });
      if (bonuses.leadership) details.push({ id: "CD" + details.length, periodId: "M" + toISODate(ms).slice(0, 7), bonusKey: "leadership", bonusName: "Leadership Pool", sourceType: "pool", sourceId: null, sourceName: "Leadership Pool", level: null, description: `${lShares} shares × $${lPrice.toFixed(2)}`, volume: lShares, pct: null, amount: bonuses.leadership, date: toISODate(meEnd) });
      if (bonuses.velocity) details.push({ id: "CD" + details.length, periodId: "M" + toISODate(ms).slice(0, 7), bonusKey: "velocity", bonusName: "Velocity Pool", sourceType: "pool", sourceId: null, sourceName: "Velocity Pool", level: null, description: `1 share × $${vPrice.toFixed(2)}`, volume: 1, pct: null, amount: bonuses.velocity, date: toISODate(meEnd) });
    }
  }

  // ───────────────────────── alerts ─────────────────────────
  const alerts: Alert[] = [];
  const alert = (a: Omit<Alert, "id" | "read">) => alerts.push({ ...a, id: "A" + alerts.length, read: daysBetween(parseISO(a.date), today) > 6 });
  for (const w of weekly.slice(0, 12)) {
    const d = parseISO(w.status === "Open" ? todayISO : w.runDate);
    alert({ category: "commission", date: isoAt(d, 9, 15), title: w.status === "Open" ? `Your projected earnings for ${fmtMDY(parseISO(w.start))} – ${fmtMDY(parseISO(w.end))}` : `Commissions for ${fmtMDY(parseISO(w.start))} – ${fmtMDY(parseISO(w.end))} are ${w.status.toLowerCase()}`,
      body: w.status === "Open" ? `Your projected earnings for this period are currently $${w.gross.toFixed(2)}. Volume through ${fmtMDY(parseISO(w.end))} still counts toward this period.` : `Your commission for ${fmtMDY(parseISO(w.start))} – ${fmtMDY(parseISO(w.end))} is $${w.gross.toFixed(2)}${w.payout ? `, paid as $${w.payout.toFixed(2)} after the processing fee.` : ". The balance carries forward to your next payout."}`,
      orderNumber: null, personId: null, personName: null, amount: w.gross, contact: null });
  }
  for (const o of orders) {
    const age = daysBetween(parseISO(o.date), today); if (age > 75) continue;
    if (o.buyerType === "customer" && o.sponsorId === me.id) alert({ category: "customer-order", date: o.date, title: "You have a new customer order", body: `${o.buyerName} placed order ${o.number} for $${o.total.toFixed(2)}. Reach out to answer any questions about their products.`, orderNumber: o.number, personId: o.buyerId, personName: o.buyerName, amount: o.total, contact: null });
    else if (o.buyerType === "rep" && o.sponsorId === me.id && o.type !== "Enrollment") alert({ category: "rep-order", date: o.date, title: "A distributor you sponsor placed an order", body: `${o.buyerName} placed order ${o.number} for $${o.total.toFixed(2)} (${o.qv} QV).`, orderNumber: o.number, personId: o.buyerId, personName: o.buyerName, amount: o.total, contact: null });
  }
  for (const c of customers) if (c.sponsorId === me.id && daysBetween(parseISO(c.joinDate), today) <= 75)
    alert({ category: "customer-signup", date: isoAt(parseISO(c.joinDate), 10, 30), title: "You have a new customer", body: "A new customer joined through your link. A quick hello within 24 hours usually answers their first questions.", orderNumber: null, personId: c.id, personName: c.name, amount: null, contact: { name: c.name, phone: c.phone, email: c.email } });
  for (const r of reps) {
    if (r.id === me.id) continue;
    if (r.sponsorId === me.id && daysBetween(parseISO(r.joinDate), today) <= 75) alert({ category: "rep-signup", date: isoAt(parseISO(r.joinDate), 14, 5), title: "A new distributor joined your team", body: `${r.name} enrolled on your ${r.path.startsWith("0") ? "left" : "right"} leg. Help them place their first order and set up autoship.`, orderNumber: null, personId: r.id, personName: r.name, amount: null, contact: { name: r.name, phone: r.phone, email: r.email } });
    if (r.level >= 1 && r.level <= 3 && r.paidAsRankIdx > r.prevPaidAsRankIdx && r.paidAsRankIdx >= 2) alert({ category: "rank", date: isoAt(addDays(today, -rng.int(0, 5)), 18, 2), title: `${r.name} reached ${RANKS[r.paidAsRankIdx].name}`, body: `${r.name} is paid as ${RANKS[r.paidAsRankIdx].name} this period, up from ${RANKS[r.prevPaidAsRankIdx].name}. A note of recognition goes a long way.`, orderNumber: null, personId: r.id, personName: r.name, amount: null, contact: null });
    const a = r.autoshipId ? autoships.find((x) => x.id === r.autoshipId) : null;
    if (a && a.status === "Payment failed" && r.level <= 2) alert({ category: "autoship", date: isoAt(addDays(today, -rng.int(1, 9)), 6, 20), title: "A subscription in your team needs attention", body: `${r.name}'s card was declined for their ${a.productName} autoship. No funds were taken. They may fall inactive without this order.`, orderNumber: null, personId: r.id, personName: r.name, amount: a.amount, contact: null });
  }
  alert({ category: "system", date: isoAt(addDays(today, -4), 9, 0), title: "Compensation plan v11.2 is now in effect", body: "Emerging Market qualifications (Active 40% and Active 70%) apply from this period. Read the summary in Resources.", orderNumber: null, personId: null, personName: null, amount: null, contact: null });
  alert({ category: "system", date: isoAt(addDays(today, -11), 7, 30), title: "Scheduled maintenance completed", body: "The back office was updated on Saturday morning. Volume totals and the genealogy report reflect all posted orders.", orderNumber: null, personId: null, personName: null, amount: null, contact: null });
  alerts.sort((a, b) => (a.date < b.date ? 1 : -1));

  // ───────────────────────── groups & segments ─────────────────────────
  const downline = reps.filter((r) => r.id !== me.id);
  const daysSince = (iso: string | null) => (iso ? daysBetween(parseISO(iso), today) : 9999);
  const groups: Group[] = [];
  const addGroup = (key: string, name: string, kind: Group["kind"], description: string, ids: string[], favorite = false) => groups.push({ id: "G" + groups.length, key, name, kind, description, memberIds: ids, favorite, createdDate: "2024-01-15" });
  const closeTo = (idx: number) => downline.filter((r) => r.active && r.paidAsRankIdx === idx - 1 && r.wklq >= RANKS[idx].wklq * 0.6).map((r) => r.id);
  for (let i = 2; i <= 8; i++) addGroup(`close-${RANKS[i].abbr.toLowerCase()}`, `Close to ${RANKS[i].name}`, "distributor", `Paid as ${RANKS[i - 1].name} with at least 60% of the ${RANKS[i].wklq.toLocaleString()} weak-leg QV ${RANKS[i].name} requires`, closeTo(i), i === 5);
  addGroup("entire-team", "Entire Team", "distributor", "Every distributor in your placement tree", downline.map((r) => r.id), true);
  addGroup("front-line", "Front Line", "distributor", "Distributors placed directly below you", downline.filter((r) => r.depth === 1).map((r) => r.id), true);
  addGroup("active", "Active Reps", "distributor", "140 PV-Q or more in the rolling 5-week qualification period", downline.filter((r) => r.active).map((r) => r.id), true);
  for (const rk of RANKS.slice(0, 9)) addGroup(`rank-${rk.abbr.toLowerCase()}`, rk.name, "distributor", `Currently paid as ${rk.name}`, downline.filter((r) => r.paidAsRankIdx === rk.idx && !r.cancelled).map((r) => r.id), rk.idx <= 1);
  addGroup("no-order-month", "Has not ordered this month", "distributor", "No personal order since the 1st", downline.filter((r) => !r.cancelled && (!r.lastOrderDate || r.lastOrderDate < toISODate(monthStart(today)))).map((r) => r.id), true);
  addGroup("inactive", "Inactive Reps", "distributor", "Below 140 PV-Q in the qualification period", downline.filter((r) => !r.active && !r.cancelled).map((r) => r.id), true);
  addGroup("no-sales-30", "No Sales in Last 30 Days", "distributor", "No personal or customer order in 30 days", downline.filter((r) => !r.cancelled && daysSince(r.lastOrderDate) > 30).map((r) => r.id), true);
  addGroup("pe", "Personally Enrolled", "distributor", "Distributors you sponsor directly", me.personallySponsoredIds, true);
  addGroup("pe-30", "Personally Enrolled in Past 30 Days", "distributor", "Sponsored by you in the last 30 days", me.personallySponsoredIds.filter((id) => daysSince(repById[id].joinDate) <= 30));
  addGroup("recruiters-30", "Recruited More Than 1 in Last 30 Days", "distributor", "Sponsored two or more distributors in 30 days", downline.filter((r) => r.personallySponsoredIds.filter((id) => daysSince(repById[id].joinDate) <= 30).length > 1).map((r) => r.id));
  addGroup("cancelled", "Cancelled", "distributor", "Lifetime rank Cancelled", downline.filter((r) => r.cancelled).map((r) => r.id));
  const myCust = me.customerIds.map((id) => custById[id]);
  addGroup("customers", "Customers", "customer", "All of your personally sponsored customers", myCust.map((c) => c.id), true);
  addGroup("cust-no-45", "Customers who have not purchased in last 45 days", "customer", "No order in 45 days", myCust.filter((c) => daysSince(c.lastOrderDate) > 45).map((c) => c.id), true);
  addGroup("cust-45", "Customers who have purchased in last 45 days", "customer", "Ordered in the last 45 days", myCust.filter((c) => daysSince(c.lastOrderDate) <= 45).map((c) => c.id));
  addGroup("cust-preferred", "Preferred Customers", "customer", "Customers on an autoship", myCust.filter((c) => c.type === "Preferred").map((c) => c.id), true);
  addGroup("cust-retail", "Not Preferred Customers", "customer", "Retail customers without an autoship", myCust.filter((c) => c.type === "Retail").map((c) => c.id));
  addGroup("cust-somaderm", "SomaDerm Gel Customers", "customer", "Customers who buy SomaDerm® Gel", myCust.filter((c) => c.favoriteSku === "10100").map((c) => c.id));
  addGroup("cust-rose-cole", "Rose & Cole Customers", "customer", "Customers who buy Rose & Cole skincare", myCust.filter((c) => PRODUCT_BY_SKU[c.favoriteSku].family === "Rose & Cole").map((c) => c.id));
  addGroup("p-follow-up", "Follow up next week", "personal", "Hand-picked list — no rules", [...me.personallySponsoredIds.slice(0, 3), ...myCust.slice(0, 2).map((c) => c.id)], true);
  addGroup("p-launch", "Launch call attendees", "personal", "Hand-picked list — no rules", me.personallySponsoredIds.slice(2, 9));

  const segments: Segment[] = [];
  const addSeg = (name: string, kind: Segment["kind"], description: string, rules: SegmentRule[], ids: string[], attention: string | null = null, channel: Segment["channel"] = "Email") => {
    const repIds = ids.filter((i) => i.startsWith("D")), custIds = ids.filter((i) => i.startsWith("C"));
    const volumeAtStake = Math.round(repIds.reduce((a, id) => a + repById[id].pvq, 0) + custIds.reduce((a, id) => a + (custById[id].autoshipId ? PRODUCT_BY_SKU[custById[id].favoriteSku].qv : 0), 0));
    const ltv = round2(repIds.reduce((a, id) => a + repById[id].lifetimeSpend, 0) + custIds.reduce((a, id) => a + custById[id].lifetimeSpend, 0));
    segments.push({ id: "S" + segments.length, name, kind, description, rules, memberIds: ids, volumeAtStake, lifetimeValue: ltv, attention, channel, lastMessaged: rng.chance(0.6) ? toISODate(addDays(today, -rng.int(2, 60))) : null });
  };
  type SegmentRule = Segment["rules"][number];
  const activeDownline = downline.filter((r) => !r.cancelled);
  addSeg("Entire organization", "people", "Everyone in your downline and every customer you sponsor", [{ label: "Distributors", field: "type" }, { label: "Customers", field: "type" }], [...activeDownline.map((r) => r.id), ...myCust.map((c) => c.id)]);
  addSeg("All customers", "customers", "Every personally sponsored customer", [{ label: "Customers", field: "type" }], myCust.map((c) => c.id));
  addSeg("At risk of going inactive", "distributors", "Active today but under 140 PV in the current week with no autoship coming", [{ label: "Below 140 PV this week", field: "pvc" }, { label: "No active subscription", field: "autoship" }], activeDownline.filter((r) => r.active && r.pvc < 140 && !(r.autoshipId && autoships.find((a) => a.id === r.autoshipId)?.status === "Active")).map((r) => r.id), "Volume at stake if they fall inactive", "SMS");
  addSeg("Close to their next rank", "distributors", "Within 20% of the weak-leg volume their next rank requires", [{ label: "Within 20% of next rank", field: "wklq" }], activeDownline.filter((r) => r.active && r.paidAsRankIdx < 8 && r.wklq >= RANKS[r.paidAsRankIdx + 1].wklq * 0.8 && r.wklq < RANKS[r.paidAsRankIdx + 1].wklq).map((r) => r.id), "A nudge this week could land a promotion");
  for (let i = 3; i <= 8; i++) addSeg(`Close to ${RANKS[i].name}`, "distributors", `Paid as ${RANKS[i - 1].name}, within reach of ${RANKS[i].name}`, [{ label: `Rank is ${RANKS[i - 1].name}`, field: "rank" }, { label: "Within 20% of next rank", field: "wklq" }], closeTo(i));
  addSeg("Coach or above", "distributors", "Leaders paid as Coach or higher", [{ label: "Coach or above", field: "rank" }], activeDownline.filter((r) => r.paidAsRankIdx >= 5).map((r) => r.id));
  addSeg("Dormant 90+ days", "people", "No order in 90 days", [{ label: "No order in 90 days", field: "lastOrder" }], [...activeDownline.filter((r) => daysSince(r.lastOrderDate) > 90).map((r) => r.id), ...myCust.filter((c) => daysSince(c.lastOrderDate) > 90).map((c) => c.id)], "Lifetime value going quiet");
  addSeg("First order this month", "people", "Placed their first order since the 1st", [{ label: "First order in last 30 days", field: "firstOrder" }], [...activeDownline.filter((r) => r.orderCount <= 2 && daysSince(r.joinDate) <= 30).map((r) => r.id), ...myCust.filter((c) => daysSince(c.joinDate) <= 30).map((c) => c.id)], null, "In-app");
  addSeg("High lifetime value", "customers", "Customers who have spent more than $500 with you", [{ label: "Lifetime over $500", field: "ltv" }], myCust.filter((c) => c.lifetimeSpend > 500).map((c) => c.id));
  addSeg("Loyal but never referred", "customers", "Three or more orders and nobody referred yet", [{ label: "Three or more orders", field: "orders" }, { label: "Never referred anyone", field: "referrals" }], myCust.filter((c) => c.orderCount >= 3 && c.referredIds.length === 0).map((c) => c.id), "Ask for a referral");
  addSeg("Advocates — already referring", "customers", "Customers who have referred someone", [{ label: "Has referred someone", field: "referrals" }], myCust.filter((c) => c.referredIds.length > 0).map((c) => c.id));
  addSeg("On a subscription", "people", "Anyone with an active autoship", [{ label: "On subscription", field: "autoship" }], [...activeDownline.filter((r) => r.autoshipId && autoships.find((a) => a.id === r.autoshipId)?.status === "Active").map((r) => r.id), ...myCust.filter((c) => c.autoshipId && autoships.find((a) => a.id === c.autoshipId)?.status === "Active").map((c) => c.id)]);
  addSeg("Follow up next week", "personal", "Hand-picked list — no rules", [{ label: "Hand-picked list — no rules", field: "manual" }], groups.find((g) => g.key === "p-follow-up")!.memberIds, null, "SMS");

  // ───────────────────────── recognition ─────────────────────────
  const recognition: Recognition = {
    rankAdvancements: downline.filter((r) => r.paidAsRankIdx > r.prevPaidAsRankIdx && r.paidAsRankIdx >= 1).sort((a, b) => b.paidAsRankIdx - a.paidAsRankIdx).slice(0, 12).map((r) => ({ repId: r.id, name: r.name, fromRankIdx: r.prevPaidAsRankIdx, toRankIdx: r.paidAsRankIdx, date: weekly[1].end })),
    closeToNextRank: downline.filter((r) => r.active && r.paidAsRankIdx < 8 && r.wklq > 0).map((r) => { const need = RANKS[r.paidAsRankIdx + 1].wklq || 2500; return { repId: r.id, name: r.name, rankIdx: r.paidAsRankIdx, nextRankIdx: r.paidAsRankIdx + 1, pct: Math.min(0.99, r.wklq / need), wklq: r.wklq, need }; }).filter((x) => x.pct >= 0.6).sort((a, b) => b.pct - a.pct).slice(0, 10),
    firstChecks: downline.filter((r) => r.firstCheckDate && daysSince(r.firstCheckDate) <= 35).map((r) => ({ repId: r.id, name: r.name, amount: weeklyPayoutByRep[r.id].find((p) => p >= MIN_CHECK) ?? 0, date: r.firstCheckDate! })).slice(0, 8),
    personalHighs: downline.filter((r) => { const p = weeklyPayoutByRep[r.id]; const last = p[p.length - 2] ?? 0; return last > 0 && last >= Math.max(...p.slice(0, -2), 0) && last > 40; }).map((r) => { const p = weeklyPayoutByRep[r.id]; return { repId: r.id, name: r.name, amount: p[p.length - 2], previous: Math.max(...p.slice(0, -2), 0), date: weekly[1].end }; }).sort((a, b) => b.amount - a.amount).slice(0, 8),
    topSellers: downline.map((r) => { const os = ownAndCustomerOrders(r).filter((o) => counts(o) && daysSince(o.date) <= 30); return { repId: r.id, name: r.name, volume: os.reduce((a, o) => a + o.qv, 0), orders: os.length }; }).sort((a, b) => b.volume - a.volume).slice(0, 10),
    topEnrollers: downline.map((r) => ({ repId: r.id, name: r.name, customers: r.customerIds.filter((id) => daysSince(custById[id].joinDate) <= 30).length, distributors: r.personallySponsoredIds.filter((id) => daysSince(repById[id].joinDate) <= 30).length })).filter((x) => x.customers + x.distributors > 0).sort((a, b) => b.customers + b.distributors - a.customers - a.distributors).slice(0, 10),
    firstCustomer: downline.filter((r) => r.customerIds.length === 1 && daysSince(custById[r.customerIds[0]].joinDate) <= 30).map((r) => ({ repId: r.id, name: r.name, customerName: custById[r.customerIds[0]].name, date: custById[r.customerIds[0]].joinDate })).slice(0, 6),
    firstDistributor: downline.filter((r) => r.personallySponsoredIds.length === 1 && daysSince(repById[r.personallySponsoredIds[0]].joinDate) <= 30).map((r) => ({ repId: r.id, name: r.name, recruitName: repById[r.personallySponsoredIds[0]].name, date: repById[r.personallySponsoredIds[0]].joinDate })).slice(0, 6),
  };

  return { generatedAt: new Date().toISOString(), today: todayISO, meId: me.id, reps, customers, orders, autoships, weekly, monthly, details, volumes, alerts, groups, segments, recognition, teamByRep, rankHistoryByRep };
}

function fmtMDY(d: Date) { return `${String(d.getUTCMonth() + 1).padStart(2, "0")}/${String(d.getUTCDate()).padStart(2, "0")}/${d.getUTCFullYear()}`; }
