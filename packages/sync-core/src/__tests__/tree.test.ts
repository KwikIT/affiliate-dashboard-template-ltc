// The two trees from sync_reps: sponsorship (SponsorRepDID) and binary (UplineRepDID), scoped through rep-scope.
import { describe, expect, it } from "vitest";
import { createSyncReader } from "../drizzle/read";
import { syncReps } from "../drizzle/schema";
import { freshDb, scopeOf } from "./helpers";

// Sponsorship: A enrolled B1, B2, B3; B1 enrolled nobody. Binary placement: B1 and B2 under A, B3 under B1.
const REPS = [
  { repDid: "A", sponsorRepDid: "ROOT", uplineRepDid: "ROOT" },
  { repDid: "B1", sponsorRepDid: "A", uplineRepDid: "A" },
  { repDid: "B2", sponsorRepDid: "A", uplineRepDid: "A" },
  { repDid: "B3", sponsorRepDid: "A", uplineRepDid: "B1" },
  { repDid: "C", sponsorRepDid: "ROOT", uplineRepDid: "ROOT" },
  { repDid: "C1", sponsorRepDid: "C", uplineRepDid: "C" },
];

async function setup(rows: { repDid: string; sponsorRepDid: string | null; uplineRepDid: string | null }[] = REPS) {
  const env = await freshDb();
  for (let i = 0; i < rows.length; i += 1000) {
    await env.db.insert(syncReps).values(rows.slice(i, i + 1000).map((r) => ({ ...r, firstName: `F${r.repDid}`, lastName: null, rankTypeId: 2, status: "Active", runId: 1 })));
  }
  return createSyncReader(env.db);
}

const flat = (rows: { repDid: string; parentRepDid: string; depth: number }[]) => rows.map((r) => `${r.repDid}<${r.parentRepDid}@${r.depth}`);

describe("reader.tree", () => {
  it("sponsorship follows SponsorRepDID, binary follows UplineRepDID", async () => {
    const reader = await setup();
    expect(flat(await reader.tree(scopeOf("A"), { tree: "sponsorship" }))).toEqual(["B1<A@1", "B2<A@1", "B3<A@1"]);
    expect(flat(await reader.tree(scopeOf("A"), { tree: "binary" }))).toEqual(["B1<A@1", "B2<A@1", "B3<B1@2"]);
    expect((await reader.tree(scopeOf("A"), { tree: "binary" }))[0]).toMatchObject({ firstName: "FB1", rankTypeId: 2, status: "Active" });
  });

  it("a subtree under a downline member; maxDepth cuts levels", async () => {
    const reader = await setup();
    expect(flat(await reader.tree(scopeOf("A"), { tree: "binary", repDid: "B1" }))).toEqual(["B3<B1@1"]);
    expect(flat(await reader.tree(scopeOf("A"), { tree: "binary", maxDepth: 1 }))).toEqual(["B1<A@1", "B2<A@1"]);
  });

  it("refuses a top outside the rep's scope", async () => {
    const reader = await setup();
    await expect(reader.tree(scopeOf("A"), { tree: "binary", repDid: "C" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(reader.tree(scopeOf("B1"), { tree: "sponsorship", repDid: "A" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("survives a loop in the data", async () => {
    const reader = await setup([...REPS.filter((r) => r.repDid !== "A"), { repDid: "A", sponsorRepDid: "B1", uplineRepDid: "B1" }]);
    expect(flat(await reader.tree(scopeOf("A"), { tree: "binary" }))).toEqual(["B1<A@1", "B2<A@1", "B3<B1@2"]);
  });

  it("answers under a second for a 20,000-rep tree", async () => {
    const rows = [...REPS];
    for (let i = 0; i < 20_000; i++) {
      const parent = i < 2 ? "A" : `N${(i - 2) >> 1}`;
      rows.push({ repDid: `N${i}`, sponsorRepDid: parent, uplineRepDid: parent });
    }
    const reader = await setup(rows);
    const started = performance.now();
    const tree = await reader.tree(scopeOf("A"), { tree: "binary" });
    const ms = performance.now() - started;
    expect(tree.length).toBe(20_003); // B1, B2, B3 + the 20,000
    expect(ms).toBeLessThan(1000);
  }, 60_000);
});
