import { BffError } from "@kwikit/bff-core";
import { AuthRequiredError } from "@kwikit/oidc-session";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveRepDid } from "../resolve";
import { scopeFromSession } from "../scope";
import { config, testGenealogy } from "./helpers";

describe("resolveRepDid", () => {
  afterEach(() => vi.restoreAllMocks());

  it("returns the session's RepDID, trimmed", () => {
    expect(resolveRepDid({ repDid: " 1939099 " }, config())).toBe("1939099");
  });

  it("asks for sign-in without a session", () => {
    expect(() => resolveRepDid(null, config())).toThrow(AuthRequiredError);
    expect(() => resolveRepDid(undefined, config())).toThrow(AuthRequiredError);
  });

  it.each(["", "   ", "null", "undefined", "UNKNOWN", "pending", "placeholder", "N/A", "0", "000", "---"])("rejects the placeholder %j", (repDid) => {
    expect(() => resolveRepDid({ repDid }, config())).toThrow(expect.objectContaining({ code: "FORBIDDEN" }));
  });

  it.each(["rep@example.com", "1 2", "x".repeat(33), "<script>"])("rejects the malformed %j", (repDid) => {
    expect(() => resolveRepDid({ repDid }, config())).toThrow(BffError);
  });

  it("rejects the brand's auto-generated IDs", () => {
    const brand = config({}, { placeholders: [/^XX-/] });
    expect(() => resolveRepDid({ repDid: "XX-4f2a91" }, brand)).toThrow(expect.objectContaining({ code: "FORBIDDEN" }));
    expect(resolveRepDid({ repDid: "1939099" }, brand)).toBe("1939099");
  });

  it("logs a rejection without the value", () => {
    vi.stubEnv("LOG_LEVEL", "warn");
    const write = vi.spyOn(console, "log").mockImplementation(() => {});
    expect(() => resolveRepDid({ repDid: "rep@example.com" }, config())).toThrow();
    vi.unstubAllEnvs();
    const line = String(write.mock.calls[0][0]);
    expect(JSON.parse(line)).toMatchObject({ level: "warn", event: "scope.rep_rejected", reason: "malformed" });
    expect(line).not.toContain("example.com");
  });

  it("is what scopeFromSession uses", () => {
    const deps = { genealogy: testGenealogy().genealogy, config: config() };
    expect(scopeFromSession({ repDid: " A " }, deps).self).toBe("A");
    expect(() => scopeFromSession({ repDid: "pending" }, deps)).toThrow(BffError);
  });
});
