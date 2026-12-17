import { afterEach, describe, expect, it } from "vitest";
import { json, startServer, type TestServer } from "@kwikit/bff-core/testing";
import { createByDesignClient, type ByDesignClientOptions } from "../client";
import { buildVolumeLabelMap } from "../volume";

let server: TestServer | undefined;
afterEach(async () => { await server?.close(); server = undefined; });

const client = (url: string, options: ByDesignClientOptions = {}) =>
  createByDesignClient({ market: "default", baseUrl: url, username: "u", password: "p" }, { cacheTtlMs: 0, sleep: async () => {}, ...options });

async function serve(body: unknown) {
  server = await startServer((_req, res) => json(res, 200, body));
  return server;
}

describe("getCommissions (api/Extranet/Commissions/Commissions)", () => {
  it("normalizes the NewULife sandbox shape (discovery, 29 Oct 2026)", async () => {
    const s = await serve({
      BonusRunCollection: [
        { BonusRunID: -2, Description: "07/25/2026 - 07/31/2026", Amount: 0, TotalEarned: 0, Period: "Jul 25 2026 - Jul 31 2026", DateCreated: "2026-07-31T01:56:06.367" },
        { BonusRunID: 1851, Description: "07/18/2026 - 07/24/2026", Amount: 12.5, TotalEarned: 40, Period: "Jul 18 2026 - Jul 24 2026", DateCreated: "2026-07-28T18:12:17.973" },
      ],
      BonusTypeCollection: [
        { BonusRunID: 1851, BonusPeriodID: 3, Description: "Team Bonus", FutureAmount: 0, CreditAmount: 0, Amount: 12.5, TotalEarned: 40 },
      ],
    });
    const result = await client(s.url).getCommissions("1939099", { localeId: 1 });
    expect(s.requests[0].url).toBe("/api/Extranet/Commissions/Commissions?repDID=1939099&localeID=1");
    expect(result.bonusRuns[1]).toEqual({
      bonusRunId: 1851, description: "07/18/2026 - 07/24/2026", periodStart: "2026-07-18", periodEnd: "2026-07-24",
      paidDate: null, checkNumber: null, status: null, amount: 12.5, totalEarned: 40, currencyCode: null,
      isOfficial: null, isProjected: null,
    });
    expect(result.bonusRuns[0]).toMatchObject({ bonusRunId: -2, periodStart: "2026-07-25", periodEnd: "2026-07-31" });
    expect(result.bonusTypes).toEqual([{ bonusRunId: 1851, description: "Team Bonus", amount: 12.5, totalEarned: 40, currencyCode: null }]);
  });

  it("still reads AVA's alternative field names and amounts sent as strings", async () => {
    const s = await serve({
      BonusRunCollection: [{ BonusRunID: 512, BonusRunDescription: "Week 12", PeriodStartDate: "2026-03-16", PeriodEndDate: "2026-03-22", Amount: "1,234.50", CurrencyTypeAbbreviation: "USD" }],
      BonusTypeCollection: [{ Description: "Lifetime", Amount: 10 }],
    });
    const result = await client(s.url).getCommissions("1939099");
    expect(result.bonusRuns[0]).toMatchObject({ bonusRunId: 512, description: "Week 12", periodStart: "2026-03-16", periodEnd: "2026-03-22", amount: 1234.5, currencyCode: "USD" });
    expect(result.bonusTypes[0]).toMatchObject({ bonusRunId: null, description: "Lifetime", amount: 10 });
  });

  it("returns empty lists for ByDesign's empty view model", async () => {
    const s = await serve({});
    expect(await client(s.url).getCommissions("1939099")).toEqual({ bonusRuns: [], bonusTypes: [] });
  });

  it("strips the configured currency symbols only", async () => {
    const body = { BonusRunCollection: [{ BonusRunID: 1, Amount: "HK$1,000" }] };
    let s = await serve(body);
    expect((await client(s.url).getCommissions("1939099")).bonusRuns[0].amount).toBe(0);
    await s.close();
    s = await serve(body);
    expect((await client(s.url, { currencySymbols: ["HK", "$"] }).getCommissions("1939099")).bonusRuns[0].amount).toBe(1000);
  });
});

describe("getBonusRuns (api/Commissions/GetBonusRuns)", () => {
  it("sends the dates and calendar and normalizes the NewULife sandbox shape", async () => {
    const s = await serve([{
      BonusRunID: 1851, BonusDescription: "07/18/2026 - 07/24/2026", PeriodDescriptionID: 2, IsOfficial: true, IsProjected: false,
      TotalEarningsCash: 1520.75, TotalEarningsCredits: 0, OtherPayoutTypes: 0,
    }]);
    const runs = await client(s.url).getBonusRuns("2026-07-01", "2026-07-31", { periodCalendar: "Weekly" });
    expect(s.requests[0].url).toBe("/api/Commissions/GetBonusRuns?startDate=2026-07-01&endDate=2026-07-31&periodCalendar=Weekly");
    expect(runs[0]).toMatchObject({
      bonusRunId: 1851, description: "07/18/2026 - 07/24/2026", periodStart: "2026-07-18", periodEnd: "2026-07-24",
      amount: 1520.75, isOfficial: true, isProjected: false,
    });
  });
});

describe("getEarningsByCommissionPeriod (api/Commissions/GetEarningsByCommissionPeriod)", () => {
  it("finds the statement fields wherever they are nested", async () => {
    const s = await serve({ Earnings: { Payment: { DatePaid: "2026-03-25", CheckNumber: 10045, PaymentStatus: "Paid" } }, Currency: { CurrencyTypeAbbreviation: "USD" } });
    const statement = await client(s.url).getEarningsByCommissionPeriod("1939099", { bonusRunId: 512 });
    expect(s.requests[0].url).toBe("/api/Commissions/GetEarningsByCommissionPeriod?repDID=1939099&bonusRunID=512");
    expect(statement).toEqual({ paidDate: "2026-03-25", checkNumber: "10045", status: "Paid", currencyCode: "USD" });
  });
});

describe("getRankProgress (api/Commissions/RankProgressRequirements)", () => {
  it("normalizes the documented sample and computes a missing requirement percentage", async () => {
    const s = await serve([{
      Rank: "Gold", RankTypeId: 5, ProgressPercentage: 60,
      Requirements: [
        { AgentDescription: "Personal volume", Value: 80, Required: 100, IsAchieved: false },
        { AgentDescription: "Active legs", Value: 2, Required: 2, IsAchieved: true },
      ],
    }]);
    const progress = await client(s.url).getRankProgress("1939099", { periodCalendar: "Monthly", period: "Current" });
    expect(s.requests[0].url).toBe("/api/Commissions/RankProgressRequirements?repDID=1939099&periodCalendar=Monthly&period=Current");
    expect(progress).toEqual([{
      rank: "Gold", rankTypeId: 5, progressPercentage: 60,
      requirements: [
        { description: "Personal volume", value: 80, required: 100, percentage: 80, isAchieved: false },
        { description: "Active legs", value: 2, required: 2, percentage: 100, isAchieved: true },
      ],
    }]);
  });
});

describe("volume report (api/commissions/volumeReport)", () => {
  it("normalizes the verified sandbox rows and applies column captions", async () => {
    const s = await serve([{
      VolumeTypeID: 1, GenealogyTypeID: 2, GenealogyTypeDescription: "Binary", PlanType: "Binary", Description: "Volume Week",
      OrderStartDate: "2026-03-16T00:00:00", OrderEndDate: "2026-03-22T00:00:00", Volumes: { PV: 120, LV: 0, RV: 340.5 },
    }]);
    const labels = buildVolumeLabelMap([{ ColumnName: "PV", CaptionExtranet: "Total PV" }, { ColumnName: "PV", CaptionExtranet: "Ignored" }]);
    const [entry] = await client(s.url).getVolumeReport("1939099", { labels });
    expect(s.requests[0].url).toBe("/api/commissions/volumeReport/1939099");
    expect(entry).toEqual({
      volumeTypeId: 1, description: "Volume Week", planType: "Binary",
      periodStart: "2026-03-16T00:00:00", periodEnd: "2026-03-22T00:00:00",
      volumes: [{ column: "PV", label: "Total PV", value: 120 }, { column: "LV", label: "LV", value: 0 }, { column: "RV", label: "RV", value: 340.5 }],
    });
  });

  it("reads legs and drops rows without a volume", async () => {
    const s = await serve([{ BCKey: 1, RepDID: "R1", Name: "Doe, Jane", LegVolume: 900 }, { RepDID: "R2", Name: "No volume" }]);
    const legs = await client(s.url).getVolumeByLeg("1939099", 1);
    expect(s.requests[0].url).toBe("/api/commissions/volumeReport/1939099/detailByLeg/1");
    expect(legs).toEqual([{ repDid: "R1", name: "Doe, Jane", legVolume: 900 }]);
  });

  it("rejects a volume type that isn't a whole number", async () => {
    const s = await serve([]);
    await expect(client(s.url).getVolumeByLeg("1939099", 1.5)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(s.requests).toHaveLength(0);
  });
});

describe("getAddresses (api/order/Address)", () => {
  it("reads the Addresses list for a rep", async () => {
    const s = await serve({
      Addresses: [{ ID: -2, Description: "Shipping", FirstName: "Test", LastName: "Rep", Street1: "1 Main St", City: "Provo", State: "UT", PostalCode: "84601", Country: "USA", IsDefaultProfile: 1 }],
      CountriesForCart: [], Settings: {},
    });
    const [address] = await client(s.url).getAddresses({ repDID: "1939099" });
    expect(s.requests[0].url).toBe("/api/order/Address?repDID=1939099");
    expect(address).toMatchObject({ id: -2, street1: "1 Main St", city: "Provo", country: "USA", isDefaultProfile: true, street2: null });
  });

  it("needs a rep or a customer", async () => {
    const s = await serve({});
    await expect(client(s.url).getAddresses({})).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});

describe("every wrapper validates the repDID before calling ByDesign", () => {
  it.each([
    ["getCommissions", (c: ReturnType<typeof client>) => c.getCommissions("../x")],
    ["getEarningsByCommissionPeriod", (c: ReturnType<typeof client>) => c.getEarningsByCommissionPeriod("../x")],
    ["getRankProgress", (c: ReturnType<typeof client>) => c.getRankProgress("../x")],
    ["getVolumeReport", (c: ReturnType<typeof client>) => c.getVolumeReport("../x")],
    ["getVolumeByLeg", (c: ReturnType<typeof client>) => c.getVolumeByLeg("../x", 1)],
    ["getAddresses", (c: ReturnType<typeof client>) => c.getAddresses({ repDID: "../x" })],
  ])("%s", async (_name, call) => {
    const s = await serve({});
    await expect(call(client(s.url))).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(s.requests).toHaveLength(0);
  });
});

describe("errors keep ByDesign's message for the logs", () => {
  it("a 401 on one endpoint says access was denied (the account lacks permission for it)", async () => {
    server = await startServer((_req, res) => json(res, 401, { Message: "Security access rights have been denied." }));
    await expect(client(server.url).getEarningsByCommissionPeriod("1939099")).rejects.toMatchObject({
      code: "UPSTREAM_DENIED", detail: "HTTP 401: Security access rights have been denied.",
    });
  });

  it("a 500 keeps the trace ID to report to ByDesign", async () => {
    const trace = "We have encountered an issue. Please use Trace ID ee411b3b-c680-4946-a4d6-007501d1ec1d when reporting this issue.";
    server = await startServer((_req, res) => json(res, 500, trace));
    const err = await client(server.url).getRankProgress("1939099").catch((e) => e);
    expect(err).toMatchObject({ code: "UPSTREAM_UNAVAILABLE" });
    expect(err.detail).toContain("ee411b3b-c680-4946-a4d6-007501d1ec1d");
    expect(server.requests).toHaveLength(3);
  });
});

describe("order and inventory endpoints (NewULife sandbox shapes, 3 Nov 2026)", () => {
  it("reads an order's lines with ByDesign's volume columns", async () => {
    const s = await serve([
      { OrderID: 5001, OrderDetailID: 9, ProductID: "1001", Description: "Tahitian Noni", Quantity: 2, Price: 45, Volume1: 30, Volume2: 25, Volume3: 0, Volume4: 0, ParentOrderDetailID: 0, IsGroupOwner: false },
    ]);
    const [line] = await client(s.url).getOrderLineItems(5001);
    expect(s.requests[0].url).toBe("/api/order/Order/5001/LineItemDetails");
    expect(line).toEqual({ orderId: 5001, orderDetailId: 9, parentOrderDetailId: null, productId: "1001", description: "Tahitian Noni", quantity: 2, volume1: 30, volume2: 25, volume3: 0, volume4: 0 });
    expect(line).not.toHaveProperty("price");
  });

  it("finds the ByDesign order for an external reference", async () => {
    const s = await serve([{ ID: 3, OrderID: 5001, ReferenceID: "5480000000" }]);
    expect(await client(s.url).getIntegrationReferences({ referenceId: "5480000000" })).toEqual([{ id: 3, orderId: 5001, referenceId: "5480000000" }]);
    expect(s.requests[0].url).toBe("/api/order/IntegrationReference?referenceId=5480000000");
  });

  it("reads a product's price rows with their volumes, first column named Volume", async () => {
    const s = await serve([
      { InventoryPriceID: 1, ProductID: "1001", RankPriceTypeID: 22, RankTypeID: 5, PriceType: "Wholesale", Price: 45, Web: true, AutoShip: true, Volume: 30, Volume2: 25, Volume3: 0, Volume4: 0, StartDate: "2000-01-01T00:00:00", EndDate: "9999-12-31T00:00:00" },
    ]);
    const [row] = await client(s.url).getInventoryPrices("1001");
    expect(s.requests[0].url).toBe("/api/inventory/InventoryPrice?productID=1001");
    expect(row).toMatchObject({ productId: "1001", rankPriceTypeId: 22, priceType: "Wholesale", volume1: 30, volume2: 25, startDate: "2000-01-01T00:00:00" });
    expect(row).not.toHaveProperty("price");
  });

  it("refuses ids that could change the path, without calling ByDesign", async () => {
    const s = await serve([]);
    await expect(client(s.url).getOrderLineItems("1/../x")).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(client(s.url).getInventoryPrices("abc")).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(client(s.url).getIntegrationReferences({})).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(client(s.url).getIntegrationReferences({ referenceId: "a b&c=d" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(s.requests).toHaveLength(0);
  });
});
