import { afterEach, describe, expect, it } from "vitest";
import { json, startServer, type TestServer } from "@kwikit/bff-core/testing";
import { createByDesignClient } from "@kwikit/bydesign-client";
import { commissionWeek, loadCurrentVolumes } from "../bydesign/currentVolumes";
import { loadRankProgress } from "../bydesign/rankProgress";

let server: TestServer | undefined;
afterEach(async () => { await server?.close(); server = undefined; });

const bd = (url: string) => createByDesignClient({ market: "default", baseUrl: url, username: "u", password: "p" }, { cacheTtlMs: 0, retries: 0 });

// Answers each ByDesign path with its fixture; anything else is a 404.
async function serve(routes: Record<string, unknown>) {
  server = await startServer((req, res) => {
    const path = new URL(req.url ?? "/", "http://x").pathname;
    return path in routes ? json(res, 200, routes[path]) : json(res, 404, { Message: "No such route" });
  });
  return server;
}

// Shapes from the sandbox (rep 1939099), trimmed.
const RANKS = [
  { Rank: "Associate", RankTypeId: 5, ProgressPercentage: 100, Requirements: [] },
  { Rank: "Promoter", RankTypeId: 10, ProgressPercentage: 50, Requirements: [
    { AgentDescription: "Active for commissions", Value: 1, Required: 1, IsAchieved: true },
    { AgentDescription: "Binary Qualified", Value: 0, Required: 1, IsAchieved: false },
  ] },
  { Rank: "Coordinator", RankTypeId: 15, ProgressPercentage: 0, Requirements: [
    { AgentDescription: "GV in LVL during a 5-week Rolling Cycle", Value: 1200, Required: 5000, IsAchieved: false },
    { AgentDescription: "PS Active in Left Leg", Value: 1, Required: 2, IsAchieved: false },
  ] },
  { Rank: "Executive Coordinator", RankTypeId: 19, ProgressPercentage: 0, Requirements: [
    { AgentDescription: "Organic Rank", Value: 0, Required: 0, IsAchieved: false },
  ] },
  { Rank: "Unknown rank", RankTypeId: 999, ProgressPercentage: 0, Requirements: [] },
];

const SUMMARY = {
  CurrentPeriodRank: "Promoter", LastPeriodRank: "", LastCommittedRank: "", HighestRank: "",
  CurrentPeriodDescription: "07/25/2026 - 07/31/2026", LastPeriodDescription: "", LastCommittedPeriodDescription: "",
};

// Volume report rows as the sandbox sends them: two per week, newest first.
const row = (Description: string, start: string, end: string, LV: number, RV: number) => ({
  VolumeTypeID: 0, GenealogyTypeID: 0, GenealogyTypeDescription: "Binary", PlanType: "BINARY", Description,
  OrderStartDate: `${start}T00:00:00`, OrderEndDate: `${end}T00:00:00`, Volumes: { PV: 0, LV, RV },
});
const week = (n: number) => {
  const end = new Date(Date.UTC(2026, 7, 7) - n * 7 * 86_400_000);
  const start = new Date(end.getTime() - 6 * 86_400_000);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  return [
    row(`Volume Week ${iso(start)} thru ${iso(end)}`, iso(start), iso(end), 100 * (n + 1), 10 * (n + 1)),
    row(`Qualification Volume ... thru ${iso(end)}`, iso(start), iso(end), 1000 + n, 500 + n),
  ];
};
const VOLUMES = [0, 1, 2, 3, 4, 5].flatMap(week);

const rankRoutes = (overrides: { ranks?: unknown; summary?: object; rankTypeId?: number; volumes?: unknown } = {}) => ({
  "/api/Personal/Rep/RankProgressRequirements": overrides.ranks ?? RANKS,
  "/api/Personal/Rep/RankSummary": { ...SUMMARY, ...overrides.summary },
  "/api/user/rep/1939099/info": { RepDID: "1939099", RankTypeID: overrides.rankTypeId ?? 15 },
  "/api/commissions/volumeReport/1939099": overrides.volumes ?? VOLUMES,
});

describe("rank progress loader", () => {
  it("asks ByDesign about the signed-in rep only", async () => {
    const s = await serve(rankRoutes());
    await loadRankProgress("1939099", bd(s.url));
    expect(s.requests.map((r) => r.url).sort()).toEqual([
      "/api/Personal/Rep/RankProgressRequirements?repDID=1939099",
      "/api/Personal/Rep/RankSummary?repDID=1939099",
      "/api/commissions/volumeReport/1939099",
      "/api/user/rep/1939099/info",
    ]);
  });

  it("maps ranks to RANKS indexes: paid-as by name, lifetime by RankTypeID", async () => {
    const s = await serve(rankRoutes());
    expect(await loadRankProgress("1939099", bd(s.url))).toMatchObject({ paidAsRankIdx: 1, lifetimeRankIdx: 3, period: "07/25/2026 - 07/31/2026" });
  });

  it("keeps ByDesign's requirements per rank, without informational rows", async () => {
    const s = await serve(rankRoutes());
    const { requirements } = await loadRankProgress("1939099", bd(s.url));
    expect(requirements[1]).toEqual([
      { label: "Active for commissions", have: 1, need: 1, met: true },
      { label: "Binary Qualified", have: 0, need: 1, met: false },
    ]);
    expect(requirements[4]).toEqual([]);
    expect(Object.keys(requirements).map(Number)).toEqual([0, 1, 3, 4]);
  });

  it("reads the weaker-leg QV from whichever rank lists it", async () => {
    let s = await serve(rankRoutes());
    expect((await loadRankProgress("1939099", bd(s.url))).weakerLegQv).toBe(1200);
    await s.close();
    s = await serve(rankRoutes({ ranks: RANKS.slice(0, 2) }));
    expect((await loadRankProgress("1939099", bd(s.url))).weakerLegQv).toBeNull();
  });

  it("returns null ranks when ByDesign has none for the period", async () => {
    const s = await serve(rankRoutes({ summary: { CurrentPeriodRank: "", CurrentPeriodDescription: "" }, rankTypeId: 999 }));
    expect(await loadRankProgress("1939099", bd(s.url))).toMatchObject({ paidAsRankIdx: null, lifetimeRankIdx: null, period: null });
  });

  it("takes the five newest volume weeks, newest first", async () => {
    // Reversed, to prove the order comes from the dates, not from ByDesign's ordering.
    const s = await serve(rankRoutes({ volumes: [...VOLUMES].reverse() }));
    const { rollingWeeks } = await loadRankProgress("1939099", bd(s.url));
    expect(rollingWeeks).toHaveLength(5);
    expect(rollingWeeks[0]).toEqual({ startDate: "2026-08-01", endDate: "2026-08-07", left: 100, right: 10 });
    expect(rollingWeeks[4]).toMatchObject({ endDate: "2026-07-10", left: 500, right: 50 });
  });

  it("reads the five-week leg QV from the newest qualification row", async () => {
    let s = await serve(rankRoutes());
    expect((await loadRankProgress("1939099", bd(s.url))).legQv).toEqual({ left: 1000, right: 500 });
    await s.close();
    s = await serve(rankRoutes({ volumes: [] }));
    expect((await loadRankProgress("1939099", bd(s.url))).legQv).toBeNull();
  });

  it("fails when the requirements aren't a list", async () => {
    const s = await serve(rankRoutes({ ranks: { Unexpected: true } }));
    await expect(loadRankProgress("1939099", bd(s.url))).rejects.toMatchObject({ code: "UPSTREAM_ERROR" });
  });
});

// Shape of api/Extranet/Commissions/Commissions in the sandbox: weekly and monthly runs, -2 = projected week.
const run = (BonusRunID: number, Description: string) => ({ BonusRunID, Description, Amount: 0, TotalEarned: 0, Period: Description });
const bonus = (BonusRunID: number, Description: string, Amount: number) => ({ BonusRunID, BonusPeriodID: 1, Description, FutureAmount: 0, CreditAmount: 0, Amount, TotalEarned: Amount });
const HISTORY = {
  BonusRunCollection: [
    run(1850, "07/11/2026 - 07/17/2026"),
    run(-2, "07/25/2026 - 07/31/2026"),
    run(1851, "07/18/2026 - 07/24/2026"),
    run(1848, "June 2026"),
  ],
  BonusTypeCollection: [
    bonus(1850, "Team Commissions", 40),
    bonus(1851, "Team Commissions", 60),
    bonus(-2, "Coaching Bonus", 15),
    bonus(-2, "Team Commissions", 75),
    bonus(1848, "Team Commissions", 99),
  ],
};

async function serveVolumes(history: unknown = HISTORY) {
  server = await startServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    if (url.pathname === "/api/Personal/Organization/Summary") {
      return json(res, 200, { RepDID: "1939099", ActiveTotal: url.searchParams.get("leg") === "right" ? 0 : 8982 });
    }
    if (url.pathname === "/api/Extranet/Commissions/Commissions") return json(res, 200, history);
    return json(res, 404, { Message: "No such route" });
  });
  return server;
}

describe("current volumes loader", () => {
  it("reads each binary leg for this commission week, and the newest Team Commissions", async () => {
    const s = await serveVolumes();
    // Tuesday 20 Oct 2026: the week started Saturday 17 Oct.
    const result = await loadCurrentVolumes("1939099", bd(s.url), new Date("2026-10-20T15:00:00Z"));
    expect(result).toEqual({ startDate: "2026-10-17", endDate: "2026-10-20", left: 8982, right: 0, teamCommissions: { period: "07/25/2026 - 07/31/2026", amount: 75 } });
    const summaries = s.requests.map((r) => r.url ?? "").filter((u) => u.includes("Organization")).sort();
    expect(summaries).toEqual([
      "/api/Personal/Organization/Summary?repDID=1939099&startDate=2026-10-17&endDate=2026-10-20&treeType=Binary&leg=left",
      "/api/Personal/Organization/Summary?repDID=1939099&startDate=2026-10-17&endDate=2026-10-20&treeType=Binary&leg=right",
    ]);
  });

  it("accepts the older 'Team Commission' name, and returns null without any", async () => {
    let s = await serveVolumes({ ...HISTORY, BonusTypeCollection: [bonus(1850, "Team Commission", 40)] });
    expect((await loadCurrentVolumes("1939099", bd(s.url))).teamCommissions).toEqual({ period: "07/11/2026 - 07/17/2026", amount: 40 });
    await s.close();
    s = await serveVolumes({ ...HISTORY, BonusTypeCollection: [] });
    expect((await loadCurrentVolumes("1939099", bd(s.url))).teamCommissions).toBeNull();
  });

  it("starts the week on Saturday", () => {
    expect(commissionWeek(new Date("2026-10-17T00:00:00Z"))).toEqual({ startDate: "2026-10-17", endDate: "2026-10-17" });
    expect(commissionWeek(new Date("2026-10-23T23:59:00Z"))).toEqual({ startDate: "2026-10-17", endDate: "2026-10-23" });
    expect(commissionWeek(new Date("2026-10-24T08:00:00Z"))).toEqual({ startDate: "2026-10-24", endDate: "2026-10-24" });
  });
});
