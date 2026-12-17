// Team orders: only the downline's orders (never the rep's own or an outsider's), newest first, paged,
// amounts and currency exactly as stored (no totals, no conversion).
import { beforeAll, describe, expect, it } from "vitest";
import { scopeConfig, scopeFor } from "@kwikit/rep-scope";
import { shopifyOrders } from "@kwikit/shopify-orders-intake/drizzle";
import { loadTeamOrders } from "../loaders/teamOrders";

const ME = "1000";
const DOWNLINE = [{ repDid: "2000", firstName: "Ana", lastName: "K", parentRepDid: ME, email: null }, { repDid: "3000", firstName: null, lastName: null, parentRepDid: "2000", email: null }];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let db: any;

const scope = (members = DOWNLINE) => scopeFor(ME, { genealogy: { loadDownline: async () => members }, config: scopeConfig({}) });

function order(n: number, repDid: string | null, opts: { shop?: string; currency?: string; at?: string } = {}) {
  return {
    shopDomain: opts.shop ?? "brand-us.myshopify.com", shopifyOrderId: String(n), name: `#${n}`, status: "paid", financialStatus: "PAID",
    fulfillmentStatus: null, currency: opts.currency ?? "USD", totalPrice: "10.50", currentTotalPrice: "10.50", totalRefunded: "0",
    refunds: [], tags: [], noteAttributes: [], lineItems: [], metafields: {}, repDid, raw: {} as never,
    shopCreatedAt: new Date(opts.at ?? `2026-12-0${n % 9 || 1}T10:00:00Z`), shopUpdatedAt: new Date(),
  };
}

beforeAll(async () => {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { pushSchema } = await import("drizzle-kit/api");
  db = drizzle(new PGlite());
  const log = console.log;
  console.log = () => {};
  try {
    await (await pushSchema({ shopifyOrders }, db)).apply();
  } finally {
    console.log = log;
  }
  await db.insert(shopifyOrders).values([
    order(1, "2000", { at: "2026-12-01T10:00:00Z" }),
    order(2, "3000", { at: "2026-12-02T10:00:00Z", shop: "brand-my.myshopify.com", currency: "MYR" }),
    order(3, ME, { at: "2026-12-03T10:00:00Z" }),
    order(4, "9999", { at: "2026-12-04T10:00:00Z" }),
    order(5, null, { at: "2026-12-05T10:00:00Z" }),
    order(6, "2000", { at: "2026-12-06T10:00:00Z" }),
  ]);
});

describe("loadTeamOrders", () => {
  it("lists only the downline's orders, newest first, each in its own currency", async () => {
    const names = async () => new Map([["2000", "Ana K"], ["3000", ""]]);
    const page = await loadTeamOrders({ db, scope: scope(), names });
    expect(page.orders.map((o) => [o.name, o.repDid, o.currency, o.totalPrice])).toEqual([
      ["#6", "2000", "USD", "10.50"], ["#2", "3000", "MYR", "10.50"], ["#1", "2000", "USD", "10.50"],
    ]);
    expect(page.orders[0]).toMatchObject({ key: "brand-us.myshopify.com:6", repName: "Ana K", qv: null, cv: null });
    expect(page.orders[1].repName).toBeNull();
    expect(page.nextCursor).toBeNull();
    expect(page).not.toHaveProperty("total");
  });

  it("pages with a cursor", async () => {
    const first = await loadTeamOrders({ db, scope: scope() }, { limit: 2 });
    expect(first.orders.map((o) => o.name)).toEqual(["#6", "#2"]);
    const second = await loadTeamOrders({ db, scope: scope() }, { limit: 2, cursor: first.nextCursor });
    expect(second.orders.map((o) => o.name)).toEqual(["#1"]);
    expect(second.nextCursor).toBeNull();
    await expect(loadTeamOrders({ db, scope: scope() }, { cursor: "junk" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("filters by member and store; refuses a member outside the downline or the rep themself", async () => {
    expect((await loadTeamOrders({ db, scope: scope() }, { repDid: "3000" })).orders.map((o) => o.name)).toEqual(["#2"]);
    expect((await loadTeamOrders({ db, scope: scope() }, { shopDomain: "brand-us.myshopify.com" })).orders.map((o) => o.name)).toEqual(["#6", "#1"]);
    await expect(loadTeamOrders({ db, scope: scope() }, { repDid: "9999" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(loadTeamOrders({ db, scope: scope() }, { repDid: ME })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("returns nothing for a rep with no downline", async () => {
    expect((await loadTeamOrders({ db, scope: scope([]) })).orders).toEqual([]);
  });

  it("still lists orders when names can't be loaded", async () => {
    const page = await loadTeamOrders({ db, scope: scope(), names: async () => { throw new Error("down"); } });
    expect(page.orders[0].repName).toBeNull();
  });
});
