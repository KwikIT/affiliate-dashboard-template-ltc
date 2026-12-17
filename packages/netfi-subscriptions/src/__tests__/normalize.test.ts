import { describe, expect, it } from "vitest";
import {
  SUBSCRIPTION_FIXTURE,
  normalizeDate,
  normalizeDecimal,
  normalizeFrequency,
  normalizeStatus,
  normalizeSubscription,
  normalizeSubscriptions,
} from "..";

const opts = { source: "test" };

describe("normalizeSubscription (the documented shape)", () => {
  it("maps a full rep record exactly", () => {
    expect(normalizeSubscription(SUBSCRIPTION_FIXTURE[0], opts)).toEqual({
      id: "sub-a-1",
      source: "test",
      owner: { type: "rep", id: "A", name: "Rep A" },
      repDid: "A",
      status: "active",
      statusRaw: "Active",
      frequency: { unit: "month", every: 1 },
      createdOn: "2025-01-15",
      lastOrderOn: "2026-11-15",
      nextBillingOn: "2026-12-15",
      cancelledOn: null,
      successfulOrders: 23,
      currency: "USD",
      amount: "149.95",
      items: [{ sku: "10100", name: "Product One", quantity: 1, unitPrice: "149.95", qv: "150", cv: "120" }],
      market: "US",
      orderRefs: [{ system: "shopify", id: "1001" }],
    });
  });

  it("reads snake_case, a customer of the rep, a unit+count frequency and nested items", () => {
    const sub = normalizeSubscription(SUBSCRIPTION_FIXTURE[1], opts)!;
    expect(sub).toMatchObject({
      id: "sub-a-cust-1",
      owner: { type: "customer", id: "cust-9", name: "Customer Nine" },
      repDid: "A",
      status: "paused",
      statusRaw: "on_hold",
      frequency: { unit: "month", every: 2 },
      nextBillingOn: "2027-01-03",
      amount: "79",
      items: [{ sku: "10360", name: null, quantity: 2, unitPrice: null, qv: null, cv: null }],
    });
  });

  it("drops records it can't scope, and customer rows without an owner id", () => {
    expect(normalizeSubscription({ id: "x", status: "active" }, opts)).toBeNull();
    expect(normalizeSubscription({ repDid: "A" }, opts)).toBeNull();
    expect(normalizeSubscription({ id: "x", repDid: "A", ownerType: "customer" }, opts)).toBeNull();
    expect(normalizeSubscription({ id: "x", repDid: "not a rep did!" }, opts)).toBeNull();
    expect(normalizeSubscription("nope", opts)).toBeNull();
    expect(normalizeSubscription([{ id: "x", repDid: "A" }], opts)).toBeNull();
  });

  it("takes extra spellings from `fields` before the defaults", () => {
    const sub = normalizeSubscription({ autoship_no: "9", dist: "A", id: "ignored" }, { source: "x", fields: { id: ["autoship_no"], repDid: ["dist"] } });
    expect(sub).toMatchObject({ id: "9", repDid: "A", owner: { type: "rep", id: "A" } });
  });

  it("normalizes a wrapped list and counts dropped rows", () => {
    const { subscriptions, dropped } = normalizeSubscriptions({ data: { subscriptions: SUBSCRIPTION_FIXTURE } }, opts);
    expect(subscriptions.map((s) => s.id)).toEqual(["sub-a-1", "sub-a-cust-1", "sub-b1-1", "sub-b2-1", "sub-b3-1", "sub-b3-2", "sub-c1-1"]);
    expect(dropped).toBe(1);
    expect(normalizeSubscriptions(null, opts)).toEqual({ subscriptions: [], dropped: 0 });
  });
});

describe("field normalisers", () => {
  it("status: known words map, everything else is unknown (never active)", () => {
    expect(["Active", "ENABLED", "on-hold", "Payment Failed", "past_due", "Canceled", "inactive"].map(normalizeStatus)).toEqual([
      "active",
      "active",
      "paused",
      "payment_failed",
      "payment_failed",
      "cancelled",
      "cancelled",
    ]);
    expect(normalizeStatus("pending_review")).toBe("unknown");
    expect(normalizeStatus(1)).toBe("unknown");
    expect(normalizeStatus(undefined)).toBe("unknown");
  });

  it("frequency: names, phrases and unit pairs; null when unreadable", () => {
    expect(normalizeFrequency("Monthly")).toEqual({ unit: "month", every: 1 });
    expect(normalizeFrequency("Bimonthly")).toEqual({ unit: "month", every: 2 });
    expect(normalizeFrequency("bi-weekly")).toEqual({ unit: "week", every: 2 });
    expect(normalizeFrequency("every 4 weeks")).toEqual({ unit: "week", every: 4 });
    expect(normalizeFrequency("30 days")).toEqual({ unit: "day", every: 30 });
    expect(normalizeFrequency(undefined, "Month", "3")).toEqual({ unit: "month", every: 3 });
    expect(normalizeFrequency(undefined, "week")).toEqual({ unit: "week", every: 1 });
    expect(normalizeFrequency(undefined, "week", 0)).toBeNull();
    expect(normalizeFrequency("whenever")).toBeNull();
    expect(normalizeFrequency("every 0 months")).toBeNull();
    expect(normalizeFrequency(30)).toBeNull();
  });

  it("date: ISO date or date-time as written; impossible and locale dates give null", () => {
    expect(normalizeDate("2026-12-15")).toBe("2026-12-15");
    expect(normalizeDate("2026-12-15T23:30:00-08:00")).toBe("2026-12-15");
    expect(normalizeDate("2026-02-30")).toBeNull();
    expect(normalizeDate("03/04/2026")).toBeNull();
    expect(normalizeDate(new Date(Date.UTC(2026, 0, 2)))).toBe("2026-01-02");
    expect(normalizeDate(1767225600000)).toBeNull();
  });

  it("decimal: strings kept as given, numbers stringified, formatted amounts refused", () => {
    expect(normalizeDecimal("12.50")).toBe("12.50");
    expect(normalizeDecimal(79)).toBe("79");
    expect(normalizeDecimal("$1,200")).toBeNull();
    expect(normalizeDecimal(Number.NaN)).toBeNull();
  });
});
