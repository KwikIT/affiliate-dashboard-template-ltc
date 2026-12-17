import { describe, expect, it } from "vitest";
import { authorizeEbo, searchSponsors } from "../authorize";
import { captureLogs, failingGenealogy, flatGenealogy, scopeOf, testGenealogy } from "./helpers";

describe("authorizeEbo", () => {
  it("allows the acting rep as their own sponsor", async () => {
    expect(await authorizeEbo(scopeOf("REP"), "REP")).toEqual({ ok: true, sponsor: { actingRepDid: "REP", sponsorRepDid: "REP", self: true } });
  });

  it("refuses a sponsor (the acting rep included) with a blocked or unknown status", async () => {
    const statuses: Record<string, string | null> = { REP: "Suspended", S1: "Active", S2: "Call Customer Service", S3: null };
    const check = { blockedStatuses: ["Call Customer Service", "Pre-cancellation", "Suspended"], statusOf: async (rep: string) => statuses[rep] ?? null };
    expect(await authorizeEbo(scopeOf("REP"), "S1", check)).toMatchObject({ ok: true });
    expect(await authorizeEbo(scopeOf("REP"), "S2", check)).toEqual({ ok: false, reason: "sponsor_status_blocked" });
    expect(await authorizeEbo(scopeOf("REP"), "REP", check)).toEqual({ ok: false, reason: "sponsor_status_blocked" });
    expect(await authorizeEbo(scopeOf("REP"), "S3", check)).toEqual({ ok: false, reason: "sponsor_status_unknown" });
    // Outside the downline is refused before any status lookup.
    expect(await authorizeEbo(scopeOf("REP"), "X1", { ...check, statusOf: async () => { throw new Error("not called"); } })).toEqual({ ok: false, reason: "not_in_downline" });
  });

  it("allows anyone in the acting rep's downline, at any depth", async () => {
    expect(await authorizeEbo(scopeOf("REP"), "S2")).toEqual({ ok: true, sponsor: { actingRepDid: "REP", sponsorRepDid: "S2", self: false } });
    expect(await authorizeEbo(scopeOf("REP"), " S3 ")).toMatchObject({ ok: true, sponsor: { sponsorRepDid: "S3" } });
  });

  it.each([
    ["someone else's downline", "X1", "not_in_downline"],
    ["an unknown rep", "NOPE", "not_in_downline"],
    ["another acting rep", "OTHER", "not_in_downline"],
    ["no sponsor", "", "no_sponsor"],
    ["a blank sponsor", "   ", "no_sponsor"],
    ["a missing sponsor", null, "no_sponsor"],
  ])("refuses %s", async (_label, sponsor, reason) => {
    expect(await authorizeEbo(scopeOf("REP"), sponsor)).toEqual({ ok: false, reason });
  });

  it("logs every refusal with the acting rep and the sponsor", async () => {
    const { lines } = await captureLogs(() => authorizeEbo(scopeOf("REP"), "X1"));
    expect(lines).toEqual([expect.objectContaining({ level: "warn", event: "ebo.refused", reason: "not_in_downline", repDid: "REP", sponsorRepDid: "X1" })]);
  });

  it("gives admins nothing extra", async () => {
    expect(await authorizeEbo(scopeOf("ADMIN"), "S1")).toEqual({ ok: false, reason: "not_in_downline" });
  });

  it("throws instead of answering when the downline can't be loaded", async () => {
    await expect(authorizeEbo(scopeOf("REP", {}, failingGenealogy()), "S1")).rejects.toThrow();
  });

  it("loads the downline once per scope", async () => {
    const { genealogy, calls } = testGenealogy();
    const scope = scopeOf("REP", {}, genealogy);
    await authorizeEbo(scope, "S1");
    await authorizeEbo(scope, "S2");
    expect(calls).toEqual(["REP"]);
  });

  describe("direct-only tree rule (REP_SCOPE_TREE_RULE=direct)", () => {
    it("allows direct recruits and refuses deeper reps", async () => {
      const scope = scopeOf("REP", { REP_SCOPE_TREE_RULE: "direct" });
      expect(await authorizeEbo(scope, "S1")).toMatchObject({ ok: true });
      expect(await authorizeEbo(scope, "S3")).toEqual({ ok: false, reason: "not_in_downline" });
    });

    it("still allows the acting rep, and refuses everyone else when the source has no parents", async () => {
      const scope = scopeOf("REP", { REP_SCOPE_TREE_RULE: "direct" }, flatGenealogy());
      expect(await authorizeEbo(scope, "REP")).toMatchObject({ ok: true });
      expect(await authorizeEbo(scope, "S1")).toEqual({ ok: false, reason: "not_in_downline" });
    });
  });
});

describe("searchSponsors", () => {
  it("searches the downline by name, email or RepDID", async () => {
    const { genealogy } = testGenealogy();
    expect((await searchSponsors(scopeOf("REP", {}, genealogy), genealogy, "wei")).map((m) => m.repDid)).toEqual(["S2"]);
    expect((await searchSponsors(scopeOf("REP", {}, genealogy), genealogy, "")).map((m) => m.repDid)).toEqual(["S1", "S2", "S3"]);
  });

  it("hides reps the tree rule doesn't allow", async () => {
    const { genealogy } = testGenealogy();
    const scope = scopeOf("REP", { REP_SCOPE_TREE_RULE: "direct" }, genealogy);
    expect((await searchSponsors(scope, genealogy, "")).map((m) => m.repDid)).toEqual(["S1", "S2"]);
  });

  it("caps the list", async () => {
    const { genealogy } = testGenealogy();
    expect(await searchSponsors(scopeOf("REP", {}, genealogy), genealogy, "", { limit: 1 })).toHaveLength(1);
  });

  it("throws when ByDesign fails, never an empty or fallback list", async () => {
    const genealogy = failingGenealogy();
    await expect(searchSponsors(scopeOf("REP", {}, genealogy), genealogy, "x")).rejects.toThrow();
  });
});
