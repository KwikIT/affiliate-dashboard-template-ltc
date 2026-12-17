import { describe, expect, it } from "vitest";
import { oidcConfig, sessionSecret } from "../config";

const base = {
  OIDC_DISCOVERY_URL: "https://login.example/.well-known/openid-configuration",
  OIDC_CLIENT_ID: "backoffice",
  OIDC_CLIENT_SECRET: "s3cret",
};
const pinned = {
  OIDC_REDIRECT_URI: "https://backoffice.example/api/auth/callback",
  OIDC_POST_LOGOUT_REDIRECT_URI: "https://backoffice.example/login?signedout=1",
};

describe("oidcConfig", () => {
  it("returns null with no env vars, as in CI", () => {
    expect(oidcConfig({})).toBeNull();
    expect(sessionSecret({})).toBeNull();
  });

  it("reads the settings with defaults for claims and scopes", () => {
    expect(oidcConfig({ ...base, ...pinned })).toEqual({
      discoveryUrl: base.OIDC_DISCOVERY_URL,
      clientId: "backoffice",
      clientSecret: "s3cret",
      redirectUri: pinned.OIDC_REDIRECT_URI,
      postLogoutRedirectUri: pinned.OIDC_POST_LOGOUT_REDIRECT_URI,
      extraAudiences: [],
      repDidClaim: "external_id",
      scopes: "openid profile email",
    });
  });

  it("derives the discovery URL from OIDC_ISSUER", () => {
    const { OIDC_DISCOVERY_URL: _drop, ...rest } = base;
    expect(oidcConfig({ ...rest, OIDC_ISSUER: "https://login.example/realms/nul/" })?.discoveryUrl).toBe("https://login.example/realms/nul/.well-known/openid-configuration");
  });

  it("reads overrides, with a comma-separated audience list", () => {
    const c = oidcConfig({ ...base, OIDC_EXTRA_AUDIENCE: "aud-2, aud-3", OIDC_CLAIM_REP_DID: "rep" });
    expect(c).toMatchObject({ extraAudiences: ["aud-2", "aud-3"], repDidClaim: "rep" });
  });

  it("refuses sub as the RepDID claim", () => {
    expect(() => oidcConfig({ ...base, OIDC_CLAIM_REP_DID: "sub" })).toThrow(/sub/);
  });

  it("requires pinned redirect URIs in production", () => {
    expect(oidcConfig({ ...base, NODE_ENV: "production" })).toBeNull();
    expect(oidcConfig({ ...base, NODE_ENV: "production", OIDC_REDIRECT_URI: pinned.OIDC_REDIRECT_URI })).toBeNull();
    expect(oidcConfig({ ...base, ...pinned, NODE_ENV: "production" })).not.toBeNull();
  });

  it("lets development derive the redirect URIs from the request", () => {
    expect(oidcConfig({ ...base, NODE_ENV: "development" })).toMatchObject({ redirectUri: null, postLogoutRedirectUri: null });
  });

  it("refuses plain http to a remote host", () => {
    expect(() => oidcConfig({ ...base, OIDC_DISCOVERY_URL: "http://login.example/.well-known/openid-configuration" })).toThrow(/https/);
    expect(() => oidcConfig({ ...base, OIDC_REDIRECT_URI: "http://backoffice.example/api/auth/callback" })).toThrow(/https/);
    expect(oidcConfig({ ...base, OIDC_REDIRECT_URI: "http://localhost:3000/api/auth/callback" })).not.toBeNull();
  });
});
