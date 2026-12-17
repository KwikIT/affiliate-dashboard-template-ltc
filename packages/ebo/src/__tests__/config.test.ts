import { describe, expect, it } from "vitest";
import { eboConfig, enrollmentBaseUrl, enrollTargetFor } from "../config";

describe("enrollment base URL", () => {
  it("prefers the admin setting, then ENROLLMENT_BASE_URL", () => {
    const env = { ENROLLMENT_BASE_URL: "https://shop.example.com/pages/enroll" };
    expect(enrollmentBaseUrl(" https://admin.example.com/join ", env)).toBe("https://admin.example.com/join");
    expect(enrollmentBaseUrl("", env)).toBe("https://shop.example.com/pages/enroll");
    expect(enrollmentBaseUrl(null, env)).toBe("https://shop.example.com/pages/enroll");
    expect(enrollmentBaseUrl(null, {})).toBeNull();
  });

  it("fails loudly on a URL that isn't absolute http(s)", () => {
    expect(() => enrollmentBaseUrl("shop.example.com", {})).toThrow(/admin setting/);
    expect(() => enrollmentBaseUrl(null, { ENROLLMENT_BASE_URL: "/pages/enroll" })).toThrow(/ENROLLMENT_BASE_URL/);
  });

  it("is null (not configured) when neither is set", () => {
    expect(eboConfig({})).toBeNull();
    expect(eboConfig({}, { enrollBaseUrl: "https://admin.example.com/join" })).toEqual({ enrollBaseUrl: "https://admin.example.com/join", linkStyle: "store", enrollUrlsByMarket: {} });
  });

  it("picks the market's own store page, else the base URL in its link style", () => {
    const config = eboConfig({ ENROLLMENT_BASE_URL: "https://enroll.example.com/", ENROLLMENT_LINK_STYLE: "enroll-app", ENROLLMENT_BASE_URL_MY: "https://shop-my.example.com/pages/enroll" })!;
    expect(enrollTargetFor(config, "us")).toEqual({ url: "https://enroll.example.com/", style: "enroll-app" });
    expect(enrollTargetFor(config, "MY")).toEqual({ url: "https://shop-my.example.com/pages/enroll", style: "store" });
    const perMarket = eboConfig({ ENROLLMENT_BASE_URL: "https://shop-{market}.example.com/" })!;
    expect(enrollTargetFor(perMarket, "CA")?.url).toBe("https://shop-ca.example.com/");
    expect(enrollTargetFor(perMarket, "")).toBeNull();
  });

  it("throws on an unknown link style", () => {
    expect(() => eboConfig({ ENROLLMENT_BASE_URL: "https://e.example.com/", ENROLLMENT_LINK_STYLE: "magic" })).toThrow(/ENROLLMENT_LINK_STYLE/);
  });
});
