// The tree page loader: sync_reps subtree + binary legs, scoped, as of the last reps sync.
import { beforeAll, describe, expect, it } from "vitest";
import { scopeConfig, scopeFor } from "@kwikit/rep-scope";
import { syncReps, syncRuns } from "@kwikit/sync-core/drizzle";
import { newuBinaryLegs } from "@/server/sync/schema";
import { loadTree } from "../loaders/tree";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let db: any;
// Placement: 2000 (L) and 2001 (R) under 1000; 3000 (L) under 2000. Sponsorship: all three enrolled by 1000.
const REPS = [
  { repDid: "1000", sponsorRepDid: null, uplineRepDid: null },
  { repDid: "2000", sponsorRepDid: "1000", uplineRepDid: "1000" },
  { repDid: "2001", sponsorRepDid: "1000", uplineRepDid: "1000" },
  { repDid: "3000", sponsorRepDid: "1000", uplineRepDid: "2000" },
  { repDid: "9000", sponsorRepDid: null, uplineRepDid: null },
];
const DOWNLINE = ["2000", "2001", "3000"].map((repDid) => ({ repDid, firstName: null, lastName: null, parentRepDid: null, email: null }));
const scope = (self = "1000", members = DOWNLINE) => scopeFor(self, { genealogy: { loadDownline: async () => members }, config: scopeConfig({}) });

beforeAll(async () => {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { pushSchema } = await import("drizzle-kit/api");
  db = drizzle(new PGlite());
  const log = console.log;
  console.log = () => {};
  try {
    await (await pushSchema({ syncReps, syncRuns, newuBinaryLegs }, db)).apply();
  } finally {
    console.log = log;
  }
  await db.insert(syncReps).values(REPS.map((r) => ({ ...r, firstName: `F${r.repDid}`, runId: 1 })));
  await db.insert(newuBinaryLegs).values([{ repDid: "2000", rootRepDid: "1000", binaryLeg: "L" }, { repDid: "2001", rootRepDid: "1000", binaryLeg: "R" }, { repDid: "3000", rootRepDid: "1000", binaryLeg: "L" }]);
  await db.insert(syncRuns).values({ job: "reps", mode: "full", status: "ok", startedAt: new Date("2026-12-14T07:30:00Z"), finishedAt: new Date("2026-12-14T07:31:00Z") });
});

const flat = (m: { repDid: string; parentRepDid: string; depth: number; leg: string | null }[]) => m.map((x) => `${x.repDid}<${x.parentRepDid}@${x.depth}:${x.leg ?? "-"}`);

describe("loadTree", () => {
  it("binary: placement parents with legs, as of the last reps sync", async () => {
    const page = await loadTree({ db, scope: scope() }, { tree: "binary" });
    expect(flat(page.members)).toEqual(["2000<1000@1:L", "2001<1000@1:R", "3000<2000@2:L"]);
    expect(page).toMatchObject({ tree: "binary", top: "1000", asOf: "2026-12-14T07:31:00.000Z" });
  });

  it("sponsorship: enrolment parents, no legs", async () => {
    const page = await loadTree({ db, scope: scope() }, { tree: "sponsorship" });
    expect(flat(page.members)).toEqual(["2000<1000@1:-", "2001<1000@1:-", "3000<1000@1:-"]);
  });

  it("a downline member's subtree; outsiders and bad params refused", async () => {
    expect(flat((await loadTree({ db, scope: scope() }, { tree: "binary", repDid: "2000" })).members)).toEqual(["3000<2000@1:L"]);
    await expect(loadTree({ db, scope: scope() }, { repDid: "9000" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(loadTree({ db, scope: scope() }, { tree: "unilevel" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(loadTree({ db, scope: scope() }, { maxDepth: "0" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});
