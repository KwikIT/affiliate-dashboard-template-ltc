import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { OidcError } from "../errors";
import { buildAuthorizationUrl, buildEndSessionUrl, clearProviderCaches, getDiscovery, verifyIdToken, type Discovery } from "../provider";
import { codeChallenge, createTransaction } from "../transaction";
import { CLIENT_ID, startIdp, type TestIdp } from "./idp";

let idp: TestIdp;
let discovery: Discovery;
const NONCE = "nonce-1";

beforeAll(async () => {
  idp = await startIdp();
  clearProviderCaches();
  discovery = await getDiscovery(idp.config);
});
afterAll(() => idp.close());

async function verifyError(token: string, config = idp.config, nonce = NONCE): Promise<OidcError> {
  const err = await verifyIdToken(discovery, config, token, nonce).catch((e) => e);
  expect(err).toBeInstanceOf(OidcError);
  return err;
}

describe("verifyIdToken", () => {
  it("accepts a good token", async () => {
    const claims = await verifyIdToken(discovery, idp.config, await idp.sign({ nonce: NONCE, external_id: "D100" }), NONCE);
    expect(claims.external_id).toBe("D100");
  });

  it("rejects a wrong iss", async () => {
    const err = await verifyError(await idp.sign({ nonce: NONCE }, { iss: "https://evil.example" }));
    expect(err.code).toBe("verify");
    expect(err.detail.claim).toBe("iss");
  });

  it("rejects a wrong aud and reports the aud it received", async () => {
    const err = await verifyError(await idp.sign({ nonce: NONCE }, { aud: "someone-else" }));
    expect(err.detail).toMatchObject({ claim: "aud", receivedAud: "someone-else", expectedAud: [CLIENT_ID] });
  });

  it("accepts aud equal to the extra audience", async () => {
    const config = { ...idp.config, extraAudiences: ["extra-aud"] };
    await expect(verifyIdToken(discovery, config, await idp.sign({ nonce: NONCE }, { aud: "extra-aud" }), NONCE)).resolves.toBeTruthy();
  });

  it("still accepts the client id when an extra audience is set", async () => {
    const config = { ...idp.config, extraAudiences: ["extra-aud"] };
    await expect(verifyIdToken(discovery, config, await idp.sign({ nonce: NONCE }), NONCE)).resolves.toBeTruthy();
  });

  it("rejects a missing nonce", async () => {
    expect((await verifyError(await idp.sign({}))).detail.failure).toBe("nonce");
  });

  it("rejects a mismatched nonce", async () => {
    expect((await verifyError(await idp.sign({ nonce: "other" }))).detail.failure).toBe("nonce");
  });

  it("rejects an expired token", async () => {
    const err = await verifyError(await idp.sign({ nonce: NONCE }, { expSecondsFromNow: -3600 }));
    expect(err.detail.failure).toBe("ERR_JWT_EXPIRED");
  });

  it("rejects a token signed by another key", async () => {
    const other = await startIdp();
    try {
      const err = await verifyError(await other.sign({ nonce: NONCE }, { iss: idp.issuer }));
      expect(err.code).toBe("verify");
    } finally {
      await other.close();
    }
  });

  it("rejects an unsigned token", async () => {
    const header = Buffer.from(JSON.stringify({ alg: "none" })).toString("base64url");
    const body = Buffer.from(JSON.stringify({ iss: idp.issuer, aud: CLIENT_ID, nonce: NONCE, exp: Math.floor(Date.now() / 1000) + 300 })).toString("base64url");
    await verifyError(`${header}.${body}.`);
  });
});

describe("getDiscovery", () => {
  it("reports an unreachable or incomplete IdP as a provider failure", async () => {
    const down = await getDiscovery({ discoveryUrl: "http://127.0.0.1:1/.well-known/openid-configuration" }).catch((e) => e);
    expect(down).toBeInstanceOf(OidcError);
    expect(down.code).toBe("provider");
    const missing = await getDiscovery({ discoveryUrl: `${idp.url}/nope` }).catch((e) => e);
    expect(missing.code).toBe("provider");
  });
});

describe("buildAuthorizationUrl", () => {
  it("sends code flow with PKCE S256, state and nonce, and no prompt", () => {
    const txn = createTransaction(idp.config.redirectUri!, "/orders");
    const url = new URL(buildAuthorizationUrl(discovery, idp.config, txn));
    expect(url.origin + url.pathname).toBe(`${idp.url}/auth`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: "code",
      client_id: CLIENT_ID,
      redirect_uri: idp.config.redirectUri,
      scope: "openid profile email",
      state: txn.state,
      nonce: txn.nonce,
      code_challenge: codeChallenge(txn.verifier),
      code_challenge_method: "S256",
    });
  });
});

describe("buildEndSessionUrl", () => {
  it("includes id_token_hint and the post-logout URI", () => {
    const url = new URL(buildEndSessionUrl(discovery, CLIENT_ID, "https://backoffice.example/login?signedout=1", "id.token.value")!);
    expect(url.searchParams.get("id_token_hint")).toBe("id.token.value");
    expect(url.searchParams.get("post_logout_redirect_uri")).toBe("https://backoffice.example/login?signedout=1");
    expect(url.searchParams.get("client_id")).toBe(CLIENT_ID);
  });

  it("is null when the IdP has no end_session_endpoint", () => {
    expect(buildEndSessionUrl({ ...discovery, end_session_endpoint: undefined }, CLIENT_ID, "https://x/login", null)).toBeNull();
  });
});
