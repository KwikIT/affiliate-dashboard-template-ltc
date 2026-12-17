// The binary legs job: DrillDown per NEWU rank with a wide window, RepDID + BinaryLeg only, replaced per root.
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { ByDesignClient } from "@kwikit/bydesign-client";
import { BffError } from "@kwikit/bff-core";
import { binaryLegsJob } from "../binaryLegs";
import { newuBinaryLegs } from "../schema";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let db: any;

beforeAll(async () => {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { pushSchema } = await import("drizzle-kit/api");
  db = drizzle(new PGlite());
  const log = console.log;
  console.log = () => {};
  try {
    await (await pushSchema({ newuBinaryLegs }, db)).apply();
  } finally {
    console.log = log;
  }
});

// Rank 5 has three members (with the fields DrillDown really sends), rank 10 one, the rest none.
function client(fail?: number) {
  const get = vi.fn(async (_path: string, { params }: { params: Record<string, string> }) => {
    if (fail !== undefined && params.rankTypeID === String(fail)) throw new BffError("UPSTREAM_ERROR", { upstream: "bydesign" });
    const reps: Record<string, Record<string, unknown>[]> = {
      "5": [
        { RepDID: "1939686", RepName: "X", Email: "x@example.com", Phone1: "1", BinaryLeg: "L", TotalQV: 10 },
        { RepDID: "1942756", RepName: "Y", Email: "y@example.com", Phone1: "2", BinaryLeg: "R", TotalQV: 0 },
        { RepDID: "1957148", RepName: "Z", BinaryLeg: "" },
      ],
      "10": [{ RepDID: "1946895", BinaryLeg: "R" }],
    };
    return { RankTypeID: Number(params.rankTypeID), RankName: "r", Representatives: reps[params.rankTypeID] ?? [] };
  });
  return { bd: { get } as unknown as ByDesignClient, get };
}

const ctx = (runId = 1) => ({ runId, mode: "full" as const, store: {} as never, signal: new AbortController().signal, throttle: vi.fn(async () => {}) });

describe("binaryLegsJob", () => {
  it("asks DrillDown once per rank, Binary, with a wide window, and stores RepDID + leg only", async () => {
    const { bd, get } = client();
    const c = ctx();
    const result = await binaryLegsJob({ db, client: bd, rootRepDid: "1939099", rankTypeIds: [5, 10, 14], today: () => new Date("2026-12-14T12:00:00Z") }).run(c);

    expect(get).toHaveBeenCalledTimes(3);
    expect(c.throttle).toHaveBeenCalledTimes(3);
    expect(get.mock.calls[0][1].params).toMatchObject({ repDID: "1939099", rankTypeID: "5", treeType: "Binary", startDate: "2000-01-01", endDate: "2026-12-15" });
    expect(result).toEqual({ fetched: 4, written: 4, failed: 0, skipped: 1 });

    const rows = await db.select().from(newuBinaryLegs);
    expect(Object.fromEntries(rows.map((r: { repDid: string; binaryLeg: string | null }) => [r.repDid, r.binaryLeg]))).toEqual({ "1939686": "L", "1942756": "R", "1957148": null, "1946895": "R" });
    expect(Object.keys(rows[0]).sort()).toEqual(["binaryLeg", "repDid", "rootRepDid", "runId", "syncedAt"]);
  });

  it("replaces the root's legs on the next run", async () => {
    const { bd } = client();
    await binaryLegsJob({ db, client: bd, rootRepDid: "1939099", rankTypeIds: [10] }).run(ctx(2));
    const rows = await db.select().from(newuBinaryLegs);
    expect(rows.map((r: { repDid: string; runId: number }) => [r.repDid, r.runId])).toEqual([["1946895", 2]]);
  });

  it("a failed rank fails the job and keeps last night's legs", async () => {
    const { bd } = client(10);
    await expect(binaryLegsJob({ db, client: bd, rootRepDid: "1939099", rankTypeIds: [5, 10] }).run(ctx(3))).rejects.toMatchObject({ code: "UPSTREAM_ERROR" });
    expect((await db.select().from(newuBinaryLegs)).map((r: { repDid: string }) => r.repDid)).toEqual(["1946895"]);
  });
});
