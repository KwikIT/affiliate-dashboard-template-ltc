import { describe, expect, it } from "vitest";
import type { ByDesignClient } from "@kwikit/bydesign-client";
import { scopeConfig, scopeFor } from "@kwikit/rep-scope";
import { loadSubscriptionOrders, loadTeamSubscriptions, resolveWindow } from "../loaders/bydesignSubscriptions";

// Shapes as the NEWU sandbox answered on 2026-12-14 (scripts/bydesign-f7-detail.mts), values made up.
const RESPONSES: Record<string, Record<string, unknown>> = {
  "SubscriptionOrders 3000": {
    RepDID: 3000, RepName: "Rep, Three",
    Orders: [
      { OrderID: 5521517, OrderDate: "2026-12-13T00:00:00", OrderQV: 1680, OrderCV: 1500 },
      { OrderID: 5521518, OrderDate: "2026-12-13T00:00:00", OrderQV: "1680", OrderCV: null },
      { OrderDate: "2026-12-13T00:00:00" },
    ],
  },
  "ActiveSubscriptions 2000": {
    TotalActiveSubscriptions: 2, TotalUniqueActiveMembers: 1, TotalQV: 3360, TotalCV: 3000,
    StartDate: "2026-09-15T00:00:00", EndDate: "2026-12-15T00:00:00", TreeType: "Binary",
    Representatives: [
      { RepDID: "3000", RepName: "Rep, Three", LastOrderDate: "2026-12-13T00:00:00", ActiveSubscriptionCount: 2, TotalQV: 3360, TotalCV: 3000, BillCountry: "MY", BinaryLeg: "Left" },
    ],
  },
};

const ME = "2000";
const scope = () => scopeFor(ME, { genealogy: { loadDownline: async () => [{ repDid: "3000", firstName: null, lastName: null, parentRepDid: ME, email: null }] }, config: scopeConfig({}) });
const TODAY = new Date("2026-12-14T10:00:00Z");

function fakeClient(calls: string[]): ByDesignClient {
  return {
    get: async (path: string, { params }: { params: Record<string, string> }) => {
      const name = path.split("/").pop();
      calls.push(`${name} ${params.repDID} ${params.startDate}..${params.endDate}`);
      return RESPONSES[`${name} ${params.repDID}`] ?? { Orders: [], Representatives: [] };
    },
  } as unknown as ByDesignClient;
}

describe("subscriptions (F7 phase A, ByDesign)", () => {
  it("lists a downline member's autoship orders as ByDesign sent them (no sums, missing values null)", async () => {
    const calls: string[] = [];
    const page = await loadSubscriptionOrders({ bd: fakeClient(calls), scope: scope(), today: TODAY }, { repDid: "3000" });
    expect(calls).toEqual(["SubscriptionOrders 3000 2026-09-15..2026-12-15"]);
    expect(page).toEqual({
      repDid: "3000",
      window: { startDate: "2026-09-15", endDate: "2026-12-15" },
      orders: [
        { orderId: "5521517", orderDate: "2026-12-13T00:00:00", qv: 1680, cv: 1500 },
        { orderId: "5521518", orderDate: "2026-12-13T00:00:00", qv: 1680, cv: null },
      ],
    });
  });

  it("defaults to the signed-in rep, and copies ByDesign's team totals and rows", async () => {
    const calls: string[] = [];
    const team = await loadTeamSubscriptions({ bd: fakeClient(calls), scope: scope(), today: TODAY }, { startDate: "2026-01-01", endDate: "2026-12-31" });
    expect(calls).toEqual(["ActiveSubscriptions 2000 2026-01-01..2026-12-31"]);
    expect(team).toMatchObject({ repDid: "2000", totalActiveSubscriptions: 2, totalUniqueActiveMembers: 1, totalQV: 3360, totalCV: 3000, treeType: "Binary" });
    expect(team.representatives).toEqual([
      { repDid: "3000", repName: "Rep, Three", lastOrderDate: "2026-12-13T00:00:00", activeSubscriptionCount: 2, totalQV: 3360, totalCV: 3000, billCountry: "MY", binaryLeg: "Left" },
    ]);
  });

  it("refuses a rep outside the downline before calling ByDesign", async () => {
    const calls: string[] = [];
    await expect(loadSubscriptionOrders({ bd: fakeClient(calls), scope: scope() }, { repDid: "9999" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(loadTeamSubscriptions({ bd: fakeClient(calls), scope: scope() }, { repDid: "9999" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(calls).toEqual([]);
  });

  it("rejects bad or too long windows", () => {
    expect(() => resolveWindow({ startDate: "14/12/2026" })).toThrow();
    expect(() => resolveWindow({ startDate: "2026-12-10", endDate: "2026-12-01" })).toThrow();
    expect(() => resolveWindow({ startDate: "2020-01-01", endDate: "2026-12-01" })).toThrow();
    expect(resolveWindow({}, TODAY)).toEqual({ startDate: "2026-09-15", endDate: "2026-12-15" });
  });
});
