import { describe, expect, it } from "vitest";
import { createDevSession, devLoginRepDid, devSessionsAllowed } from "../dev";
import { readSession, sessionCookie } from "../session";
import { testSettings } from "./helpers";

describe("devLoginRepDid", () => {
  it("is on only under next dev with DEV_LOGIN_REP_DID set", () => {
    expect(devLoginRepDid({ NODE_ENV: "development", DEV_LOGIN_REP_DID: " 1939099 " })).toBe("1939099");
    expect(devLoginRepDid({ NODE_ENV: "development" })).toBeNull();
  });

  it.each(["production", "test", undefined])("is off when NODE_ENV is %s, whatever DEV_LOGIN_REP_DID says", (NODE_ENV) => {
    expect(devLoginRepDid({ NODE_ENV, DEV_LOGIN_REP_DID: "1939099" })).toBeNull();
  });

  it("is on in a deployment only with DEV_LOGIN_ENABLED=1", () => {
    expect(devLoginRepDid({ NODE_ENV: "production", DEV_LOGIN_ENABLED: "1", DEV_LOGIN_REP_DID: "1939099" })).toBe("1939099");
    expect(devLoginRepDid({ NODE_ENV: "production", DEV_LOGIN_ENABLED: "1" })).toBeNull();
    expect(devLoginRepDid({ NODE_ENV: "production", DEV_LOGIN_ENABLED: "true", DEV_LOGIN_REP_DID: "1939099" })).toBeNull();
  });

  it("allows dev sessions with DEV_LOGIN_ENABLED=1", () => {
    expect(devSessionsAllowed({ NODE_ENV: "production", DEV_LOGIN_ENABLED: "1" })).toBe(true);
    expect(devSessionsAllowed({ NODE_ENV: "production" })).toBe(false);
  });

  it("ignores a value that isn't a RepDID", () => {
    expect(devLoginRepDid({ NODE_ENV: "development", DEV_LOGIN_REP_DID: "../admin" })).toBeNull();
  });
});

describe("dev sessions", () => {
  const settings = testSettings();
  const value = sessionCookie(settings, createDevSession("1939099", { firstName: "Test" })).value;

  it("are rejected unless the caller allows them", async () => {
    expect(await readSession(settings, value)).toBeNull();
    expect(await readSession(settings, value, { allowDev: false })).toBeNull();
  });

  it("read with the rep and profile when allowed", async () => {
    expect(await readSession(settings, value, { allowDev: true })).toMatchObject({
      repDid: "1939099", firstName: "Test", lastName: null, loginMethod: "dev",
    });
  });
});
