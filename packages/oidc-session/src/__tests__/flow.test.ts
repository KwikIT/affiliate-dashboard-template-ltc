import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { completeLogin, logoutUrl, startLogin } from "../flow";
import { AuthRequiredError, requireAuth } from "../requireAuth";
import { revokeSession, sessionCookie } from "../session";
import { transactionCookie } from "../transaction";
import { clearProviderCaches } from "../provider";
import { createTransaction, type Transaction } from "../transaction";
import { encodeSigned } from "../signed";
import { startIdp, type TestIdp } from "./idp";
import { testSettings } from "./helpers";

const settings = testSettings();

let idp: TestIdp;
let txn: Transaction;
let cookie: string;

beforeAll(async () => { idp = await startIdp(); });
afterAll(() => idp.close());
beforeEach(() => {
  clearProviderCaches();
  txn = createTransaction(idp.config.redirectUri!, "/orders?x=1");
  cookie = encodeSigned(txn, settings.secret);
});

const callbackParams = (extra: Record<string, string> = {}) => new URLSearchParams({ code: "auth-code", state: txn.state, ...extra });

async function respondWithToken(claims: Record<string, unknown>) {
  idp.respondWith(200, { id_token: await idp.sign({ nonce: txn.nonce, ...claims }), access_token: "at", token_type: "Bearer" });
}

describe("startLogin", () => {
  it("returns the IdP URL and a transaction bound to it", async () => {
    const { url, transaction } = await startLogin(idp.config, idp.config.redirectUri!, "/orders");
    const u = new URL(url);
    expect(u.searchParams.get("state")).toBe(transaction.state);
    expect(u.searchParams.get("nonce")).toBe(transaction.nonce);
    expect(transaction.returnTo).toBe("/orders");
  });
});

describe("completeLogin", () => {
  it("builds the session from a verified token and returns to the saved page", async () => {
    await respondWithToken({ external_id: "D100", email: "rep@example.com", given_name: "Alex", family_name: "Morgan" });
    const result = await completeLogin(idp.config, settings, callbackParams(), cookie);
    expect(result).toMatchObject({ ok: true, returnTo: "/orders?x=1", redirectUri: idp.config.redirectUri });
    if (!result.ok) return;
    expect(result.session).toMatchObject({ repDid: "D100", email: "rep@example.com", firstName: "Alex", lastName: "Morgan", loginMethod: "sso" });
    expect(result.idToken.split(".")).toHaveLength(3);

    const sent = idp.tokenRequests.at(-1)!;
    expect(Object.fromEntries(sent)).toEqual({
      grant_type: "authorization_code",
      code: "auth-code",
      redirect_uri: idp.config.redirectUri,
      client_id: idp.config.clientId,
      client_secret: idp.config.clientSecret,
      code_verifier: txn.verifier,
    });
  });

  it("returns to /dashboard when no page was saved", async () => {
    txn = createTransaction(idp.config.redirectUri!, null);
    await respondWithToken({ external_id: "D100" });
    const result = await completeLogin(idp.config, settings, callbackParams(), encodeSigned(txn, settings.secret));
    expect(result).toMatchObject({ ok: true, returnTo: "/dashboard" });
  });

  it("re-validates return_to on the callback", async () => {
    // Only possible with the signing secret, but checked anyway.
    txn = { ...createTransaction(idp.config.redirectUri!, null), returnTo: "//evil.com" };
    await respondWithToken({ external_id: "D100" });
    const result = await completeLogin(idp.config, settings, callbackParams(), encodeSigned(txn, settings.secret));
    expect(result).toMatchObject({ ok: true, returnTo: "/dashboard" });
  });

  it("reason=provider when the IdP returns an error, without exchanging a code", async () => {
    const before = idp.tokenRequests.length;
    const result = await completeLogin(idp.config, settings, callbackParams({ error: "access_denied", error_description: "user said no" }), cookie);
    expect(result).toMatchObject({ ok: false, code: "provider", detail: { providerError: "access_denied" } });
    expect(JSON.stringify(result)).not.toContain("user said no");
    expect(idp.tokenRequests.length).toBe(before);
  });

  it("reason=session when the transaction cookie is missing", async () => {
    expect(await completeLogin(idp.config, settings, callbackParams(), undefined)).toMatchObject({ ok: false, code: "session" });
  });

  it("reason=session when the transaction cookie has expired", async () => {
    const late = txn.iat + 11 * 60 * 1000;
    expect(await completeLogin(idp.config, settings, callbackParams(), cookie, late)).toMatchObject({ ok: false, code: "session" });
  });

  it("reason=session on a state mismatch", async () => {
    expect(await completeLogin(idp.config, settings, callbackParams({ state: "forged" }), cookie)).toMatchObject({ ok: false, code: "session", reason: "state mismatch" });
  });

  it("reason=session when the code is missing", async () => {
    expect(await completeLogin(idp.config, settings, new URLSearchParams({ state: txn.state }), cookie)).toMatchObject({ ok: false, code: "session" });
  });

  it("reason=verify when the token fails verification", async () => {
    idp.respondWith(200, { id_token: await idp.sign({ nonce: "someone-elses-nonce", external_id: "D100" }) });
    expect(await completeLogin(idp.config, settings, callbackParams(), cookie)).toMatchObject({ ok: false, code: "verify" });
  });

  it("reason=verify when the token endpoint refuses the code, and the body is not kept", async () => {
    idp.respondWith(400, { error: "invalid_grant", leaked: "secret-echo" });
    const result = await completeLogin(idp.config, settings, callbackParams(), cookie);
    expect(result).toMatchObject({ ok: false, code: "verify", detail: { status: 400 } });
    expect(JSON.stringify(result)).not.toContain("secret-echo");
  });

  it("reason=no_rep when the token has no RepDID, and logs claim names but not values", async () => {
    await respondWithToken({ sub: "idp-user-id", email: "rep@example.com" });
    const result = await completeLogin(idp.config, settings, callbackParams(), cookie);
    expect(result).toMatchObject({ ok: false, code: "no_rep" });
    expect(JSON.stringify(result)).not.toContain("idp-user-id");
    expect(JSON.stringify(result)).not.toContain("rep@example.com");
  });

  it("never logs the code or the token in a failure", async () => {
    idp.respondWith(200, { id_token: await idp.sign({ nonce: "wrong" }) });
    const result = await completeLogin(idp.config, settings, callbackParams(), cookie);
    expect(JSON.stringify(result)).not.toContain("auth-code");
    expect(JSON.stringify(result)).not.toMatch(/eyJ/);
  });
});

describe("logoutUrl", () => {
  const postLogout = "https://backoffice.example/login?signedout=1";

  it("goes to the IdP end-session endpoint with id_token_hint", async () => {
    const { url, fallback } = await logoutUrl(idp.config, postLogout, "id.token");
    expect(fallback).toBeNull();
    expect(new URL(url).searchParams.get("id_token_hint")).toBe("id.token");
  });

  it("falls back to the post-logout URI when discovery fails", async () => {
    const config = { ...idp.config, discoveryUrl: "http://127.0.0.1:1/.well-known/openid-configuration" };
    expect(await logoutUrl(config, postLogout, "id.token")).toEqual({ url: postLogout, fallback: "provider" });
  });

  it("falls back to the post-logout URI when the IdP has no end_session_endpoint", async () => {
    const bare = await startIdp({ endSession: false });
    try {
      expect(await logoutUrl(bare.config, postLogout, null)).toEqual({ url: postLogout, fallback: "config" });
    } finally {
      await bare.close();
    }
  });
});

describe("brand RepDID resolver", () => {
  it("is used only when the RepDID claim is missing", async () => {
    const config = { ...idp.config, resolveRepDidFromClaims: async (c: Record<string, unknown>) => (c.email === "rep@example.com" ? "D777" : null) };
    await respondWithToken({ external_id: "D100", email: "rep@example.com" });
    expect(await completeLogin(config, settings, callbackParams(), cookie)).toMatchObject({ ok: true, session: { repDid: "D100" } });

    await respondWithToken({ email: "rep@example.com" });
    expect(await completeLogin(config, settings, callbackParams(), cookie)).toMatchObject({ ok: true, session: { repDid: "D777" } });
  });

  it("rejects the login when it finds nothing", async () => {
    await respondWithToken({ email: "someone@example.com" });
    const config = { ...idp.config, resolveRepDidFromClaims: () => null };
    expect(await completeLogin(config, settings, callbackParams(), cookie)).toMatchObject({ ok: false, code: "no_rep" });
  });

  it("rejects a RepDID equal to sub, so a resolver can't reintroduce the sub fallback", async () => {
    await respondWithToken({ sub: "idp-user-id" });
    const config = { ...idp.config, resolveRepDidFromClaims: (c: Record<string, unknown>) => c.sub as string };
    expect(await completeLogin(config, settings, callbackParams(), cookie)).toMatchObject({ ok: false, code: "no_rep", reason: "RepDID equals sub" });
  });
});

describe("silent SSO", () => {
  it("sends prompt=none and marks the transaction silent", async () => {
    const { url, transaction } = await startLogin(idp.config, idp.config.redirectUri!, "/orders", { silent: true });
    expect(new URL(url).searchParams.get("prompt")).toBe("none");
    expect(transaction.silent).toBe(true);
  });

  it("flags a failed silent attempt, keeping where the rep was going", async () => {
    const silentTxn = createTransaction(idp.config.redirectUri!, "/orders", { silent: true });
    const params = new URLSearchParams({ error: "login_required", state: silentTxn.state });
    const result = await completeLogin(idp.config, settings, params, encodeSigned(silentTxn, settings.secret));
    expect(result).toMatchObject({ ok: false, code: "provider", silent: true, returnTo: "/orders" });
  });

  it("doesn't flag an interactive failure as silent", async () => {
    const result = await completeLogin(idp.config, settings, callbackParams({ error: "access_denied" }), cookie);
    expect(result).toMatchObject({ ok: false, silent: false });
  });
});

describe("round trip", () => {
  it("login → callback → requireAuth → logout revokes → requireAuth refuses", async () => {
    const { transaction } = await startLogin(idp.config, idp.config.redirectUri!, "/orders");
    const txnCookie = transactionCookie(settings, transaction).value;
    idp.respondWith(200, { id_token: await idp.sign({ nonce: transaction.nonce, sub: "idp-user-id", external_id: "1939099" }) });

    const result = await completeLogin(idp.config, settings, new URLSearchParams({ code: "c", state: transaction.state }), txnCookie);
    if (!result.ok) throw new Error(`login failed: ${result.reason}`);
    const session = sessionCookie(settings, result.session).value;

    const auth = await requireAuth(settings, session);
    expect(auth.repDid).toBe("1939099");
    expect(auth.sessionUser.jti).toBe(result.session.jti);

    await revokeSession(settings, session);
    await expect(requireAuth(settings, session)).rejects.toBeInstanceOf(AuthRequiredError);
    await expect(requireAuth(settings, undefined)).rejects.toBeInstanceOf(AuthRequiredError);
  });
});
