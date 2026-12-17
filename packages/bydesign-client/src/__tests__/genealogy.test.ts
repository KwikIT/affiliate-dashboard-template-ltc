// Ported from AVA: lib/obo.test.js, lib/byDesign.downlineLookup.test.js (row parsing) and
// routes/downline.obo.test.js (self excluded, enrichment, no fallback).

import { describe, expect, it, vi } from "vitest";
import { createGenealogy, splitRepName, toTree, type DownlineSourceRow } from "../genealogy";

const ROWS: DownlineSourceRow[] = [
  { RepDID: "PAYER", RepName: "Payer, Pat" },
  { RepDID: "1937650", RepName: "Wu, Kim" },
  { RepDID: "R2", RepName: "Lee, Sam" },
];

function setup(rows: DownlineSourceRow[] = ROWS, options: { enrich?: Parameters<typeof createGenealogy>[0]["enrich"]; cacheTtlMs?: number } = {}) {
  const source = vi.fn(async (_repDid: string) => rows);
  const genealogy = createGenealogy({ source, cacheTtlMs: 60_000, ...options });
  return { source, genealogy };
}

describe("loadDownline", () => {
  it("splits 'Last, First' names and leaves out the rep itself", async () => {
    const { genealogy } = setup();
    expect(await genealogy.loadDownline("PAYER")).toEqual([
      { repDid: "1937650", firstName: "Kim", lastName: "Wu", parentRepDid: null, email: null },
      { repDid: "R2", firstName: "Sam", lastName: "Lee", parentRepDid: null, email: null },
    ]);
  });

  it("calls the source exactly once per rep per cache window, even for concurrent callers", async () => {
    const { source, genealogy } = setup();
    await Promise.all([genealogy.loadDownline("PAYER"), genealogy.loadDownline("PAYER")]);
    await genealogy.loadDownline("PAYER");
    expect(source).toHaveBeenCalledTimes(1);
    await genealogy.loadDownline("R2");
    expect(source).toHaveBeenCalledTimes(2);
  });

  it("calls the source again after the cache window", async () => {
    const { source, genealogy } = setup(ROWS, { cacheTtlMs: 0 });
    await genealogy.loadDownline("PAYER");
    await genealogy.loadDownline("PAYER");
    expect(source).toHaveBeenCalledTimes(2);
  });

  it("keeps comma-less company names whole, tolerates numeric RepDIDs, skips rows without one and duplicates", async () => {
    const rows = [
      { RepDID: "733125", RepName: "Test Company" },
      { RepDID: 42, RepName: "Doe, Jane" },
      { RepName: "No Id" } as DownlineSourceRow,
      null as unknown as DownlineSourceRow,
      { RepDID: "42", RepName: "Doe, Jane" },
    ];
    const { genealogy } = setup(rows);
    expect(await genealogy.loadDownline("PAYER")).toEqual([
      { repDid: "733125", firstName: null, lastName: "Test Company", parentRepDid: null, email: null },
      { repDid: "42", firstName: "Jane", lastName: "Doe", parentRepDid: null, email: null },
    ]);
  });

  it("fails when the source fails, and doesn't cache the failure", async () => {
    const source = vi.fn().mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce(ROWS);
    const genealogy = createGenealogy({ source, cacheTtlMs: 60_000 });
    await expect(genealogy.loadDownline("PAYER")).rejects.toThrow("down");
    expect(await genealogy.loadDownline("PAYER")).toHaveLength(2);
  });

  it("rejects a source that doesn't return an array", async () => {
    const genealogy = createGenealogy({ source: async () => ({ Result: [] }) as unknown as DownlineSourceRow[] });
    await expect(genealogy.loadDownline("PAYER")).rejects.toMatchObject({ code: "UPSTREAM_ERROR" });
  });

  it("enriches all members in one call; ByDesign's values win, enrichment only fills gaps", async () => {
    const enrich = vi.fn(async () => ({
      "1937650": { email: "kim@example.com", firstName: "Kimberly" },
      R2: { email: "sam@example.com" },
    }));
    const { genealogy } = setup(ROWS, { enrich });
    const members = await genealogy.loadDownline("PAYER");
    expect(enrich).toHaveBeenCalledTimes(1);
    expect(members[0]).toMatchObject({ repDid: "1937650", firstName: "Kim", email: "kim@example.com" });
    expect(members[1]).toMatchObject({ repDid: "R2", email: "sam@example.com" });
  });
});

describe("searchDownline", () => {
  it("finds a member by RepDID, email or either name order, without calling the source again", async () => {
    const enrich = async () => ({ "1937650": { email: "kim@example.com" } });
    const { source, genealogy } = setup(ROWS, { enrich });
    await genealogy.loadDownline("PAYER");

    const ids = async (q: string) => (await genealogy.searchDownline("PAYER", q)).map((m) => m.repDid);
    expect(await ids("1937650")).toEqual(["1937650"]);
    expect(await ids("kim@example")).toEqual(["1937650"]);
    expect(await ids("lee sam")).toEqual(["R2"]);
    expect(await ids("SAM LEE")).toEqual(["R2"]);
    expect(source).toHaveBeenCalledTimes(1);
  });

  it("returns the whole downline, without the searching rep, for an empty query", async () => {
    const { genealogy } = setup();
    expect((await genealogy.searchDownline("PAYER", "  ")).map((m) => m.repDid)).toEqual(["1937650", "R2"]);
  });
});

describe("findDownlineMember", () => {
  it("returns a member only when the source returned it", async () => {
    const { genealogy } = setup();
    expect(await genealogy.findDownlineMember("PAYER", "R2")).toMatchObject({ repDid: "R2" });
    expect(await genealogy.findDownlineMember("PAYER", "NOT-MINE")).toBeNull();
    expect(await genealogy.findDownlineMember("PAYER", "PAYER")).toBeNull();
    expect(await genealogy.findDownlineMember("PAYER", "")).toBeNull();
  });

  it("fails instead of falling back when the source is down", async () => {
    const genealogy = createGenealogy({ source: async () => { throw new Error("down"); } });
    await expect(genealogy.findDownlineMember("PAYER", "R2")).rejects.toThrow("down");
  });
});

describe("warm", () => {
  it("loads each rep once and reports failures instead of throwing", async () => {
    const source = vi.fn(async (repDid: string) => {
      if (repDid === "BAD") throw new Error("down");
      return ROWS;
    });
    const genealogy = createGenealogy({ source, cacheTtlMs: 60_000 });
    const result = await genealogy.warm(["PAYER", "BAD", "R2"]);
    expect(result.ok).toEqual([{ repDid: "PAYER", size: 2 }, { repDid: "R2", size: 2 }]);
    expect(result.failed).toEqual([{ repDid: "BAD", code: "INTERNAL" }]);
    await genealogy.loadDownline("PAYER");
    expect(source).toHaveBeenCalledTimes(3);
  });
});

describe("toTree / splitRepName", () => {
  it("nests members under their parent and puts unknown parents under the root", async () => {
    const rows = [
      { RepDID: "A", RepName: "A, A", ParentRepDID: "ROOT" },
      { RepDID: "B", RepName: "B, B", ParentRepDID: "A" },
      { RepDID: "C", RepName: "C, C" },
    ];
    const { genealogy } = setup(rows);
    const tree = toTree("ROOT", await genealogy.loadDownline("ROOT"));
    expect(tree.map((n) => n.member.repDid)).toEqual(["A", "C"]);
    expect(tree[0].children.map((n) => n.member.repDid)).toEqual(["B"]);
  });

  it("splits names", () => {
    expect(splitRepName("Test, Sam")).toEqual({ firstName: "Sam", lastName: "Test" });
    expect(splitRepName("Test Company")).toEqual({ firstName: null, lastName: "Test Company" });
    expect(splitRepName("")).toEqual({ firstName: null, lastName: null });
  });
});
