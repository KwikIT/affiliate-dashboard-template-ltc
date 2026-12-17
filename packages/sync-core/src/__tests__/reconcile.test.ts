import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { syncCommissions, syncDrift, syncVolumes } from "../drizzle/schema";
import { commissionsJob, genealogyJob, volumesJob } from "../jobs";
import { commissionsCheck, diff, downlineCheck, pickSample, reconcileJob, volumesCheck } from "../reconcile";
import { commissions, ctxFor, fakeClient, freshDb, genealogy, TREE, volumeReport } from "./helpers";

async function syncedDb() {
  const env = await freshDb();
  const { client } = fakeClient();
  const ctx = ctxFor(env.store, { runId: 1 });
  await volumesJob({ reps: ["A", "B1"], client }).run(ctx);
  await commissionsJob({ reps: ["A", "B1"], client }).run(ctx);
  await genealogyJob({ roots: ["A"], loadDownline: genealogy().loadDownline }).run(ctx);
  return env;
}

describe("reconciliation", () => {
  it("a copy that matches ByDesign has no drift", async () => {
    const { store } = await syncedDb();
    const { client } = fakeClient();
    const result = await reconcileJob({ reps: ["A", "B1"], checks: [volumesCheck(client), commissionsCheck(client)] }).run(ctxFor(store, { runId: 9, mode: "reconcile" }));
    expect(result).toMatchObject({ drift: 0, failed: 0, fetched: 4 });
  });

  it("reports mismatches, missing rows on either side, and changes nothing", async () => {
    const { db, store } = await syncedDb();
    // ByDesign changed A's numbers after the sync: one value differs, one period is new, one is gone.
    const changed = {
      async getVolumeReport(repDid: string) {
        const [first, second] = volumeReport(repDid);
        return [
          { ...first, volumes: [{ ...first.volumes[0], value: 1240 }, first.volumes[1]] },
          second,
          { ...second, periodStart: "2026-12-05T00:00:00", periodEnd: "2026-12-11T00:00:00" },
        ];
      },
      async getCommissions() {
        const c = commissions();
        return { ...c, bonusRuns: [{ ...c.bonusRuns[0], amount: 999 }, c.bonusRuns[1]] };
      },
    };
    const before = { volumes: await db.select().from(syncVolumes), commissions: await db.select().from(syncCommissions) };

    const result = await reconcileJob({ reps: ["A"], checks: [volumesCheck(changed), commissionsCheck(changed)] }).run(ctxFor(store, { runId: 9, mode: "reconcile" }));

    const drift = await db.select().from(syncDrift).where(eq(syncDrift.runId, 9));
    const summary = drift.map((d) => [d.check, d.kind, d.itemKey, d.local, d.remote]).sort();
    expect(summary).toEqual([
      ["commissions", "mismatch", "run|812|Weekly 11/21/2026 - 11/27/2026|0", "210.33", "999"],
      ["volumes", "mismatch", "vol:1:2026-11-21T00:00:00:2026-11-27T00:00:00|Volume1", "1235.5678", "1240"],
      ["volumes", "missing_local", "vol:1:2026-12-05T00:00:00:2026-12-11T00:00:00|Volume1", null, "-15.25"],
      ["volumes", "missing_local", "vol:1:2026-12-05T00:00:00:2026-12-11T00:00:00|Volume2", null, "0"],
      ["volumes", "missing_remote", "vol:2:2026-10-01T00:00:00:2026-10-31T00:00:00|Volume1", "99999999.99", null],
    ]);
    expect(result.drift).toBe(5);
    // No auto-correction: the synced tables are exactly as before.
    expect(await db.select().from(syncVolumes)).toEqual(before.volumes);
    expect(await db.select().from(syncCommissions)).toEqual(before.commissions);
  });

  it("ignores periods the brand marks as still moving", async () => {
    const { store } = await syncedDb();
    const moved = { getVolumeReport: async (repDid: string) => volumeReport(repDid).map((e) => ({ ...e, volumes: e.volumes.map((v) => ({ ...v, value: v.value + 1 })) })) };
    const check = volumesCheck(moved, { ignorePeriod: () => true });
    expect(await check.compare("A", store)).toEqual([]);
  });

  it("compares the genealogy snapshot's membership", async () => {
    const { store } = await syncedDb();
    const grown = { ...TREE, A: [...TREE.A, { RepDID: "B4", RepName: "Four, B", ParentRepDID: "A" }] };
    const drift = await downlineCheck(genealogy(grown).loadDownline).compare("A", store);
    expect(drift).toEqual([{ check: "downline", repDid: "A", itemKey: "B4", kind: "missing_local", local: null, remote: "A" }]);
  });

  it("checks a configurable sample", async () => {
    const { store } = await syncedDb();
    const { client, calls } = fakeClient();
    await reconcileJob({ reps: ["A", "B1", "B2", "B3"], sampleSize: 2, checks: [volumesCheck(client)] }).run(ctxFor(store, { mode: "reconcile" }));
    expect(calls).toHaveLength(2);
    expect(pickSample([1, 2, 3], 10)).toHaveLength(3);
    expect(pickSample([1, 2, 3], 0)).toEqual([]);
  });

  it("treats 120 and 120.00 as equal but 0.1 and 0.10000001 as drift", () => {
    expect(diff("x", "A", new Map([["k", "120.00"]]), new Map([["k", "120"]]))).toEqual([]);
    expect(diff("x", "A", new Map([["k", "0.1"]]), new Map([["k", "0.10000001"]]))).toHaveLength(1);
  });

  it("records a ByDesign failure for a sampled rep without failing the run", async () => {
    const { store } = await syncedDb();
    const { client } = fakeClient(new Set(["B1"]));
    const result = await reconcileJob({ reps: ["A", "B1"], checks: [volumesCheck(client)] }).run(ctxFor(store, { mode: "reconcile" }));
    expect(result).toMatchObject({ failed: 1, failures: [{ repDid: "B1" }] });
  });
});

