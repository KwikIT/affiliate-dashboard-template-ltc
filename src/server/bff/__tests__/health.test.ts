import { afterEach, describe, expect, it } from "vitest";
import { checkUpstreams } from "../health";
import { json, startServer, text, type TestServer } from "@kwikit/bff-core/testing";

let server: TestServer | undefined;
afterEach(async () => { await server?.close(); server = undefined; });

const bdEnv = (url: string) => ({ BYDESIGN_API_BASE_URL: url, BYDESIGN_API_USERNAME: "u", BYDESIGN_API_PASSWORD: "p", BYDESIGN_HEALTH_REP_DID: "1939099" });

describe("checkUpstreams", () => {
  it("reports every upstream as not configured on an empty env", async () => {
    const r = await checkUpstreams({});
    expect(r.ok).toBe(true);
    expect(r.upstreams).toEqual({ bydesign: { status: "not_configured" }, shopify: { status: "not_configured" }, netfi: { status: "not_configured" } });
  });

  it("checks ByDesign with BD01 and returns only status and latency, no rep data", async () => {
    server = await startServer((_req, res) => json(res, 200, { RepDID: "1939099", FirstName: "Test", LastName: "Rep", Email: "rep@example.com" }));
    const r = await checkUpstreams(bdEnv(server.url));
    expect(r.ok).toBe(true);
    expect(r.upstreams.bydesign).toEqual({ status: "ok", latencyMs: expect.any(Number) });
    expect(server.requests[0].url).toBe("/api/user/rep/1939099/info");
    expect(JSON.stringify(r)).not.toMatch(/Test|Rep\b|example\.com|1939099/);
  });

  it("reports a failing ByDesign with its error code and marks the whole check not ok", async () => {
    server = await startServer((_req, res) => text(res, 200, "The Rep DID entered cannot be found."));
    const r = await checkUpstreams(bdEnv(server.url));
    expect(r.ok).toBe(false);
    expect(r.upstreams.bydesign).toEqual({ status: "error", code: "NOT_FOUND", latencyMs: expect.any(Number) });
  });

  it("treats ByDesign without a health rep as not configured", async () => {
    const { BYDESIGN_HEALTH_REP_DID: _omit, ...env } = bdEnv("https://webapi.bydesign.com/NewULifeSandbox");
    expect((await checkUpstreams(env)).upstreams.bydesign).toEqual({ status: "not_configured" });
  });

  it("marks a configured NetFi as unchecked until its API is known", async () => {
    const r = await checkUpstreams({ NETFI_API_BASE_URL: "https://api.netfi.example", NETFI_API_TOKEN: "t" });
    expect(r.upstreams.netfi).toEqual({ status: "unchecked" });
    expect(r.ok).toBe(true);
  });
});
