import { generateKeyPairSync, verify, type KeyObject } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { json, startServer, text, type TestServer } from "@kwikit/bff-core/testing";
import { createNetFiWalletClient, netFiWalletConfig, normalizePem, signIssuerToken, type NetFiWalletConfig } from "..";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const PEM = privateKey.export({ type: "pkcs8", format: "pem" }).toString();

let server: TestServer | undefined;
afterEach(async () => { await server?.close(); server = undefined; vi.restoreAllMocks(); vi.unstubAllEnvs(); });

const config = (baseUrl: string, portalUrl = baseUrl): NetFiWalletConfig => ({ baseUrl, portalUrl, issuerApiCode: "ISSUER-1", privateKey });
const client = (url: string, cacheTtlMs = 0) => createNetFiWalletClient(config(url), { cacheTtlMs, sleep: async () => {} });

function readBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve) => { let raw = ""; req.on("data", (c) => (raw += c)); req.on("end", () => resolve(JSON.parse(raw))); });
}

function decode(jwt: string, key: KeyObject = publicKey) {
  const [h, p, s] = jwt.split(".");
  return {
    header: JSON.parse(Buffer.from(h, "base64url").toString()),
    payload: JSON.parse(Buffer.from(p, "base64url").toString()),
    valid: verify("sha512", Buffer.from(`${h}.${p}`), key, Buffer.from(s, "base64url")),
  };
}

describe("netFiWalletConfig", () => {
  const env = { NETFI_WALLET_API_URL: "https://wallet.example.com/", NETFI_WALLET_ISSUER_API_CODE: "ISSUER-1", NETFI_WALLET_ISSUER_PRIVATE_KEY: PEM };

  it("is null until all three vars are set", () => {
    expect(netFiWalletConfig({})).toBeNull();
    expect(netFiWalletConfig({ ...env, NETFI_WALLET_ISSUER_PRIVATE_KEY: "" })).toBeNull();
  });

  it("reads the vars and trims the trailing slash", () => {
    expect(netFiWalletConfig(env)).toMatchObject({ baseUrl: "https://wallet.example.com", issuerApiCode: "ISSUER-1" });
  });

  it("uses the API URL for the portal unless NETFI_WALLET_PORTAL_URL is set", () => {
    expect(netFiWalletConfig(env)?.portalUrl).toBe("https://wallet.example.com");
    expect(netFiWalletConfig({ ...env, NETFI_WALLET_PORTAL_URL: "https://portal.example.com/" })?.portalUrl).toBe("https://portal.example.com");
    expect(() => netFiWalletConfig({ ...env, NETFI_WALLET_PORTAL_URL: "http://portal.example.com" })).toThrow(/https/);
  });

  it("accepts a PEM pasted on one line, with \\n escapes or spaces", () => {
    expect(netFiWalletConfig({ ...env, NETFI_WALLET_ISSUER_PRIVATE_KEY: PEM.replace(/\n/g, "\\n") })).not.toBeNull();
    expect(netFiWalletConfig({ ...env, NETFI_WALLET_ISSUER_PRIVATE_KEY: PEM.replace(/\n/g, " ") })).not.toBeNull();
    expect(normalizePem(PEM.replace(/\n/g, " "))).toBe(PEM);
  });

  it("throws on a bad key without echoing it, and on plain http", () => {
    expect(() => netFiWalletConfig({ ...env, NETFI_WALLET_ISSUER_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----\nnot-a-key\n-----END PRIVATE KEY-----" }))
      .toThrow(/^NETFI_WALLET_ISSUER_PRIVATE_KEY is not a valid PEM private key$/);
    expect(() => netFiWalletConfig({ ...env, NETFI_WALLET_API_URL: "http://wallet.example.com" })).toThrow(/https/);
  });
});

describe("signIssuerToken", () => {
  it("signs an RS512 JWT with NetFi's issuer, the API code as sub and a 50-minute lifetime", () => {
    const { header, payload, valid } = decode(signIssuerToken({ issuerApiCode: "ISSUER-1", privateKey }, 1_700_000_000));
    expect(header).toEqual({ alg: "RS512", typ: "JWT" });
    expect(payload).toEqual({ sub: "ISSUER-1", iss: "moola-buisness", iat: 1_700_000_000, exp: 1_700_003_000 });
    expect(valid).toBe(true);
  });
});

describe("findClients", () => {
  it("POSTs /api/admin/clients with the issuer token and both lookup fields", async () => {
    let body: unknown;
    server = await startServer(async (req, res) => { body = await readBody(req); json(res, 200, { status: 1, data: [], error: null }); });
    await client(server.url).findClients({ externalId: " 1939099 " });
    const req = server.requests[0];
    expect(req.method).toBe("POST");
    expect(req.url).toBe("/api/admin/clients");
    expect(body).toEqual({ email: null, external_id: "1939099" });
    const auth = String(req.headers.authorization);
    expect(auth.startsWith("Token ")).toBe(true);
    expect(decode(auth.slice(6)).valid).toBe(true);
  });

  it("maps wallet holders and drops rows without a uuid", async () => {
    server = await startServer((_req, res) => json(res, 200, { status: 1, error: null, data: [
      { uuid: "w-1", external_id: 1939099, email: "Rep@Example.com", first_name: "Test" },
      { external_id: "1939100" },
    ] }));
    expect(await client(server.url).findClients({ email: "rep@example.com" })).toEqual([{ uuid: "w-1", externalId: "1939099", email: "rep@example.com" }]);
  });

  it("refuses an empty query without calling NetFi", async () => {
    server = await startServer((_req, res) => json(res, 200, { status: 1, data: [] }));
    await expect(client(server.url).findClients({ email: " ", externalId: null })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(server.requests).toHaveLength(0);
  });

  it.each([
    [401, "UPSTREAM_DENIED"],
    [403, "UPSTREAM_DENIED"],
    [400, "UPSTREAM_ERROR"],
  ])("maps HTTP %i to %s", async (status, code) => {
    server = await startServer((_req, res) => json(res, status, { status: 0, error: "nope" }));
    await expect(client(server.url).findClients({ externalId: "1" })).rejects.toMatchObject({ code });
  });

  it("treats a 404 as no holders", async () => {
    server = await startServer((_req, res) => json(res, 404, { status: 0 }));
    expect(await client(server.url).findClients({ externalId: "1" })).toEqual([]);
  });

  it("rejects an answer that isn't status 1 with a data array", async () => {
    server = await startServer((_req, res, n) => (n === 1 ? json(res, 200, { status: 0, data: null, error: "x" }) : text(res, 200, "<html>")));
    await expect(client(server.url).findClients({ externalId: "1" })).rejects.toMatchObject({ code: "UPSTREAM_ERROR" });
    await expect(client(server.url).findClients({ externalId: "1" })).rejects.toMatchObject({ code: "UPSTREAM_ERROR" });
  });

  it("never logs response bodies", async () => {
    vi.stubEnv("LOG_LEVEL", "debug");
    const lines: string[] = [];
    vi.spyOn(console, "log").mockImplementation((line) => { lines.push(String(line)); });
    vi.spyOn(console, "error").mockImplementation((line) => { lines.push(String(line)); });
    server = await startServer((_req, res) => json(res, 200, { status: 1, data: [{ uuid: "secret-wallet", email: "pii@example.com" }] }));
    await client(server.url).findClients({ email: "pii@example.com" });
    expect(lines.join("\n")).not.toMatch(/secret-wallet|pii@example\.com/);
  });
});

describe("walletUuidForRep", () => {
  it("returns the wallet whose external_id is exactly the RepDID", async () => {
    server = await startServer((_req, res) => json(res, 200, { status: 1, data: [{ uuid: "other", external_id: "19390990" }, { uuid: "w-1", external_id: "1939099" }] }));
    expect(await client(server.url).walletUuidForRep("1939099")).toBe("w-1");
  });

  it("is null when NetFi has no wallet for the rep, or only near matches", async () => {
    server = await startServer((_req, res, n) => json(res, 200, { status: 1, data: n === 1 ? [] : [{ uuid: "w-x", external_id: "R1939099" }] }));
    const wallet = client(server.url);
    expect(await wallet.walletUuidForRep("1939099")).toBeNull();
    expect(await wallet.walletUuidForRep("1939099")).toBeNull();
  });

  it("is null, with a log line, when two wallets claim the same RepDID", async () => {
    vi.stubEnv("LOG_LEVEL", "warn");
    const warn = vi.spyOn(console, "log").mockImplementation(() => {});
    server = await startServer((_req, res) => json(res, 200, { status: 1, data: [{ uuid: "w-1", external_id: "7" }, { uuid: "w-2", external_id: "7" }] }));
    expect(await client(server.url).walletUuidForRep("7")).toBeNull();
    expect(warn.mock.calls.flat().join("\n")).toContain("netfi_wallet.ambiguous_rep");
  });

  it("caches hits but not misses", async () => {
    // Rep 1 has a wallet; rep 2 doesn't.
    server = await startServer((_req, res) => json(res, 200, { status: 1, data: [{ uuid: "w-1", external_id: "1" }] }));
    const wallet = client(server.url, 60_000);
    await wallet.walletUuidForRep("1");
    await wallet.walletUuidForRep("1");
    expect(server.requests).toHaveLength(1);
    await wallet.walletUuidForRep("2");
    await wallet.walletUuidForRep("2");
    expect(server.requests).toHaveLength(3);
  });

  it("throws when NetFi is down, so callers can tell that from \"no wallet\"", async () => {
    server = await startServer((_req, res) => json(res, 503, {}));
    await expect(client(server.url).walletUuidForRep("1")).rejects.toMatchObject({ code: "UPSTREAM_UNAVAILABLE" });
  });
});

describe("ssoLoginUrl", () => {
  it("POSTs /login/token on the portal with the issuer token and builds the ssologin link", async () => {
    const bodies: unknown[] = [];
    server = await startServer(async (req, res) => { bodies.push(await readBody(req)); json(res, 200, { status: 1, data: { access_token: "tok-1" }, error: null }); });
    const wallet = createNetFiWalletClient(config("https://api.invalid", server.url), { sleep: async () => {} });
    expect(await wallet.ssoLoginUrl("uuid-1")).toBe(`${server.url}/#/ssologin/tok-1`);
    expect(server.requests[0].url).toBe("/login/token");
    expect(bodies).toEqual([{ uuid: "uuid-1" }]);
    expect(decode(server.requests[0].headers.authorization!.replace(/^Token /, "")).valid).toBe(true);
  });

  it("never retries: a second attempt would mint a second token", async () => {
    server = await startServer((_req, res) => json(res, 503, {}));
    await expect(client(server.url).ssoLoginUrl("uuid-1")).rejects.toMatchObject({ code: "UPSTREAM_UNAVAILABLE" });
    expect(server.requests).toHaveLength(1);
  });

  it("rejects an answer without an access_token, and an empty uuid without calling NetFi", async () => {
    server = await startServer((_req, res) => json(res, 200, { status: 1, data: {}, error: null }));
    await expect(client(server.url).ssoLoginUrl("uuid-1")).rejects.toMatchObject({ code: "UPSTREAM_ERROR" });
    await expect(client(server.url).ssoLoginUrl(" ")).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(server.requests).toHaveLength(1);
  });

  it("never logs the token or the link", async () => {
    vi.stubEnv("LOG_LEVEL", "debug");
    const out = vi.spyOn(console, "log").mockImplementation(() => {});
    server = await startServer((_req, res) => json(res, 200, { status: 1, data: { access_token: "secret-token-xyz" }, error: null }));
    await client(server.url).ssoLoginUrl("uuid-1");
    expect(out.mock.calls.flat().join("\n")).not.toContain("secret-token-xyz");
  });
});

describe("walletSsoUrl (GET /wallet/sso)", () => {
  async function netFi(clients: Record<string, unknown>[]) {
    const bodies: Record<string, unknown>[] = [];
    server = await startServer(async (req, res) => {
      const body = (await readBody(req)) as Record<string, unknown>;
      bodies.push(body);
      if (req.url === "/login/token") return json(res, 200, { status: 1, data: { access_token: `tok-${String(body.uuid)}` }, error: null });
      const hits = clients.filter((c) => (body.external_id && c.external_id === body.external_id) || (body.email && c.email === body.email));
      json(res, 200, { status: 1, data: hits, error: null });
    });
    return bodies;
  }

  it("signs the rep in to the wallet whose external_id is their RepDID", async () => {
    await netFi([{ uuid: "w-rep", external_id: "1939099", email: "rep@example.com" }]);
    expect(await client(server!.url).walletSsoUrl({ repDid: "1939099", email: "rep@example.com" })).toBe(`${server!.url}/#/ssologin/tok-w-rep`);
  });

  it("falls back to an exact email match when no wallet carries the RepDID", async () => {
    const bodies = await netFi([{ uuid: "w-mail", external_id: "R1939099", email: "rep@example.com" }]);
    expect(await client(server!.url).walletSsoUrl({ repDid: "1939099", email: "Rep@Example.com" })).toBe(`${server!.url}/#/ssologin/tok-w-mail`);
    expect(bodies[1]).toEqual({ email: "rep@example.com", external_id: null });
  });

  it("is null, without minting a token, when NetFi has no wallet for the rep", async () => {
    await netFi([{ uuid: "w-other", external_id: "555", email: "someone@example.com" }]);
    expect(await client(server!.url).walletSsoUrl({ repDid: "1939099", email: "rep@example.com" })).toBeNull();
    expect(await client(server!.url).walletSsoUrl({ repDid: "1939099" })).toBeNull();
    expect(server!.requests.map((r) => r.url)).not.toContain("/login/token");
  });
});
