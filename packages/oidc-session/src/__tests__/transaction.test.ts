import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { codeChallenge, createTransaction, decodeTransaction, TRANSACTION_MAX_AGE_MS, transactionCookie } from "../transaction";
import { encodeSigned } from "../signed";
import { testSettings } from "./helpers";

const settings = testSettings();
const SECRET = settings.secret;
const REDIRECT = "https://backoffice.example/api/auth/callback";

describe("transaction cookie", () => {
  it("round-trips", () => {
    const txn = createTransaction(REDIRECT, "/orders?x=1");
    const c = transactionCookie(settings, txn);
    expect(decodeTransaction(c.value, SECRET)).toEqual(txn);
    expect(c).toMatchObject({ name: "nul_session_txn", httpOnly: true, secure: true, sameSite: "lax", path: "/api/auth", maxAge: 600 });
  });

  it("cleans return_to when the transaction is created", () => {
    expect(createTransaction(REDIRECT, "//evil.com").returnTo).toBeNull();
  });

  it("uses fresh random state, nonce and verifier each time", () => {
    const a = createTransaction(REDIRECT, null);
    const b = createTransaction(REDIRECT, null);
    expect(a.state).not.toBe(b.state);
    expect(a.nonce).not.toBe(b.nonce);
    expect(a.verifier).not.toBe(b.verifier);
    expect(a.verifier.length).toBeGreaterThanOrEqual(43);
  });

  it("rejects a tampered payload or signature", () => {
    const value = transactionCookie(settings, createTransaction(REDIRECT, null)).value;
    const [payload, sig] = value.split(".");
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, "base64url").toString()), state: "x" })).toString("base64url");
    expect(decodeTransaction(`${forged}.${sig}`, SECRET)).toBeNull();
    expect(decodeTransaction(`${payload}.${sig.slice(0, -2)}AA`, SECRET)).toBeNull();
    expect(decodeTransaction(value, "other-secret")).toBeNull();
  });

  it("rejects one older than 10 minutes", () => {
    const now = Date.now();
    const value = encodeSigned(createTransaction(REDIRECT, null, { now }), SECRET);
    expect(decodeTransaction(value, SECRET, now + TRANSACTION_MAX_AGE_MS - 1)).not.toBeNull();
    expect(decodeTransaction(value, SECRET, now + TRANSACTION_MAX_AGE_MS + 1)).toBeNull();
  });

  it.each(["state", "nonce", "verifier", "redirectUri", "silent", "iat"])("rejects one missing %s", (field) => {
    const txn: Record<string, unknown> = { ...createTransaction(REDIRECT, null) };
    delete txn[field];
    expect(decodeTransaction(encodeSigned(txn, SECRET), SECRET)).toBeNull();
  });

  it("rejects garbage and an unset secret", () => {
    expect(decodeTransaction(undefined, SECRET)).toBeNull();
    expect(decodeTransaction("not-a-cookie", SECRET)).toBeNull();
    expect(decodeTransaction(encodeSigned("a string", SECRET), SECRET)).toBeNull();
    expect(decodeTransaction(encodeSigned(createTransaction(REDIRECT, null), SECRET), "")).toBeNull();
  });
});

describe("codeChallenge", () => {
  it("is base64url SHA-256 of the verifier (PKCE S256)", () => {
    expect(codeChallenge("abc")).toBe(createHash("sha256").update("abc").digest("base64url"));
    // RFC 7636 appendix B
    expect(codeChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });
});
