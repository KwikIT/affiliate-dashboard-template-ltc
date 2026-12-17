import { describe, expect, it } from "vitest";
import { byDesignConfig } from "../config";

const base = {
  BYDESIGN_API_BASE_URL: "https://webapi.bydesign.com/NewULifeSandbox/",
  BYDESIGN_API_USERNAME: "api-user",
  BYDESIGN_API_PASSWORD: "pw",
};

describe("byDesignConfig", () => {
  it("reads the default account and trims the trailing slash", () => {
    expect(byDesignConfig(undefined, base)).toEqual({ market: "default", baseUrl: "https://webapi.bydesign.com/NewULifeSandbox", username: "api-user", password: "pw" });
  });

  it("uses a market's own account when all three of its variables are set", () => {
    const env = { ...base, BYDESIGN_CN_API_BASE_URL: "https://webapi.bydesign.com/NULCN", BYDESIGN_CN_API_USERNAME: "cn", BYDESIGN_CN_API_PASSWORD: "cnpw" };
    expect(byDesignConfig("cn", env)).toMatchObject({ market: "CN", baseUrl: "https://webapi.bydesign.com/NULCN", username: "cn" });
  });

  it("falls back to the default account for a market without its own", () => {
    expect(byDesignConfig("US", base)).toMatchObject({ market: "default", username: "api-user" });
  });

  it("returns null when credentials are missing", () => {
    expect(byDesignConfig(undefined, { BYDESIGN_API_BASE_URL: base.BYDESIGN_API_BASE_URL })).toBeNull();
  });

  it("refuses plain http to a remote host, since basic auth would travel unencrypted", () => {
    expect(() => byDesignConfig(undefined, { ...base, BYDESIGN_API_BASE_URL: "http://webapi.bydesign.com/NewULifeSandbox" })).toThrow(/https/);
  });
});
