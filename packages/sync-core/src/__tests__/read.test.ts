import { describe, expect, it } from "vitest";
import { createSyncReader } from "../drizzle/read";
import { commissionsJob, genealogyJob, volumesJob } from "../jobs";
import { createSyncRunner } from "../runner";
import { createSharedState } from "@kwikit/shared-state";
import { ctxFor, fakeClient, freshDb, genealogy, scopeOf } from "./helpers";

const WEEK = "vol:1:2026-11-28T00:00:00:2026-12-04T00:00:00";

async function setup() {
  const env = await freshDb();
  const { client } = fakeClient();
  const ctx = ctxFor(env.store);
  const everyone = ["A", "B1", "B2", "B3", "C", "C1"];
  await volumesJob({ reps: everyone, client }).run(ctx);
  await commissionsJob({ reps: everyone, client }).run(ctx);
  await genealogyJob({ roots: ["A", "C"], loadDownline: genealogy().loadDownline }).run(ctx);
  return { ...env, reader: createSyncReader(env.db) };
}

describe("read helpers are scoped through rep-scope", () => {
  it("a rep reads their own rows", async () => {
    const { reader } = await setup();
    const rows = await reader.volumes(scopeOf("A"));
    expect(new Set(rows.map((r) => r.repDid))).toEqual(new Set(["A"]));
    expect((await reader.commissions(scopeOf("A"))).every((r) => r.repDid === "A")).toBe(true);
  });

  it("rep A can read B (downline) volumes, but not C's (outside): 403", async () => {
    const { reader } = await setup();
    expect((await reader.volumes(scopeOf("A"), { repDid: "B3" })).every((r) => r.repDid === "B3")).toBe(true);
    await expect(reader.volumes(scopeOf("A"), { repDid: "C" })).rejects.toMatchObject({ code: "FORBIDDEN", status: 403 });
    await expect(reader.volumes(scopeOf("A"), { repDid: "C1" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(reader.ranks(scopeOf("A"), { repDid: "C" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(reader.profile(scopeOf("A"), { repDid: "C" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(reader.downlineSnapshot(scopeOf("A"), { repDid: "C" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("a downline member can't read up the tree", async () => {
    const { reader } = await setup();
    await expect(reader.volumes(scopeOf("B1"), { repDid: "A" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("commissions are personal: even the upline gets 403 for a downline member's", async () => {
    const { reader } = await setup();
    await expect(reader.commissions(scopeOf("A"), { repDid: "B1" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("team volumes hold the downline only: never the rep's peers or other trees", async () => {
    const { reader } = await setup();
    const rows = await reader.teamVolumes(scopeOf("A"), { periodKeys: [WEEK] });
    expect(new Set(rows.map((r) => r.repDid))).toEqual(new Set(["B1", "B2", "B3"]));
    expect(await reader.teamVolumes(scopeOf("C1"), { periodKeys: [WEEK] })).toEqual([]); // no downline → nothing
  });

  it("a ByDesign failure while loading the team is an error, never all rows", async () => {
    const { reader } = await setup();
    const { scopeFor, scopeConfig } = await import("@kwikit/rep-scope");
    const broken = scopeFor("A", { genealogy: { loadDownline: async () => { throw new Error("down"); } }, config: scopeConfig({}) });
    await expect(reader.teamVolumes(broken, { periodKeys: [WEEK] })).rejects.toThrow();
  });

  it("the drift report and run log are admin only", async () => {
    const { reader } = await setup();
    await expect(reader.drift(scopeOf("A"))).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(reader.runs(scopeOf("A"))).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await reader.drift(scopeOf("ADMIN", "ADMIN"))).toEqual([]);
  });

  it("freshness is the last clean finish of a job", async () => {
    const { reader, store } = await freshDb().then((env) => ({ ...env, reader: createSyncReader(env.db) }));
    expect(await reader.freshness("volumes")).toBeNull();
    await createSyncRunner({ state: createSharedState(), store }).run(volumesJob({ reps: ["A"], client: fakeClient().client }));
    expect(await reader.freshness("volumes")).toBeInstanceOf(Date);
  });
});
