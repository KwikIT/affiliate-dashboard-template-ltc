import { afterEach, describe, expect, it } from "vitest";
import { json, startServer, type TestServer } from "@kwikit/bff-core/testing";
import { createByDesignClient } from "@kwikit/bydesign-client";
import { getBonusVolumeResearch, getQualificationDetails } from "../bydesign/personal";

let server: TestServer | undefined;
afterEach(async () => { await server?.close(); server = undefined; });

const bd = (url: string) => createByDesignClient({ market: "default", baseUrl: url, username: "u", password: "p" }, { cacheTtlMs: 0, retries: 0 });
let lastQuery: URLSearchParams | undefined;

async function serve(body: unknown) {
  server = await startServer((req, res) => {
    lastQuery = new URL(req.url ?? "/", "http://x").searchParams;
    return json(res, 200, body);
  });
  return server;
}

// Shapes from the sandbox (rep 1939099, 2026-12-07; docs/bydesign/f4-shapes-2026-12-07.json), values made up.
const RESEARCH = {
  VolumeTotal: 300, RepsWithOrders: 1, TotalOrders: 2, NormalOrders: 2, ReturnOrders: 0, RepDID: "1939099", RepName: "Test Rep",
  BonusPeriod: "11/21/2026 - 11/27/2026", IsCommittedPeriod: true,
  VolumeByRep: [{ ContactID: 1, RepDID: "2000001", RepName: "Kim", NormalOrders: 2, ReturnOrders: 0, Level: 1, Volume: 300, DisplayVolume: "300.00", IsPersonallySponsored: true }],
  VolumeByOrder: [{ Level: 1, ContactID: 1, RepDID: "2000001", RepName: "Kim", OrderID: 555, OrderDate: "2026-11-22T00:00:00", OrderDateString: "11/22/2026", Volume: 150, DisplayVolume: "150.00", OrderType: "Standard", IsPersonallySponsored: true, IsAutoShip: false }],
  VolumeByMarket: [{ Market: "USA", NormalOrders: 2, ReturnOrders: 0, Volume: 300, DisplayVolume: "300.00" }],
};
const PARAMS = { Type: "LV", BCQualID: 900734600, VolumeTypeID: 0, CompQualAgentID: 6785, PeriodType: 0 };

describe("getBonusVolumeResearch", () => {
  it("sends the DetailsLink params and returns the Value as sent", async () => {
    const s = await serve({ IsSuccessful: true, ValidationErrors: {}, Value: RESEARCH });
    const research = await getBonusVolumeResearch(bd(s.url), "1939099", PARAMS);
    expect(lastQuery?.get("Type")).toBe("LV");
    expect(lastQuery?.get("CompQualAgentID")).toBe("6785");
    expect(research.IsCommittedPeriod).toBe(true);
    expect(research.VolumeByOrder[0]).toMatchObject({ OrderID: 555, Volume: 150 });
  });

  it("turns ByDesign's in-body error into a BffError", async () => {
    const s = await serve({ IsSuccessful: false, ValidationErrors: {}, Value: null });
    await expect(getBonusVolumeResearch(bd(s.url), "1939099", PARAMS)).rejects.toMatchObject({ code: "UPSTREAM_ERROR" });
  });
});

describe("getQualificationDetails", () => {
  it("returns achievement, breakdown and rows", async () => {
    const s = await serve({ IsSuccessful: true, ValidationErrors: {}, Value: {
      ReportTitle: "Active sponsored", BCQualID: 900734600, CompQualAgentID: 6795, OverrideDisplay: { IsSubAgentOverride: false, IsExplanationOverride: false },
      IsReportDataVisible: true, IsCountryAware: false, ReportData: [{ "Name{CONTACT}": "Kim", "Active for commissions{BOOL}": "True" }],
      Columns: [{ ColumnName: "Name{CONTACT}", Caption: "Name" }], AchievementHtml: "", BreakDownHtml: "",
      Achievement: [{ Question: "Achieved?", Value: "Yes" }], BreakDown: [{ Question: "Left", Value: "1", DetailsLink: "" }],
    } });
    const details = await getQualificationDetails(bd(s.url), "1939099", { BCQualID: 900734600, CompQualAgentID: 6795 });
    expect(details.ReportData?.[0]["Name{CONTACT}"]).toBe("Kim");
    expect(details.Achievement[0].Value).toBe("Yes");
  });
});
