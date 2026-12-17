import { asc } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { syncCommissions, syncDownline, syncOrderLinks, syncPeriods, syncRanks, syncReps, syncVolumes } from "../drizzle/schema";
import { toCommissionRow, toVolumeRow } from "../drizzle/store";
import { commissionsJob, genealogyJob, orderLinksJob, ranksJob, repsJob, volumesJob } from "../jobs";
import { bonusRunPeriodKey, volumePeriodKey } from "../periods";
import { commissions, ctxFor, fakeClient, freshDb, genealogy, TREE, volumeReport } from "./helpers";

describe("volumes job", () => {
  it("writes every value exactly as ByDesign sent it", async () => {
    const { db, store } = await freshDb();
    const { client } = fakeClient();
    const result = await volumesJob({ reps: ["A", "B12"], client }).run(ctxFor(store));
    expect(result).toMatchObject({ fetched: 6, failed: 0 });

    const stored = (await db.select().from(syncVolumes)).map(toVolumeRow);
    const expected = ["A", "B12"].flatMap((repDid) => volumeReport(repDid).flatMap((entry) =>
      entry.volumes.map((v) => ({ repDid, periodKey: volumePeriodKey(entry), column: v.column, volumeTypeId: entry.volumeTypeId, label: v.label, value: v.value }))));
    expect(stored.sort(byKey)).toEqual(expected.sort(byKey));
    // Numerics keep ByDesign's digits (no float noise, no rounding).
    const raw = await db.select({ value: syncVolumes.value }).from(syncVolumes);
    expect(raw.map((r) => r.value)).toEqual(expect.arrayContaining(["1235.5678", "0.1", "-15.25", "0", "99999999.99"]));
  });

  it("keys periods on ByDesign's identifiers and keeps its date text", async () => {
    const { db, store } = await freshDb();
    await volumesJob({ reps: ["A"], client: fakeClient().client }).run(ctxFor(store));
    const periods = await db.select().from(syncPeriods).orderBy(asc(syncPeriods.periodKey));
    expect(periods.map((p) => [p.periodKey, p.kind, p.periodStart, p.calendar])).toEqual([
      ["vol:1:2026-11-21T00:00:00:2026-11-27T00:00:00", "volume", "2026-11-21T00:00:00", "Weekly"],
      ["vol:1:2026-11-28T00:00:00:2026-12-04T00:00:00", "volume", "2026-11-28T00:00:00", "Weekly"],
      ["vol:2:2026-10-01T00:00:00:2026-10-31T00:00:00", "volume", "2026-10-01T00:00:00", "Monthly"],
    ]);
  });

  it("a delta run keeps only the newest periods", async () => {
    const { db, store } = await freshDb();
    const result = await volumesJob({ reps: ["A"], client: fakeClient().client, recentPeriods: 1 }).run(ctxFor(store, { mode: "delta" }));
    expect(result).toMatchObject({ fetched: 3, skipped: 2 });
    const keys = new Set((await db.select().from(syncVolumes)).map((r) => r.periodKey));
    expect([...keys]).toEqual(["vol:1:2026-11-28T00:00:00:2026-12-04T00:00:00"]);
  });

  it("re-running updates in place (idempotent)", async () => {
    const { db, store } = await freshDb();
    const job = volumesJob({ reps: ["A"], client: fakeClient().client });
    await job.run(ctxFor(store, { runId: 1 }));
    await job.run(ctxFor(store, { runId: 2 }));
    const rows = await db.select().from(syncVolumes);
    expect(rows).toHaveLength(5);
    expect(new Set(rows.map((r) => r.runId))).toEqual(new Set([2]));
  });

  it("one failing rep is recorded and the rest still sync", async () => {
    const { db, store } = await freshDb();
    const { client } = fakeClient(new Set(["B1"]));
    const result = await volumesJob({ reps: ["A", "B1", "B2"], client }).run(ctxFor(store));
    expect(result).toMatchObject({ failed: 1, failures: [{ repDid: "B1", code: "INTERNAL" }] });
    expect(new Set((await db.select().from(syncVolumes)).map((r) => r.repDid))).toEqual(new Set(["A", "B2"]));
  });

  it("throttles before every rep and stops when the lock is lost", async () => {
    const { store } = await freshDb();
    const controller = new AbortController();
    let throttled = 0;
    const { client, calls } = fakeClient();
    const ctx = ctxFor(store, { signal: controller.signal, throttle: async () => { if (++throttled === 2) controller.abort(); } });
    await volumesJob({ reps: ["A", "B1", "B2", "B3"], client, concurrency: 1 }).run(ctx);
    expect(calls).toEqual(["volume:A", "volume:B1"]);
  });
});

describe("commissions job", () => {
  it("writes runs and bonus types as sent, duplicates kept, periods by bonus run id", async () => {
    const { db, store } = await freshDb();
    await commissionsJob({ reps: ["A"], client: fakeClient().client }).run(ctxFor(store));
    const rows = (await db.select().from(syncCommissions)).map(toCommissionRow);
    const source = commissions();
    expect(rows.filter((r) => r.kind === "run").map((r) => [r.bonusRunKey, r.amount, r.totalEarned, r.status])).toEqual(
      source.bonusRuns.map((run) => [String(run.bonusRunId), run.amount, run.totalEarned, run.status]));
    expect(rows.filter((r) => r.kind === "type").map((r) => [r.bonusRunKey, r.description, r.seq, r.amount])).toEqual([
      ["812", "Team Commissions", 0, 150.03], ["812", "Team Commissions", 1, 60.3], ["", "Lifetime", 0, 9000.01],
    ]);
    const periods = await db.select().from(syncPeriods);
    expect(periods.map((p) => [p.periodKey, p.bydesignId, p.isProjected])).toEqual([[bonusRunPeriodKey(812), "812", false], [bonusRunPeriodKey(-2), "-2", true]]);
  });

  it("replaces the rep's rows each run (a run ByDesign dropped disappears)", async () => {
    const { db, store } = await freshDb();
    await commissionsJob({ reps: ["A"], client: fakeClient().client }).run(ctxFor(store));
    const fewer = { getCommissions: async () => ({ bonusRuns: commissions().bonusRuns.slice(0, 1), bonusTypes: [] }) };
    await commissionsJob({ reps: ["A"], client: fewer }).run(ctxFor(store));
    expect(await db.select().from(syncCommissions)).toHaveLength(1);
  });
});

describe("genealogy job", () => {
  it("snapshots each root's downline and drops members ByDesign no longer reports", async () => {
    const { db, store } = await freshDb();
    await genealogyJob({ roots: ["A", "C"], loadDownline: genealogy().loadDownline }).run(ctxFor(store));
    expect((await db.select().from(syncDownline)).map((r) => `${r.rootRepDid}>${r.memberRepDid}`).sort()).toEqual(["A>B1", "A>B2", "A>B3", "C>C1"]);

    const smaller = { ...TREE, A: TREE.A.slice(0, 1) };
    await genealogyJob({ roots: ["A"], loadDownline: genealogy(smaller).loadDownline }).run(ctxFor(store));
    expect((await db.select().from(syncDownline)).map((r) => `${r.rootRepDid}>${r.memberRepDid}`).sort()).toEqual(["A>B1", "C>C1"]);
  });
});

describe("reps job", () => {
  it("keeps selected profile fields only (no tax or bank data)", async () => {
    const { db, store } = await freshDb();
    await repsJob({ reps: ["A"], client: fakeClient().client, extra: (info) => ({ locale: info.DefaultLocaleID }) }).run(ctxFor(store));
    const [row] = await db.select().from(syncReps);
    expect(row).toMatchObject({ repDid: "A", rankTypeId: 20, status: "Active", joinDate: "2026-08-13T00:00:00", extra: { locale: 1 } });
    expect(Object.keys(row)).not.toContain("hasTaxId");
  });
});

describe("ranks job", () => {
  it("writes the brand's rank rows unchanged", async () => {
    const { db, store } = await freshDb();
    const result = await ranksJob({
      reps: ["A"],
      fetch: async () => ({ ranks: [{ periodKey: "rank:current", rankTypeId: null, rank: "Gold", values: { LastCommittedRank: "Silver" } }], periods: [] }),
    }).run(ctxFor(store));
    expect(result).toMatchObject({ written: 1, failed: 0 });
    expect(await db.select().from(syncRanks)).toMatchObject([{ repDid: "A", periodKey: "rank:current", rank: "Gold", values: { LastCommittedRank: "Silver" } }]);
  });
});

describe("order links job", () => {
  it("links found orders and marks the rest not_found", async () => {
    const { db, store } = await freshDb();
    const pending = async () => [
      { shopDomain: "a.myshopify.com", shopifyOrderId: "1", referenceId: "#1001", repDid: "A" },
      { shopDomain: "a.myshopify.com", shopifyOrderId: "2", referenceId: "#1002", repDid: "A" },
    ];
    await orderLinksJob({ pending, client: fakeClient().client }).run(ctxFor(store));
    const rows = await db.select().from(syncOrderLinks).orderBy(asc(syncOrderLinks.shopifyOrderId));
    expect(rows.map((r) => [r.shopifyOrderId, r.status, r.bydesignOrderId])).toEqual([["1", "linked", "555001"], ["2", "not_found", null]]);
  });
});

function byKey(a: { repDid: string; periodKey: string; column: string }, b: typeof a) {
  return `${a.repDid}|${a.periodKey}|${a.column}`.localeCompare(`${b.repDid}|${b.periodKey}|${b.column}`);
}
