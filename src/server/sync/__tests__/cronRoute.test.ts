// GET /api/cron/sync, end to end through the app's wiring (env config, Drizzle store, shared-state lock),
// with the database swapped for an in-process Postgres and ByDesign for a fake client.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { shopifyOrders } from "@kwikit/shopify-orders-intake/drizzle";
import { newuActiveSubscriptions, newuBinaryLegs, newuSubscriptionOrders } from "@/server/sync/schema";
import { syncCommissions, syncDownline, syncDrift, syncOrderLinks, syncPeriods, syncRanks, syncReps, syncRuns, syncVolumes } from "@kwikit/sync-core/drizzle";

const database = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock("@/server/db", () => ({ db: () => database.current }));

const calls = vi.hoisted(() => [] as string[]);
// Set to hold ByDesign mid-run (to test the lock).
const gate = vi.hoisted(() => ({ wait: undefined as Promise<void> | undefined }));
vi.mock("@/server/bff/bydesign/client", () => {
  const TREE: Record<string, { RepDID: string; RepName: string }[]> = {
    "1000": [{ RepDID: "1000", RepName: "Root, R" }, { RepDID: "2001", RepName: "One, A" }, { RepDID: "2002", RepName: "Two, B" }],
  };
  const client = {
    async get(path: string, { params }: { params: { repDID: string } }) {
      calls.push(`${path}:${params.repDID}`);
      if (path.endsWith("DownlineLookup")) return { IsSuccessful: true, Result: TREE[params.repDID] ?? [] };
      if (path.endsWith("DrillDown")) return { RankTypeID: 5, RankName: "Associate", Representatives: (params as Record<string, string>).rankTypeID === "5" ? [{ RepDID: "2001", BinaryLeg: "L", Email: "x@example.com" }, { RepDID: "2002", BinaryLeg: "R" }] : [] };
      if (path.endsWith("SubscriptionOrders")) return { RepDID: params.repDID, Orders: params.repDID === "2001" ? [{ OrderID: 7001, OrderDate: "2026-12-13T00:00:00", OrderQV: 1680, OrderCV: 1500 }] : [] };
      if (path.endsWith("ActiveSubscriptions")) return params.repDID === "1000"
        ? { TotalActiveSubscriptions: 1, TotalUniqueActiveMembers: 1, TotalQV: 1680, TotalCV: 1500, TreeType: "Binary", Representatives: [{ RepDID: "2001", RepName: "One, A", ActiveSubscriptionCount: 1, TotalQV: 1680, TotalCV: 1500, BinaryLeg: "Left" }] }
        : { TotalActiveSubscriptions: 0, TotalUniqueActiveMembers: 0, TotalQV: 0, TotalCV: 0, TreeType: "Binary", Representatives: [] };
      if (path.endsWith("RankSummary")) return { CurrentPeriodRank: "Gold", CurrentPeriodDescription: "11/28/2026 - 12/04/2026", LastPeriodRank: "", LastCommittedRank: "", HighestRank: "", LastPeriodDescription: "", LastCommittedPeriodDescription: "" };
      throw new Error(`unexpected ${path}`);
    },
    async getRepInfo(repDid: string) { calls.push(`info:${repDid}`); return { RepDID: repDid, FirstName: "F", LastName: "L", Email: null, BillCountry: "US", SponsorRepDID: "1000", UplineRepDID: "1000", RankTypeID: 10, RepStatusTypeID: 1, RepStatusType: "Active", RepTypeID: 1, JoinDate: "2026-01-01T00:00:00" }; },
    async getVolumeReport(repDid: string) { calls.push(`volume:${repDid}`); await gate.wait; return [{ volumeTypeId: 1, description: "Weekly", planType: "Weekly", periodStart: "2026-11-28T00:00:00", periodEnd: "2026-12-04T00:00:00", volumes: [{ column: "Volume1", label: "CV", value: 123.45 }] }]; },
    async getCommissions(repDid: string) { calls.push(`commissions:${repDid}`); return { bonusRuns: [{ bonusRunId: 812, description: "Week", periodStart: null, periodEnd: null, paidDate: null, checkNumber: null, status: "Paid", amount: 10.5, totalEarned: null, currencyCode: "USD", isOfficial: true, isProjected: false }], bonusTypes: [] }; },
    async getIntegrationReferences({ referenceId }: { referenceId: string }) { calls.push(`ref:${referenceId}`); return referenceId === "5001" ? [{ id: 1, orderId: 900, referenceId: "5001" }] : []; },
  };
  return { byDesignClient: () => client };
});

const SECRET = "cron-secret-0123456789";
let GET: (req: Request) => Promise<Response>;

function call(query = "", auth = `Bearer ${SECRET}`) {
  return GET(new Request(`http://localhost/api/cron/sync${query}`, { headers: auth ? { Authorization: auth } : {} }));
}

beforeAll(async () => {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { pushSchema } = await import("drizzle-kit/api");
  const db = drizzle(new PGlite());
  const log = console.log;
  console.log = () => {};
  try {
    await (await pushSchema({ shopifyOrders, newuBinaryLegs, newuSubscriptionOrders, newuActiveSubscriptions, syncRuns, syncReps, syncDownline, syncPeriods, syncVolumes, syncRanks, syncCommissions, syncOrderLinks, syncDrift }, db as never)).apply();
    await db.insert(shopifyOrders).values([5001, 5002].map((id) => ({
      shopDomain: "a.myshopify.com", shopifyOrderId: String(id), name: `#${id}`, status: "paid", currency: "USD", totalPrice: "10", totalRefunded: "0",
      refunds: [], tags: [], noteAttributes: [], lineItems: [], metafields: {}, repDid: "2001", raw: {} as never,
      shopCreatedAt: new Date(), shopUpdatedAt: new Date(),
    })));
  } finally {
    console.log = log;
  }
  database.current = db;
  ({ GET } = await import("@/app/api/cron/sync/route"));
});

beforeEach(() => {
  calls.length = 0;
  vi.unstubAllEnvs();
  for (const [name, value] of Object.entries({
    CRON_SECRET: SECRET, SYNC_ROOT_REP_DID: "1000", REDIS_URL: "", VERCEL: "", NODE_ENV: "test", SYNC_NIGHTLY_AT: "always", SYNC_DELTA: "", SYNC_ALERT_WEBHOOK_URL: "", BYDESIGN_ORDER_REFERENCE: "", SYNC_BYDESIGN_RATE_LIMIT: "1000",
  })) vi.stubEnv(name, value);
});
afterAll(() => vi.unstubAllEnvs());

const db = () => database.current as { select: () => { from: (t: unknown) => Promise<Record<string, unknown>[]> } };

describe("GET /api/cron/sync", () => {
  it.each([
    ["no Authorization", ""],
    ["a wrong secret", "Bearer not-the-secret-at-all"],
    ["the secret without Bearer", SECRET],
  ])("answers 401 to %s and does no work", async (_case, auth) => {
    const res = await call("", auth);
    expect(res.status).toBe(401);
    expect(calls).toEqual([]);
  });

  it("answers 401 to everyone when CRON_SECRET is unset", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await call("", "Bearer ")).status).toBe(401);
  });

  it("is 503 NOT_CONFIGURED without SYNC_ROOT_REP_DID (no default root)", async () => {
    vi.stubEnv("SYNC_ROOT_REP_DID", "");
    const res = await call();
    expect(res.status).toBe(503);
    expect(calls).toEqual([]);
  });

  it("is 503 when deployed without Redis (the lock must be shared)", async () => {
    vi.stubEnv("VERCEL", "1");
    expect((await call()).status).toBe(503);
    expect(calls).toEqual([]);
  });

  it("is 503 on an invalid setting, not a run at the wrong rate", async () => {
    vi.stubEnv("SYNC_BYDESIGN_RATE_LIMIT", "lots");
    expect((await call()).status).toBe(503);
  });

  it("runs the nightly and reconciliation, writing ByDesign's values", async () => {
    const res = await call();
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body).toMatchObject({ ok: true, mode: "full", status: "ok" });
    expect(body.runs.map((r: { job: string }) => r.job)).toEqual(["genealogy", "reps", "binary_legs", "subscription_orders", "active_subscriptions", "volumes", "commissions", "ranks", "order_links", "reconcile"]);

    const volumes = await db().select().from(syncVolumes);
    expect(volumes.map((v) => [v.repDid, v.value]).sort()).toEqual([["1000", "123.45"], ["2001", "123.45"], ["2002", "123.45"]]);
    const links = await db().select().from(syncOrderLinks);
    expect(links.map((l) => [l.shopifyOrderId, l.status, l.bydesignOrderId]).sort()).toEqual([["5001", "linked", "900"], ["5002", "not_found", null]]);
    const ranks = await db().select().from(syncRanks);
    expect(ranks[0]).toMatchObject({ periodKey: "rank:11/28/2026 - 12/04/2026", rank: "Gold" });
    expect(await db().select().from(syncDrift)).toEqual([]);
    const legs = await db().select().from(newuBinaryLegs);
    expect(legs.map((l) => [l.repDid, l.binaryLeg]).sort()).toEqual([["2001", "L"], ["2002", "R"]]);
    const subOrders = await db().select().from(newuSubscriptionOrders);
    expect(subOrders.map((o) => [o.orderId, o.repDid, o.orderDate, o.qv, o.cv])).toEqual([["7001", "2001", "2026-12-13T00:00:00", 1680, 1500]]);
    const active = await db().select().from(newuActiveSubscriptions);
    expect(active.map((a) => [a.repDid, a.totalActiveSubscriptions, a.totalQV, (a.representatives as { repDid: string }[]).map((r) => r.repDid)]).sort()).toEqual([
      ["1000", 1, 1680, ["2001"]], ["2001", 0, 0, []], ["2002", 0, 0, []],
    ]);
  });

  it("refuses a second run while one holds the lock", async () => {
    let release!: () => void;
    gate.wait = new Promise((resolve) => { release = resolve; });
    const first = call();
    await vi.waitFor(() => expect(calls.some((c) => c.startsWith("volume:"))).toBe(true));
    const second = await (await call()).json();
    expect(second).toMatchObject({ status: "refused", runs: [] });
    release();
    gate.wait = undefined;
    expect((await (await first).json()).status).toBe("ok");
  });

  it("outside SYNC_NIGHTLY_AT's hour, skips (or runs the delta with SYNC_DELTA=1)", async () => {
    const now = new Date();
    const other = `${String((now.getUTCHours() + 6) % 24).padStart(2, "0")}:00`;
    vi.stubEnv("SYNC_NIGHTLY_AT", other);
    vi.stubEnv("SYNC_TIMEZONE", "UTC");
    expect(await (await call()).json()).toEqual({ ok: true, status: "skipped", reason: "outside_nightly_window" });
    vi.stubEnv("SYNC_DELTA", "1");
    const body = await (await call()).json();
    expect(body).toMatchObject({ mode: "delta" });
    expect(body.runs.map((r: { job: string }) => r.job)).toEqual(["volumes", "order_links"]);
  });

  it("?mode=full runs the nightly now, even outside SYNC_NIGHTLY_AT's hour (manual run)", async () => {
    const now = new Date();
    vi.stubEnv("SYNC_NIGHTLY_AT", `${String((now.getUTCHours() + 6) % 24).padStart(2, "0")}:00`);
    vi.stubEnv("SYNC_TIMEZONE", "UTC");
    const body = await (await call("?mode=full")).json();
    expect(body).toMatchObject({ mode: "full", status: "ok" });
    expect(body.runs.map((r: { job: string }) => r.job)).toContain("reconcile");
  });

  it("rejects an unknown mode", async () => {
    expect((await call("?mode=everything")).status).toBe(400);
  });
});
