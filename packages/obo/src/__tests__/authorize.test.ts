import { afterEach, describe, expect, it, vi } from "vitest";
import { authorizeObo, isBlockedStatus, type DownlineLookup } from "../authorize";
import { failingDownline, flatDownline, testDownline } from "./helpers";

describe("authorizeObo", () => {
  afterEach(() => vi.restoreAllMocks());

  it("allows anyone in the payer's downline, at any depth", async () => {
    const { genealogy } = testDownline();
    const direct = await authorizeObo(genealogy, "PAYER", "R2");
    const deep = await authorizeObo(genealogy, "PAYER", " R3 ");
    expect(direct).toMatchObject({ ok: true, member: { repDid: "R2", firstName: "Wei", lastName: "Li" } });
    expect(deep).toMatchObject({ ok: true, member: { repDid: "R3" } });
  });

  it.each([
    ["someone else's downline", "PAYER", "X1", "not_in_downline"],
    ["an unknown rep", "PAYER", "NOPE", "not_in_downline"],
    ["the payer themself", "PAYER", "PAYER", "self"],
    ["no target", "PAYER", "", "not_in_downline"],
    ["no payer", null, "R2", "no_payer"],
    ["a blank payer", "  ", "R2", "no_payer"],
  ])("refuses %s", async (_label, payer, target, reason) => {
    const { genealogy } = testDownline();
    expect(await authorizeObo(genealogy, payer, target)).toEqual({ ok: false, reason });
  });

  it("refuses a blocked or unknown rep status when statuses are checked", async () => {
    const statuses: Record<string, string | null> = { R1: "Active", R2: "Pre-Cancellation", R3: null };
    const { genealogy } = testDownline();
    const lookup: DownlineLookup = {
      findDownlineMember: async (payer, target) => {
        const member = await genealogy.findDownlineMember(payer, target);
        return member && { ...member, status: statuses[member.repDid] };
      },
    };
    const blockedStatuses = ["Call Customer Service", "Pre-cancellation", "Suspended"];
    expect(await authorizeObo(lookup, "PAYER", "R1", { blockedStatuses })).toMatchObject({ ok: true });
    expect(await authorizeObo(lookup, "PAYER", "R2", { blockedStatuses })).toEqual({ ok: false, reason: "status_blocked" });
    expect(await authorizeObo(lookup, "PAYER", "R3", { blockedStatuses })).toEqual({ ok: false, reason: "status_unknown" });
    // Not checked without a list.
    expect(await authorizeObo(lookup, "PAYER", "R2")).toMatchObject({ ok: true });
  });

  it("matches statuses ignoring case, spaces and dashes", () => {
    expect(isBlockedStatus("CALL_CUSTOMER_SERVICE", ["Call Customer Service"])).toBe(true);
    expect(isBlockedStatus("suspended ", ["Suspended"])).toBe(true);
    expect(isBlockedStatus("Active", ["Suspended"])).toBe(false);
    expect(isBlockedStatus("", ["Suspended"])).toBe(false);
  });

  it("logs every refusal with both RepDIDs", async () => {
    // Tests run with LOG_LEVEL=error; raise it so bff-core's log writes the warning.
    vi.stubEnv("LOG_LEVEL", "warn");
    const write = vi.spyOn(console, "log").mockImplementation(() => {});
    const { genealogy } = testDownline();
    await authorizeObo(genealogy, "PAYER", "X1");
    vi.unstubAllEnvs();
    const line = JSON.parse(String(write.mock.calls[0][0]));
    expect(line).toMatchObject({ level: "warn", event: "obo.refused", reason: "not_in_downline", payerRepDid: "PAYER", targetRepDid: "X1" });
  });

  it("loads the downline once for repeated checks", async () => {
    const { genealogy, calls } = testDownline();
    await authorizeObo(genealogy, "PAYER", "R1");
    await authorizeObo(genealogy, "PAYER", "R2");
    expect(calls).toEqual(["PAYER"]);
  });

  it("throws instead of answering when the downline can't be loaded", async () => {
    await expect(authorizeObo(failingDownline(), "PAYER", "R2")).rejects.toThrow();
  });

  describe("direct-only tree rule", () => {
    it("allows direct recruits and refuses deeper reps", async () => {
      const { genealogy } = testDownline();
      expect(await authorizeObo(genealogy, "PAYER", "R1", { treeRule: "direct" })).toMatchObject({ ok: true });
      expect(await authorizeObo(genealogy, "PAYER", "R3", { treeRule: "direct" })).toEqual({ ok: false, reason: "not_direct" });
    });

    it("refuses everyone when the source doesn't say who the parent is", async () => {
      expect(await authorizeObo(flatDownline(), "PAYER", "R1", { treeRule: "direct" })).toEqual({ ok: false, reason: "tree_unknown" });
    });
  });
});
