import type { ServerResponse } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createByDesignClient } from "../client";
import { json, startServer, text, type TestServer } from "@kwikit/bff-core/testing";

// BD01 sandbox sample from F3, plus tax and bank fields the help page documents.
// The tax and bank values let the logging test prove response bodies never reach the logs.
const BD01 = {
  RepID: 1939099, RepDID: "1939099", FirstName: "Test", LastName: "Rep", Email: "rep@example.com", BillCountry: "China",
  SponsorRepDID: "1918963", SponsorRepCount: 12, RankTypeID: 5, RepStatusTypeID: 1, RepStatusType: "Active",
  UplineRepDID: "1939098", JoinDate: "2026-08-13T00:00:00", RepTypeID: 1, RenewalDate: "8/13/2026 12:00:00 AM",
  DefaultLocaleID: 27, PreferredCulture: 1, HasTaxID: true, RepEntityType: "Not Specified", LinkedCustomerDID: "",
  TaxID1: "123-45-6789", BonusAccountNumber: "000123456789", BonusRoutingNumber: "021000021",
};

let server: TestServer | undefined;
afterEach(async () => { await server?.close(); server = undefined; vi.restoreAllMocks(); });

const client = (url: string, cacheTtlMs = 0) =>
  createByDesignClient({ market: "default", baseUrl: url, username: "api-user", password: "s3cret-pw" }, { cacheTtlMs, sleep: async () => {} });

describe("ByDesign client: getRepInfo (BD01)", () => {
  it("calls api/user/rep/{repDID}/info with basic auth and asks for JSON", async () => {
    server = await startServer((_req, res) => json(res, 200, BD01));
    await client(server.url).getRepInfo("1939099");
    const req = server.requests[0];
    expect(req.url).toBe("/api/user/rep/1939099/info");
    expect(req.headers.authorization).toBe(`Basic ${Buffer.from("api-user:s3cret-pw").toString("base64")}`);
    expect(req.headers.accept).toBe("application/json");
  });

  it("returns the BD01 response as ByDesign sends it", async () => {
    server = await startServer((_req, res) => json(res, 200, BD01));
    expect(await client(server.url).getRepInfo("1939099")).toEqual(BD01);
  });

  it("caches a rep for the TTL", async () => {
    server = await startServer((_req, res) => json(res, 200, BD01));
    const bd = client(server.url, 60_000);
    await bd.getRepInfo("1939099");
    await bd.getRepInfo("1939099");
    expect(server.requests).toHaveLength(1);
  });

  it("rejects a malformed repDID without calling ByDesign", async () => {
    server = await startServer((_req, res) => json(res, 200, BD01));
    await expect(client(server.url).getRepInfo("../admin")).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(server.requests).toHaveLength(0);
  });

  it("never logs the password or the auth header", async () => {
    server = await startServer((_req, res) => json(res, 200, BD01));
    const lines: string[] = [];
    vi.spyOn(console, "log").mockImplementation((s: string) => { lines.push(s); });
    const previousLevel = process.env.LOG_LEVEL;
    process.env.LOG_LEVEL = "debug";
    try { await client(server.url).getRepInfo("1939099"); } finally { process.env.LOG_LEVEL = previousLevel; }
    const out = lines.join("\n");
    expect(lines.length).toBeGreaterThan(0);
    expect(out).not.toContain("s3cret-pw");
    expect(out).not.toContain(Buffer.from("api-user:s3cret-pw").toString("base64"));
    expect(out).not.toContain("123-45-6789");
  });
});

// Each case: what ByDesign sends, and the BffError we expect. All shapes were seen in the sandbox (F3).
type ErrorCase = [name: string, respond: (res: ServerResponse) => void, expected: Record<string, unknown>];

describe("ByDesign client: throttle", () => {
  it("waits for the throttle before every upstream call, not for cache hits", async () => {
    server = await startServer((_req, res) => json(res, 200, BD01));
    let slots = 0;
    const throttled = createByDesignClient(
      { market: "default", baseUrl: server.url, username: "u", password: "p" },
      { cacheTtlMs: 60_000, sleep: async () => {}, throttle: async () => { slots++; } },
    );
    await throttled.getRepInfo("1939099");
    await throttled.getRepInfo("1939099");
    await throttled.get("api/x");
    expect(slots).toBe(2);
  });

  it("makes no call when the throttle refuses", async () => {
    server = await startServer((_req, res) => json(res, 200, BD01));
    const refused = createByDesignClient(
      { market: "default", baseUrl: server.url, username: "u", password: "p" },
      { sleep: async () => {}, throttle: async () => { throw new Error("no slot"); } },
    );
    await expect(refused.getRepInfo("1939099")).rejects.toThrow("no slot");
    expect(server.requests).toHaveLength(0);
  });
});

describe("ByDesign client: errors (HTTP 200 does not mean success)", () => {
  const cases: ErrorCase[] = [
    ["plain-text 'cannot be found' (BD44)", (res) => text(res, 200, "The Rep DID entered cannot be found."), { code: "NOT_FOUND" }],
    ["JSON 'Security access rights have been denied.' (BD09)", (res) => json(res, 200, { Message: "Security access rights have been denied." }), { code: "UPSTREAM_DENIED", retryable: false }],
    ["JSON 'No HTTP resource was found' (BD13)", (res) => json(res, 200, { Message: "No HTTP resource was found that matches the request URI 'x'." }), { code: "NOT_FOUND" }],
    ["plain-text trace-ID fault (BD11)", (res) => text(res, 200, "We have encountered an issue. Please use Trace ID c0d4b36e-55b5-4281-a401-3ab101fae710 when reporting this issue."),
      { code: "UPSTREAM_ERROR", detail: expect.stringContaining("c0d4b36e-55b5-4281-a401-3ab101fae710") }],
    ["IsSuccessful:false envelope (BD05)", (res) => json(res, 200, { IsSuccessful: false, ValidationErrors: { BCQualID: ["required"] }, Value: null }), { code: "UPSTREAM_ERROR" }],
    ["IsSuccessful:true with Value.ErrorMessage (BD06)", (res) => json(res, 200, { IsSuccessful: true, Value: { ErrorMessage: "Error: Organization not found for Agent ID 6594" } }), { code: "UPSTREAM_ERROR" }],
    ["401 (our credentials rejected)", (res) => json(res, 401, { Message: "Authorization has been denied for this request." }), { code: "UPSTREAM_DENIED" }],
    ["XML instead of JSON", (res) => { res.writeHead(200, { "content-type": "application/xml" }); res.end("<Rep/>"); }, { code: "UPSTREAM_ERROR" }],
    ["empty body for an unknown rep", (res) => json(res, 200, null), { code: "NOT_FOUND" }],
  ];

  it.each(cases)("maps %s", async (_name, respond, expected) => {
    server = await startServer((_req, res) => respond(res));
    await expect(client(server.url).getRepInfo("1939099")).rejects.toMatchObject({ upstream: "bydesign", ...expected });
  });
});

describe("ByDesign client: get/post for brand-specific endpoints", () => {
  it("builds the query string and leaves out undefined and empty values", async () => {
    server = await startServer((_req, res) => json(res, 200, { Result: [] }));
    await client(server.url).get("api/order/Address", { params: { repDID: "1939099", customerDID: "", language: undefined, returnAll: true } });
    expect(server.requests[0].url).toBe("/api/order/Address?repDID=1939099&returnAll=true");
  });

  it("caches only when asked, keyed by path and query", async () => {
    server = await startServer((_req, res) => json(res, 200, { ok: true }));
    const bd = client(server.url, 60_000);
    await bd.get("api/x", { params: { a: 1 }, cache: true });
    await bd.get("api/x", { params: { a: 1 }, cache: true });
    await bd.get("api/x", { params: { a: 2 }, cache: true });
    await bd.get("api/x", { params: { a: 1 } });
    expect(server.requests).toHaveLength(3);
  });

  it("posts JSON and does not retry a write", async () => {
    server = await startServer((_req, res) => json(res, 503, {}));
    await client(server.url).post("api/order/Address", { ID: 0 }).catch(() => {});
    expect(server.requests).toHaveLength(1);
    expect(server.requests[0].method).toBe("POST");
    expect(server.requests[0].headers["content-type"]).toBe("application/json");
  });

  it("retries a POST marked idempotent", async () => {
    server = await startServer((_req, res, n) => (n === 1 ? json(res, 503, {}) : json(res, 200, { ok: true })));
    expect(await client(server.url).post("api/lookup", {}, { idempotent: true })).toEqual({ ok: true });
    expect(server.requests).toHaveLength(2);
  });

  it("applies the ByDesign error mapping to get and post", async () => {
    server = await startServer((_req, res) => json(res, 200, { IsSuccessful: false, Value: null }));
    await expect(client(server.url).get("api/x")).rejects.toMatchObject({ code: "UPSTREAM_ERROR" });
    await expect(client(server.url).post("api/x", {})).rejects.toMatchObject({ code: "UPSTREAM_ERROR" });
  });
});
