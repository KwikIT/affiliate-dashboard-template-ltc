import { AuthRequiredError } from "@kwikit/oidc-session";
import { createGenealogy } from "@kwikit/bydesign-client/genealogy";
import { describe, expect, it, vi } from "vitest";

const source = vi.fn(async (repDid: string) => (repDid === "1001" ? [{ RepDID: "1002", RepName: "Two, Rep", ParentRepDID: "1001" }] : []));
vi.mock("@/server/bff/obo", () => {
  const genealogy = createGenealogy({ source: (repDid) => source(repDid) });
  return { oboGenealogy: () => genealogy };
});

const { newuScopeConfig, requestScope } = await import("../scope");

describe("requestScope", () => {
  it("scopes a valid session to its rep", async () => {
    const scope = requestScope({ repDid: " 1001 " });
    expect(scope.self).toBe("1001");
    expect([...(await scope.downlineIds())]).toEqual(["1002"]);
  });

  it("asks for sign-in without a session", () => {
    expect(() => requestScope(null)).toThrow(AuthRequiredError);
  });

  it.each(["MH-123", "mh-4f2a91", "pending", "0"])("refuses the placeholder %j with 403", (repDid) => {
    expect(() => requestScope({ repDid })).toThrow(expect.objectContaining({ code: "FORBIDDEN", status: 403 }));
  });

  it("doesn't touch ByDesign until the downline is needed", () => {
    source.mockClear();
    requestScope({ repDid: "1001" });
    expect(source).not.toHaveBeenCalled();
  });

  it("turns a bad REP_SCOPE_TREE_RULE into NOT_CONFIGURED", () => {
    expect(() => newuScopeConfig({ REP_SCOPE_TREE_RULE: "all" })).toThrow(expect.objectContaining({ code: "NOT_CONFIGURED" }));
  });
});
