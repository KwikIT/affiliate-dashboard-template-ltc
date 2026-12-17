import { afterEach, describe, expect, it } from "vitest";
import { json, startServer, type TestServer } from "@kwikit/bff-core/testing";
import { createByDesignClient } from "@kwikit/bydesign-client";
import { getBusinessSnapshotReport } from "../bydesign/personal";

let server: TestServer | undefined;
afterEach(async () => { await server?.close(); server = undefined; });

const bd = (url: string) => createByDesignClient({ market: "default", baseUrl: url, username: "u", password: "p" }, { cacheTtlMs: 0, retries: 0 });

async function serve(body: unknown) {
  server = await startServer((_req, res) => json(res, 200, body));
  return server;
}

// Shape from the sandbox (rep 1939099, 2026-12-07; docs/bydesign/f3-shapes-2026-12-07.json), values made up.
const REPORT = {
  ReportData: [
    { Period: "11/29/2026 - 12/05/2026", Columns: [{ ColumnName: "QV", Value: "125.00", DetailsLink: "/details/qv?run=1" }, { ColumnName: "Rank", Value: "Promoter", DetailsLink: "" }] },
    { Period: "12/06/2026 - 12/12/2026", Columns: [{ ColumnName: "QV", Value: "0.00", DetailsLink: "" }] },
  ],
  Metadata: [{ ID: "QV", OverrideColumnName: "QV", CompDataTypeID: 1, PageCollectionID: 0, URL: "", Parameters: "", HiddenColumn: 0, HiddenText: "", RevolutionColumnWidth: 0, ShowRevColumnFooter: false }],
};

describe("getBusinessSnapshotReport", () => {
  it("returns the report from the Value envelope", async () => {
    const s = await serve({ IsSuccessful: true, ValidationErrors: {}, Value: REPORT });
    const report = await getBusinessSnapshotReport(bd(s.url), "1939099");
    expect(report.ReportData).toHaveLength(2);
    expect(report.ReportData[0].Columns[0]).toEqual({ ColumnName: "QV", Value: "125.00", DetailsLink: "/details/qv?run=1" });
    expect(report.Metadata[0].ID).toBe("QV");
  });

  it("fails on IsSuccessful: false and on a body without ReportData", async () => {
    let s = await serve({ IsSuccessful: false, ValidationErrors: {}, Value: null });
    await expect(getBusinessSnapshotReport(bd(s.url), "1939099")).rejects.toMatchObject({ code: "UPSTREAM_ERROR" });
    await server!.close(); server = undefined;
    s = await serve({ IsSuccessful: true, ValidationErrors: {}, Value: {} });
    await expect(getBusinessSnapshotReport(bd(s.url), "1939099")).rejects.toMatchObject({ code: "UPSTREAM_ERROR" });
  });

  it("rejects a bad RepDID before calling ByDesign", async () => {
    const s = await serve({});
    await expect(getBusinessSnapshotReport(bd(s.url), "../x")).rejects.toBeTruthy();
  });
});
