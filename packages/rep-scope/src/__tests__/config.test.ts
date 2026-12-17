import { describe, expect, it } from "vitest";
import { scopeConfig } from "../config";

describe("scopeConfig", () => {
  it("defaults to the whole downline and no admins", () => {
    const config = scopeConfig({});
    expect(config.treeRule).toBe("any");
    expect(config.adminRepDids.size).toBe(0);
  });

  it("reads the tree rule and the admin list", () => {
    const config = scopeConfig({ REP_SCOPE_TREE_RULE: " Direct ", REP_SCOPE_ADMIN_REP_DIDS: " 100, 200 ,," });
    expect(config.treeRule).toBe("direct");
    expect([...config.adminRepDids]).toEqual(["100", "200"]);
  });

  it("refuses an unknown tree rule instead of guessing", () => {
    expect(() => scopeConfig({ REP_SCOPE_TREE_RULE: "all" })).toThrow(/REP_SCOPE_TREE_RULE/);
  });

  it("adds brand placeholders to the defaults", () => {
    const config = scopeConfig({}, { placeholders: [/^XX-/] });
    expect(config.placeholders.some((p) => p.test("XX-123"))).toBe(true);
    expect(config.placeholders.some((p) => p.test("unknown"))).toBe(true);
  });
});
