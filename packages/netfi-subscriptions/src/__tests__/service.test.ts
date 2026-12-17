import { afterEach, describe, expect, it, vi } from "vitest";
import { BffError } from "@kwikit/bff-core";
import { createGenealogy, type DownlineSourceRow } from "@kwikit/bydesign-client/genealogy";
import { scopeConfig, scopeFor } from "@kwikit/rep-scope";
import {
  SUBSCRIPTION_FIXTURE,
  countByStatus,
  createMockSubscriptionSource,
  createSubscriptionsService,
  normalizeSubscription,
  unavailableSubscriptionSource,
  type SubscriptionSource,
} from "..";

const TREE: Record<string, DownlineSourceRow[]> = {
  A: [
    { RepDID: "A", RepName: "Rep, A" },
    { RepDID: "B1", RepName: "One, B", ParentRepDID: "A" },
    { RepDID: "B2", RepName: "Two, B", ParentRepDID: "A" },
    { RepDID: "B3", RepName: "Three, B", ParentRepDID: "B1" },
  ],
  C: [{ RepDID: "C1", RepName: "One, C", ParentRepDID: "C" }],
};

function scopeOf(repDid: string, env: Record<string, string | undefined> = {}, fail = false) {
  const genealogy = createGenealogy({
    source: async (rep) => {
      if (fail) throw new Error("ByDesign down");
      return TREE[rep] ?? [];
    },
  });
  return scopeFor(repDid, { genealogy, config: scopeConfig(env) });
}

const mock = () => createMockSubscriptionSource({ records: SUBSCRIPTION_FIXTURE });

afterEach(() => vi.restoreAllMocks());

function logs() {
  const spy = vi.spyOn(console, "log").mockImplementation(() => {});
  return () => spy.mock.calls.map((c) => String(c[0])).join("\n");
}

describe("mine", () => {
  it("returns only the rep's own subscriptions, not their customers'", async () => {
    const rows = await createSubscriptionsService({ source: mock() }).mine(scopeOf("A"));
    expect(rows.map((r) => r.id)).toEqual(["sub-a-1"]);
  });

  it("asks the source for the rep only", async () => {
    const source = mock();
    const spy = vi.spyOn(source, "listForReps");
    await createSubscriptionsService({ source }).mine(scopeOf("B3"));
    expect(spy).toHaveBeenCalledWith(["B3"]);
  });
});

describe("team", () => {
  it("covers self, their customers and the whole downline under the default tree rule", async () => {
    const rows = await createSubscriptionsService({ source: mock() }).team(scopeOf("A"));
    expect(rows.map((r) => r.id).sort()).toEqual(["sub-a-1", "sub-a-cust-1", "sub-b1-1", "sub-b2-1", "sub-b3-1", "sub-b3-2"]);
    expect(rows.some((r) => r.repDid === "C1")).toBe(false);
  });

  it("follows REP_SCOPE_TREE_RULE=direct and includeSelf=false", async () => {
    const rows = await createSubscriptionsService({ source: mock() }).team(scopeOf("A", { REP_SCOPE_TREE_RULE: "direct" }), { includeSelf: false });
    expect(rows.map((r) => r.id).sort()).toEqual(["sub-b1-1", "sub-b2-1"]);
  });

  it("filters out rows the source returns for reps outside the scope, and logs the count", async () => {
    process.env.LOG_LEVEL = "info";
    const read = logs();
    const leaky: SubscriptionSource = { ...mock(), listForReps: async () => (await mock().listForReps(["A", "C1"])) };
    const rows = await createSubscriptionsService({ source: leaky }).team(scopeOf("B1"));
    expect(rows).toEqual([]);
    expect(read()).toContain('"outOfScope":3');
    process.env.LOG_LEVEL = "error";
  });

  it("throws when the downline can't load, instead of returning only the rep's own", async () => {
    await expect(createSubscriptionsService({ source: mock() }).team(scopeOf("A", {}, true))).rejects.toThrow();
  });

  it("passes source failures through as BffError and never returns empty", async () => {
    const down: SubscriptionSource = { ...mock(), listForReps: async () => { throw new BffError("UPSTREAM_UNAVAILABLE"); } };
    await expect(createSubscriptionsService({ source: down }).team(scopeOf("A"))).rejects.toMatchObject({ code: "UPSTREAM_UNAVAILABLE" });
    const crash: SubscriptionSource = { ...mock(), listForReps: async () => { throw new Error("customer cust-9 secret"); } };
    await expect(createSubscriptionsService({ source: crash }).team(scopeOf("A"))).rejects.toMatchObject({ code: "INTERNAL" });
  });
});

describe("get", () => {
  it("returns an in-scope subscription, including a downline customer's", async () => {
    const service = createSubscriptionsService({ source: mock() });
    expect((await service.get(scopeOf("A"), " sub-b3-1 ")).owner).toEqual({ type: "customer", id: "cust-3", name: null });
    expect((await service.get(scopeOf("B3"), "sub-b3-2")).id).toBe("sub-b3-2");
  });

  it("refuses out-of-scope (403), upline (403), unknown (404) and blank (400)", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const service = createSubscriptionsService({ source: mock() });
    await expect(service.get(scopeOf("A"), "sub-c1-1")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(service.get(scopeOf("B1"), "sub-a-1")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(service.get(scopeOf("A"), "nope")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(service.get(scopeOf("A"), "  ")).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});

describe("status and defaults", () => {
  it("defaults to the unavailable source: not live, and reads say NOT_CONFIGURED", async () => {
    const service = createSubscriptionsService();
    expect(service.status()).toEqual({ source: "none", live: false, actions: false });
    await expect(service.mine(scopeOf("A"))).rejects.toMatchObject({ code: "NOT_CONFIGURED" });
    await expect(unavailableSubscriptionSource.get("x")).rejects.toMatchObject({ code: "NOT_CONFIGURED" });
  });

  it("the mock is not live unless asked, and hands out copies", async () => {
    expect(createSubscriptionsService({ source: mock() }).status()).toEqual({ source: "mock", live: false, actions: false });
    const demo = createMockSubscriptionSource({ records: SUBSCRIPTION_FIXTURE, live: true, name: "demo" });
    expect(demo.live).toBe(true);
    const first = (await demo.get("sub-a-1"))!;
    first.status = "cancelled";
    expect((await demo.get("sub-a-1"))!.status).toBe("active");
  });

  it("countByStatus has every status", () => {
    const rows = SUBSCRIPTION_FIXTURE.map((r) => normalizeSubscription(r, { source: "t" })).filter((r) => r !== null);
    expect(countByStatus(rows)).toEqual({ active: 3, paused: 1, payment_failed: 1, cancelled: 1, unknown: 1 });
    expect(countByStatus([])).toEqual({ active: 0, paused: 0, payment_failed: 0, cancelled: 0, unknown: 0 });
  });
});
