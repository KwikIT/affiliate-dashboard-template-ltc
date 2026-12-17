import { describe, expect, it } from "vitest";
import { SIGNED_VALUE_PATTERN } from "../cookies";
import type { RevocationStore } from "../revocation";
import { clearSessionCookies, createSession, decodeSession, encodeSession, idTokenCookie, readSession, revokeSession, sessionCookie } from "../session";
import { DEFAULT_SESSION_MAX_AGE_MS, sessionSettings } from "../settings";
import { encodeSigned } from "../signed";
import { testSettings, TEST_SECRET as SECRET } from "./helpers";

const identity = { repDid: "D100", email: "rep@example.com", firstName: "Alex", lastName: "Morgan" };

describe("session cookie", () => {
  it("round-trips", async () => {
    const settings = testSettings();
    const session = createSession(identity);
    const c = sessionCookie(settings, session);
    expect(await readSession(settings, c.value)).toEqual(session);
    expect(session).toMatchObject({ ...identity, loginMethod: "sso" });
    expect(c).toMatchObject({ name: "nul_session", httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 12 * 60 * 60 });
  });

  it("takes its name and TTL from the settings", async () => {
    const settings = testSettings({ cookieName: "ava_sess", maxAgeMs: 60 * 60 * 1000 });
    const now = Date.now();
    const c = sessionCookie(settings, createSession(identity, now));
    expect(c).toMatchObject({ name: "ava_sess", maxAge: 3600 });
    expect(idTokenCookie(settings, "t").name).toBe("ava_sess_idt");
    expect(await readSession(settings, c.value, { now: now + 59 * 60 * 1000 })).not.toBeNull();
    expect(await readSession(settings, c.value, { now: now + 61 * 60 * 1000 })).toBeNull();
  });

  it("defaults to a 12-hour session named \"session\"", () => {
    const settings = sessionSettings({ secret: SECRET, revocations: testSettings().revocations, secure: false });
    expect(settings).toMatchObject({ maxAgeMs: DEFAULT_SESSION_MAX_AGE_MS, authPath: "/api/auth" });
    expect(settings.cookies).toEqual({ session: "session", idToken: "session_idt", transaction: "session_txn", silentGuard: "session_silent" });
  });

  it("refuses an unset secret or a bad TTL when building the settings", () => {
    const revocations = testSettings().revocations;
    expect(() => sessionSettings({ secret: "", revocations, secure: true })).toThrow(/SESSION_SECRET/);
    expect(() => sessionSettings({ secret: SECRET, revocations, secure: true, maxAgeMs: 0 })).toThrow(RangeError);
  });

  it("keeps the shape middleware gates on", () => {
    expect(encodeSession(createSession(identity), SECRET)).toMatch(SIGNED_VALUE_PATTERN);
  });

  it("rejects tampering", () => {
    const settings = testSettings();
    const [payload, sig] = encodeSession(createSession(identity), SECRET).split(".");
    const forged = encodeSigned({ ...createSession(identity), repDid: "D999" }, "attacker-secret").split(".")[0];
    expect(decodeSession(`${forged}.${sig}`, settings)).toBeNull();
    expect(decodeSession(`${payload}.${sig.slice(0, -2)}AA`, settings)).toBeNull();
    expect(decodeSession(encodeSession(createSession(identity), SECRET), { ...settings, secret: "other-secret" })).toBeNull();
  });

  it.each([
    ["repDid as a number", { repDid: 100 }],
    ["repDid null", { repDid: null }],
    ["email as an object", { email: { a: 1 } }],
    ["firstName missing", { firstName: undefined }],
    ["iat as a string", { iat: String(Date.now()) }],
    ["empty jti", { jti: "" }],
    ["another login method", { loginMethod: "manual" }],
  ])("rejects %s", (_label, override) => {
    expect(decodeSession(encodeSigned({ ...createSession(identity), ...override }, SECRET), testSettings())).toBeNull();
  });

  it("can't be created without a RepDID", () => {
    expect(() => createSession({ ...identity, repDid: "" })).toThrow(/RepDID/);
  });

  it("scopes the ID-token cookie to the auth path and clears both cookies on their own paths", () => {
    const settings = testSettings();
    expect(idTokenCookie(settings, "t")).toMatchObject({ name: "nul_session_idt", path: "/api/auth", httpOnly: true, maxAge: 12 * 60 * 60 });
    expect(clearSessionCookies(settings).map((c) => [c.name, c.path, c.maxAge])).toEqual([["nul_session", "/", 0], ["nul_session_idt", "/api/auth", 0]]);
  });
});

describe("revocation", () => {
  it("refuses a revoked jti on the next read", async () => {
    const settings = testSettings();
    const value = sessionCookie(settings, createSession(identity)).value;
    expect(await readSession(settings, value)).not.toBeNull();
    await revokeSession(settings, value);
    expect(await readSession(settings, value)).toBeNull();
  });

  it("only refuses the revoked session, not the rep's other sessions", async () => {
    const settings = testSettings();
    const phone = sessionCookie(settings, createSession(identity)).value;
    const laptop = sessionCookie(settings, createSession(identity)).value;
    await revokeSession(settings, phone);
    expect(await readSession(settings, laptop)).not.toBeNull();
  });

  it("keeps the revocation for as long as the session could still be used", async () => {
    const calls: [string, number][] = [];
    const store: RevocationStore = { isRevoked: async () => false, revoke: async (jti, ttl) => { calls.push([jti, ttl]); } };
    const settings = testSettings({ revocations: store });
    const now = Date.now();
    const session = createSession(identity, now - 60 * 60 * 1000);
    await revokeSession(settings, sessionCookie(settings, session).value, now);
    expect(calls).toEqual([[session.jti, DEFAULT_SESSION_MAX_AGE_MS - 60 * 60 * 1000]]);
  });

  it("fails open when the store is down, and revoking doesn't throw", async () => {
    const down: RevocationStore = { isRevoked: () => Promise.reject(new Error("ECONNREFUSED")), revoke: () => Promise.reject(new Error("ECONNREFUSED")) };
    const settings = testSettings({ revocations: down });
    const value = sessionCookie(settings, createSession(identity)).value;
    await expect(revokeSession(settings, value)).resolves.toBeUndefined();
    expect(await readSession(settings, value)).not.toBeNull();
  });

  it("ignores garbage on logout", async () => {
    await expect(revokeSession(testSettings(), "not-a-cookie")).resolves.toBeUndefined();
    await expect(revokeSession(testSettings(), undefined)).resolves.toBeUndefined();
  });
});
