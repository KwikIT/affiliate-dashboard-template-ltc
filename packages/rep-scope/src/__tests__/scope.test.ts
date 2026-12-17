import { BffError } from "@kwikit/bff-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { assertInScope, canAccess, guardAdminPrefix, isAdminPath, requireAdmin, scopeFor, type Access } from "../scope";
import { config, failingGenealogy, flatGenealogy, scopeOf, testGenealogy } from "./helpers";

const forbidden = expect.objectContaining({ code: "FORBIDDEN", status: 403 });

describe("scope", () => {
  afterEach(() => vi.restoreAllMocks());

  it("knows who the rep is and whether they're an admin", () => {
    expect(scopeOf("A")).toMatchObject({ self: "A", isAdmin: false, treeRule: "any" });
    expect(scopeOf("ADMIN").isAdmin).toBe(true);
  });

  it("loads the downline lazily, once per request, for any number of checks", async () => {
    const { genealogy, calls } = testGenealogy();
    const loadDownline = vi.spyOn(genealogy, "loadDownline");
    const scope = scopeFor("A", { genealogy, config: config() });
    expect(loadDownline).not.toHaveBeenCalled();
    await Promise.all(["B1", "B2", "B3", "C1", "B1"].map((target) => canAccess(scope, target)));
    await scope.downlineIds();
    expect(loadDownline).toHaveBeenCalledTimes(1);
    expect(calls).toEqual(["A"]);
  });

  it("doesn't load the downline for own-only checks", async () => {
    const { genealogy, calls } = testGenealogy();
    const scope = scopeFor("A", { genealogy, config: config() });
    await assertInScope(scope, "A", "own");
    expect(calls).toEqual([]);
  });

  // "Log in as A, request B": every access shape, every kind of target.
  const matrix: [string, string, Access, boolean][] = [
    ["own data", "A", "own", true],
    ["own data", "A", "downline", true],
    ["a direct recruit's data, own only", "B1", "own", false],
    ["a direct recruit's data", "B1", "downline", true],
    ["a deeper rep's data", "B3", "downline", true],
    ["another rep's downline", "C1", "downline", false],
    ["another rep", "C", "downline", false],
    ["an unknown rep", "NOPE", "downline", false],
    ["a blank target", "  ", "downline", false],
    ["admin data", "A", "admin", false],
    ["admin data about anyone", "C1", "admin", false],
  ];
  it.each(matrix)("rep A requesting %s (%s, %s) → allowed: %s", async (_label, target, access, allowed) => {
    const scope = scopeOf("A");
    expect(await canAccess(scope, target, access)).toBe(allowed);
    if (allowed) await expect(assertInScope(scope, target, access)).resolves.toBe(target.trim());
    else await expect(assertInScope(scope, target, access)).rejects.toThrow(forbidden);
  });

  it("gives admins anyone's data only on admin access, nothing extra otherwise", async () => {
    const scope = scopeOf("ADMIN");
    expect(await canAccess(scope, "C1", "admin")).toBe(true);
    expect(await canAccess(scope, "C1", "downline")).toBe(false);
    expect(await canAccess(scope, "C1", "own")).toBe(false);
  });

  it("logs every refusal with both RepDIDs", async () => {
    vi.stubEnv("LOG_LEVEL", "warn");
    const write = vi.spyOn(console, "log").mockImplementation(() => {});
    await expect(assertInScope(scopeOf("A"), "C1")).rejects.toThrow();
    vi.unstubAllEnvs();
    expect(JSON.parse(String(write.mock.calls[0][0]))).toMatchObject({ event: "scope.refused", repDid: "A", targetRepDid: "C1", access: "downline" });
  });

  it("fails as an upstream error, never as allowed or forbidden, when ByDesign is down", async () => {
    const scope = scopeFor("A", { genealogy: failingGenealogy(), config: config() });
    const error = await assertInScope(scope, "B1").catch((err) => err);
    expect(error).not.toMatchObject({ code: "FORBIDDEN" });
    expect(error).toBeInstanceOf(Error);
  });

  it("retries a failed downline load on the next call", async () => {
    let fail = true;
    const genealogy = { loadDownline: vi.fn(async () => (fail ? Promise.reject(new Error("down")) : [{ repDid: "B1", firstName: null, lastName: null, parentRepDid: "A", email: null }])) };
    const scope = scopeFor("A", { genealogy, config: config() });
    await expect(scope.downlineIds()).rejects.toThrow();
    fail = false;
    expect([...(await scope.downlineIds())]).toEqual(["B1"]);
  });

  describe("direct-only tree rule", () => {
    it("sees direct recruits, not deeper reps", async () => {
      const scope = scopeOf("A", { REP_SCOPE_TREE_RULE: "direct" });
      expect([...(await scope.downlineIds())].sort()).toEqual(["B1", "B2"]);
      await expect(assertInScope(scope, "B3")).rejects.toThrow(forbidden);
    });

    it("sees nobody, and logs it, when the source doesn't say who the parent is", async () => {
      vi.stubEnv("LOG_LEVEL", "warn");
      const write = vi.spyOn(console, "log").mockImplementation(() => {});
      const scope = scopeOf("A", { REP_SCOPE_TREE_RULE: "direct" }, flatGenealogy().genealogy);
      expect((await scope.downlineIds()).size).toBe(0);
      vi.unstubAllEnvs();
      expect(JSON.parse(String(write.mock.calls[0][0]))).toMatchObject({ event: "scope.tree_unknown", repDid: "A", members: 3 });
    });
  });
});

describe("admin guard", () => {
  it("requireAdmin refuses non-admins with 403", () => {
    expect(() => requireAdmin(scopeOf("A"))).toThrow(forbidden);
    expect(() => requireAdmin(scopeOf("ADMIN"))).not.toThrow();
  });

  it.each([
    ["/api/admin", true],
    ["/api/admin/users", true],
    ["/api/admin/", true],
    ["/api/administer", false],
    ["/api/orders", false],
  ])("%s is under the admin prefix: %s", (path, expected) => {
    expect(isAdminPath(path)).toBe(expected);
  });

  it("guards only the admin prefix", () => {
    expect(() => guardAdminPrefix("/api/admin/users", scopeOf("A"))).toThrow(BffError);
    expect(() => guardAdminPrefix("/api/orders", scopeOf("A"))).not.toThrow();
    expect(() => guardAdminPrefix("/admin/users", scopeOf("ADMIN"), "/admin/")).not.toThrow();
  });
});
