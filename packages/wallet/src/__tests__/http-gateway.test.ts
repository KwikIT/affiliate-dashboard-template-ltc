import type { IncomingMessage } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { json, startServer, text, type TestServer } from "@kwikit/bff-core/testing";
import { createHttpWalletGateway, httpWalletGatewayConfig, type HttpWalletGatewayConfig } from "..";

let server: TestServer | undefined;
afterEach(async () => { await server?.close(); server = undefined; vi.restoreAllMocks(); });

const LINK = "https://portal.example.com/#/ssologin/tok&refreshToken=ref";

function config(url: string, over: Partial<HttpWalletGatewayConfig> = {}): HttpWalletGatewayConfig {
  return { baseUrl: url, tokenUrl: `${url}/oauth/token`, clientId: "cid", clientSecret: "secret", ssoPath: "/uwallet/login/{email}", repPath: "/uwallet/rep/{uuid}", portalOrigins: [], ...over };
}
const gw = (url: string, over: Partial<HttpWalletGatewayConfig> = {}, now?: () => number) =>
  createHttpWalletGateway(config(url, over), { sleep: async () => {}, now });

type Route = (req: IncomingMessage, res: Parameters<typeof json>[0], n: number) => void;
function routes(api: Route, tokens: { n: number } = { n: 0 }): Route {
  return (req, res, n) => {
    if (req.url === "/oauth/token") { tokens.n++; return json(res, 200, { access_token: `T${tokens.n}`, token_type: "bearer", expires_in: 3600 }); }
    api(req, res, n);
  };
}

describe("httpWalletGatewayConfig", () => {
  const env = { WALLET_GATEWAY_URL: "https://gw.example.com/api/", WALLET_GATEWAY_TOKEN_URL: "https://gw.example.com/oauth/token", WALLET_GATEWAY_CLIENT_ID: "id", WALLET_GATEWAY_CLIENT_SECRET: "s", WALLET_GATEWAY_SSO_PATH: "/uwallet/login/{email}" };
  it("is null until the required vars are set, and reads them", () => {
    expect(httpWalletGatewayConfig({})).toBeNull();
    expect(httpWalletGatewayConfig({ ...env, WALLET_GATEWAY_CLIENT_SECRET: "" })).toBeNull();
    expect(httpWalletGatewayConfig({ ...env, WALLET_PORTAL_ORIGINS: "https://portal.example.com/x, https://p2.example.com" }))
      .toMatchObject({ baseUrl: "https://gw.example.com/api", repPath: null, portalOrigins: ["https://portal.example.com", "https://p2.example.com"] });
  });
  it("throws on http, a path without placeholders, or a rep path without {uuid}", () => {
    expect(() => httpWalletGatewayConfig({ ...env, WALLET_GATEWAY_URL: "http://gw.example.com" })).toThrow(/https/);
    expect(() => httpWalletGatewayConfig({ ...env, WALLET_GATEWAY_SSO_PATH: "/uwallet/login" })).toThrow(/\{email\}/);
    expect(() => httpWalletGatewayConfig({ ...env, WALLET_GATEWAY_REP_PATH: "/uwallet/rep" })).toThrow(/\{uuid\}/);
  });
});

describe("createHttpWalletGateway.ssoUrl", () => {
  it("gets a client_credentials token with Basic auth, then GETs the filled path with the bearer", async () => {
    server = await startServer(routes((req, res) => json(res, 200, { url: LINK })));
    expect(await gw(server.url).ssoUrl({ repDid: "1", email: "a+b@example.com" })).toBe(LINK);
    const [tokenReq, ssoReq] = server.requests;
    expect(tokenReq.method).toBe("POST");
    expect(tokenReq.headers.authorization).toBe(`Basic ${Buffer.from("cid:secret").toString("base64")}`);
    expect(ssoReq.url).toBe("/uwallet/login/a%2Bb%40example.com");
    expect(ssoReq.headers.authorization).toBe("Bearer T1");
  });

  it("handles a double-encoded answer and keeps the fragment as is", async () => {
    server = await startServer(routes((req, res) => text(res, 200, JSON.stringify(JSON.stringify({ url: LINK })))));
    expect(await gw(server.url).ssoUrl({ repDid: "1", email: "a@b.c" })).toBe(LINK);
  });

  it("reuses the token until it expires", async () => {
    let t = 0;
    const tokens = { n: 0 };
    server = await startServer(routes((req, res) => json(res, 200, { url: LINK }), tokens));
    const g = gw(server.url, {}, () => t);
    await g.ssoUrl({ repDid: "1", email: "a@b.c" });
    await g.ssoUrl({ repDid: "1", email: "a@b.c" });
    expect(tokens.n).toBe(1);
    t = 3600_000;
    await g.ssoUrl({ repDid: "1", email: "a@b.c" });
    expect(tokens.n).toBe(2);
  });

  it("drops the token and retries once on 401, then gives up with UPSTREAM_DENIED", async () => {
    const tokens = { n: 0 };
    server = await startServer(routes((req, res) => (req.headers.authorization === "Bearer T1" ? json(res, 401, {}) : json(res, 200, { url: LINK })), tokens));
    expect(await gw(server.url).ssoUrl({ repDid: "1", email: "a@b.c" })).toBe(LINK);
    expect(tokens.n).toBe(2);
    await server.close();
    server = await startServer(routes((req, res) => json(res, 401, {})));
    await expect(gw(server.url).ssoUrl({ repDid: "1", email: "a@b.c" })).rejects.toMatchObject({ code: "UPSTREAM_DENIED" });
  });

  it("is null on 404, an empty body or a missing identity value; never retries SSO on 5xx", async () => {
    server = await startServer(routes((req, res) => json(res, 404, {})));
    expect(await gw(server.url).ssoUrl({ repDid: "1", email: "a@b.c" })).toBeNull();
    expect(await gw(server.url).ssoUrl({ repDid: "1", email: null })).toBeNull();
    await server.close();
    server = await startServer(routes((req, res) => text(res, 200, "")));
    expect(await gw(server.url).ssoUrl({ repDid: "1", email: "a@b.c" })).toBeNull();
    await server.close();
    server = await startServer(routes((req, res) => json(res, 503, {})));
    await expect(gw(server.url).ssoUrl({ repDid: "1", email: "a@b.c" })).rejects.toMatchObject({ code: "UPSTREAM_UNAVAILABLE" });
    expect(server.requests.filter((r) => r.url !== "/oauth/token")).toHaveLength(1);
  });

  it("refuses an unusable answer or a link outside the portal origins, without logging it", async () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    server = await startServer(routes((req, res) => json(res, 200, { message: "ok" })));
    await expect(gw(server.url).ssoUrl({ repDid: "1", email: "a@b.c" })).rejects.toMatchObject({ code: "UPSTREAM_ERROR" });
    await server.close();
    server = await startServer(routes((req, res) => json(res, 200, { url: LINK })));
    await expect(gw(server.url, { portalOrigins: ["https://other.example.com"] }).ssoUrl({ repDid: "1", email: "a@b.c" })).rejects.toMatchObject({ code: "UPSTREAM_ERROR" });
    expect(spy.mock.calls.join("\n")).not.toContain("tok&refreshToken");
  });

  it("fills {repDid} when the path uses it", async () => {
    server = await startServer(routes((req, res) => json(res, 200, { url: LINK })));
    await gw(server.url, { ssoPath: "/wallet/sso/{repDid}" }).ssoUrl({ repDid: "R 1", email: null });
    expect(server.requests[1].url).toBe("/wallet/sso/R%201");
  });
});

describe("createHttpWalletGateway.repDidForWallet", () => {
  it("maps a wallet uuid to a RepDID with tolerant parsing; null on 404", async () => {
    server = await startServer(routes((req, res) => (req.url === "/uwallet/rep/u-1" ? json(res, 200, { items: [{ rep_did: "1939099" }] }) : json(res, 404, {}))));
    const g = gw(server.url);
    expect(await g.repDidForWallet!("u-1")).toBe("1939099");
    expect(await g.repDidForWallet!("u-2")).toBeNull();
  });

  it("isn't offered without a rep path", async () => {
    expect(gw("https://gw.example.com", { repPath: null }).repDidForWallet).toBeUndefined();
  });
});
