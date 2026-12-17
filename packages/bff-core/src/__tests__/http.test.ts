import { afterEach, describe, expect, it, vi } from "vitest";
import { request } from "../http";
import { BffError } from "../errors";
import { json, startServer, type TestServer } from "../testing";

const noSleep = async () => {};
let server: TestServer | undefined;
afterEach(async () => { await server?.close(); server = undefined; vi.restoreAllMocks(); });

describe("request", () => {
  it("returns the response on success", async () => {
    server = await startServer((_req, res) => json(res, 200, { ok: true }));
    const res = await request(`${server.url}/x`, { upstream: "test", sleep: noSleep });
    expect(await res.json()).toEqual({ ok: true });
  });

  it("retries a GET on 503 and succeeds", async () => {
    server = await startServer((_req, res, n) => (n < 3 ? json(res, 503, {}) : json(res, 200, { ok: true })));
    const res = await request(`${server.url}/x`, { upstream: "test", retries: 2, sleep: noSleep });
    expect(res.status).toBe(200);
    expect(server.requests).toHaveLength(3);
  });

  it("gives up after the retry budget and throws a retryable upstream error", async () => {
    server = await startServer((_req, res) => json(res, 502, {}));
    const err = await request(`${server.url}/x`, { upstream: "test", retries: 1, sleep: noSleep }).catch((e) => e);
    expect(err).toBeInstanceOf(BffError);
    expect(err).toMatchObject({ code: "UPSTREAM_UNAVAILABLE", retryable: true });
    expect(server.requests).toHaveLength(2);
  });

  it("retries 429 and reports rate limiting when it keeps happening", async () => {
    server = await startServer((_req, res) => json(res, 429, {}));
    const err = await request(`${server.url}/x`, { upstream: "test", retries: 1, sleep: noSleep }).catch((e) => e);
    expect(err).toMatchObject({ code: "UPSTREAM_RATE_LIMITED", retryable: true });
    expect(server.requests).toHaveLength(2);
  });

  it("waits at least as long as Retry-After asks, capped at 5s", async () => {
    server = await startServer((_req, res, n) => {
      if (n === 1) { res.writeHead(429, { "retry-after": "2" }); res.end(); return; }
      if (n === 2) { res.writeHead(503, { "retry-after": "120" }); res.end(); return; }
      json(res, 200, {});
    });
    const waits: number[] = [];
    await request(`${server.url}/x`, { upstream: "test", retries: 2, sleep: async (ms) => { waits.push(ms); } });
    expect(waits).toEqual([2000, 5000]);
  });

  it("does not retry a POST unless told it is safe", async () => {
    server = await startServer((_req, res) => json(res, 503, {}));
    await request(`${server.url}/x`, { upstream: "test", method: "POST", body: "{}", retries: 2, sleep: noSleep }).catch(() => {});
    expect(server.requests).toHaveLength(1);
  });

  it("does not retry 4xx and returns the response to the caller", async () => {
    server = await startServer((_req, res) => json(res, 404, {}));
    const res = await request(`${server.url}/x`, { upstream: "test", retries: 2, sleep: noSleep });
    expect(res.status).toBe(404);
    expect(server.requests).toHaveLength(1);
  });

  it("times out a slow upstream", async () => {
    server = await startServer((_req, res) => { setTimeout(() => json(res, 200, {}), 500); });
    const err = await request(`${server.url}/x`, { upstream: "test", timeoutMs: 50, retries: 0, sleep: noSleep }).catch((e) => e);
    expect(err).toMatchObject({ code: "UPSTREAM_TIMEOUT", retryable: true });
  });

  it("maps a refused connection to an unavailable upstream", async () => {
    const err = await request("http://127.0.0.1:1/x", { upstream: "test", retries: 0, sleep: noSleep }).catch((e) => e);
    expect(err).toMatchObject({ code: "UPSTREAM_UNAVAILABLE", retryable: true });
  });

  it("logs method, path and status but never headers or query values", async () => {
    server = await startServer((_req, res) => json(res, 200, {}));
    const lines: string[] = [];
    vi.spyOn(console, "log").mockImplementation((s: string) => { lines.push(s); });
    await request(`${server.url}/api/thing?token=abc123`, {
      upstream: "test", sleep: noSleep, logLevel: "debug",
      headers: { Authorization: "Basic c2VjcmV0OnNlY3JldA==" },
    });
    const out = lines.join("\n");
    expect(out).toContain('"path":"/api/thing"');
    expect(out).toContain('"status":200');
    expect(out).not.toContain("c2VjcmV0");
    expect(out).not.toContain("abc123");
  });
});
