import { describe, expect, it } from "vitest";
import { safeReturnTo } from "../returnTo";

describe("safeReturnTo", () => {
  it("accepts app-relative paths with a query", () => {
    expect(safeReturnTo("/orders?x=1")).toBe("/orders?x=1");
    expect(safeReturnTo("/dashboard")).toBe("/dashboard");
  });

  it("drops the fragment", () => {
    expect(safeReturnTo("/orders#top")).toBe("/orders");
  });

  it.each([
    ["absolute URL", "https://evil.com"],
    ["protocol-relative", "//evil.com"],
    ["backslash", "/\\evil.com"],
    ["backslash after slash", "/\\/evil.com"],
    ["newline", "/orders\n"],
    ["NUL", "/orders\u0000"],
    ["tab", "/\t/evil.com"],
    ["empty", ""],
    ["relative", "orders"],
    ["javascript", "javascript:alert(1)"],
  ])("rejects %s", (_label, value) => {
    expect(safeReturnTo(value)).toBeNull();
  });

  it("rejects non-strings", () => {
    expect(safeReturnTo(undefined)).toBeNull();
    expect(safeReturnTo(null)).toBeNull();
    expect(safeReturnTo(["/orders"])).toBeNull();
  });
});
