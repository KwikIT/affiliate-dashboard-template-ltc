import type { IncomingMessage } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { json, startServer, text, type TestServer } from "@kwikit/bff-core/testing";
import { createShopifyAdminClient, legacyId, searchValue, shopifyAdminConfig, toGid } from "..";

let server: TestServer | undefined;
afterEach(async () => { await server?.close(); server = undefined; vi.restoreAllMocks(); vi.unstubAllEnvs(); });

const client = (origin: string) =>
  createShopifyAdminClient({ shopDomain: "brand-test.myshopify.com", accessToken: "shpat_secret", apiVersion: "2026-07" }, { origin, sleep: async () => {} });

function readBody(req: IncomingMessage): Promise<{ query: string; variables?: unknown }> {
  return new Promise((resolve) => { let raw = ""; req.on("data", (c) => (raw += c)); req.on("end", () => resolve(JSON.parse(raw))); });
}

describe("shopifyAdminConfig", () => {
  const env = { SHOPIFY_SHOP_DOMAIN: "brand-test.myshopify.com", SHOPIFY_ADMIN_ACCESS_TOKEN: "shpat_x", SHOPIFY_API_VERSION: "2026-07" };

  it("is null until all three vars are set", () => {
    expect(shopifyAdminConfig({})).toBeNull();
    expect(shopifyAdminConfig({ ...env, SHOPIFY_ADMIN_ACCESS_TOKEN: "" })).toBeNull();
  });

  it("reads the vars, tolerating a pasted URL", () => {
    expect(shopifyAdminConfig(env)).toEqual({ shopDomain: "brand-test.myshopify.com", accessToken: "shpat_x", apiVersion: "2026-07" });
    expect(shopifyAdminConfig({ ...env, SHOPIFY_SHOP_DOMAIN: "https://Brand-Test.myshopify.com/" })?.shopDomain).toBe("brand-test.myshopify.com");
  });

  it("throws on a custom domain or a malformed API version", () => {
    expect(() => shopifyAdminConfig({ ...env, SHOPIFY_SHOP_DOMAIN: "shop.brand.com" })).toThrow(/myshopify\.com/);
    expect(() => shopifyAdminConfig({ ...env, SHOPIFY_API_VERSION: "2026-08" })).toThrow(/SHOPIFY_API_VERSION/);
    expect(shopifyAdminConfig({ ...env, SHOPIFY_API_VERSION: "unstable" })?.apiVersion).toBe("unstable");
  });
});

describe("createShopifyAdminClient: query", () => {
  it("posts the query and variables to the versioned Admin GraphQL endpoint with the access token", async () => {
    const bodies: unknown[] = [];
    server = await startServer(async (req, res) => { bodies.push(await readBody(req)); json(res, 200, { data: { order: { name: "#1001" } } }); });
    expect(await client(server.url).query("query O($id: ID!) { order(id: $id) { name } }", { id: "gid://shopify/Order/1" })).toEqual({ order: { name: "#1001" } });
    const req = server.requests[0];
    expect(req.method).toBe("POST");
    expect(req.url).toBe("/admin/api/2026-07/graphql.json");
    expect(req.headers["x-shopify-access-token"]).toBe("shpat_secret");
    expect(bodies[0]).toEqual({ query: "query O($id: ID!) { order(id: $id) { name } }", variables: { id: "gid://shopify/Order/1" } });
  });

  it("pings with the cheapest query", async () => {
    server = await startServer((_req, res) => json(res, 200, { data: { shop: { name: "Brand" } } }));
    expect(await client(server.url).ping()).toEqual({ shopName: "Brand" });
  });

  it("retries reads on 503", async () => {
    server = await startServer((_req, res, n) => (n === 1 ? json(res, 503, {}) : json(res, 200, { data: { shop: { name: "x" } } })));
    await client(server.url).ping();
    expect(server.requests).toHaveLength(2);
  });

  it("refuses mutations without calling Shopify, since reads are retried", async () => {
    server = await startServer((_req, res) => json(res, 200, { data: {} }));
    await expect(client(server.url).query("  mutation { tagsAdd(id: \"x\", tags: [\"a\"]) { userErrors { message } } }")).rejects.toThrow(/reads only/);
    expect(server.requests).toHaveLength(0);
  });
});

describe("createShopifyAdminClient: mutate", () => {
  const M = "mutation W($id: ID!) { webhookSubscriptionDelete(id: $id) { deletedWebhookSubscriptionId userErrors { message } } }";

  it("posts the mutation once and returns its data", async () => {
    const bodies: unknown[] = [];
    server = await startServer(async (req, res) => { bodies.push(await readBody(req)); json(res, 200, { data: { webhookSubscriptionDelete: { deletedWebhookSubscriptionId: "x", userErrors: [] } } }); });
    expect(await client(server.url).mutate(M, { id: "x" })).toEqual({ webhookSubscriptionDelete: { deletedWebhookSubscriptionId: "x", userErrors: [] } });
    expect(bodies[0]).toEqual({ query: M, variables: { id: "x" } });
  });

  it("never retries a write, even on 503", async () => {
    server = await startServer((_req, res) => json(res, 503, {}));
    await expect(client(server.url).mutate(M, { id: "x" })).rejects.toMatchObject({ upstream: "shopify" });
    expect(server.requests).toHaveLength(1);
  });

  it("refuses a read query", async () => {
    server = await startServer((_req, res) => json(res, 200, { data: {} }));
    await expect(client(server.url).mutate("{ shop { name } }")).rejects.toThrow(/mutations only/);
    expect(server.requests).toHaveLength(0);
  });
});

describe("createShopifyAdminClient: errors", () => {
  it.each([
    ["THROTTLED", { errors: [{ message: "Throttled", extensions: { code: "THROTTLED" } }] }, { code: "UPSTREAM_RATE_LIMITED", retryable: true }],
    ["a missing scope", { errors: [{ message: "Access denied for orders field.", extensions: { code: "ACCESS_DENIED" } }] }, { code: "UPSTREAM_DENIED" }],
    ["any other GraphQL error", { errors: [{ message: "Field 'x' doesn't exist" }] }, { code: "UPSTREAM_ERROR", retryable: false }],
    ["errors next to partial data", { data: { shop: { name: "x" } }, errors: [{ message: "partial" }] }, { code: "UPSTREAM_ERROR" }],
    ["no data", { data: null }, { code: "UPSTREAM_ERROR" }],
  ])("maps %s inside a 200", async (_label, body, expected) => {
    server = await startServer((_req, res) => json(res, 200, body));
    await expect(client(server.url).ping()).rejects.toMatchObject({ ...expected, upstream: "shopify" });
  });

  it("maps 401 and 403 to denied", async () => {
    server = await startServer((_req, res, n) => json(res, n === 1 ? 401 : 403, { errors: "[API] Invalid API key or access token" }));
    await expect(client(server.url).ping()).rejects.toMatchObject({ code: "UPSTREAM_DENIED" });
    await expect(client(server.url).ping()).rejects.toMatchObject({ code: "UPSTREAM_DENIED" });
  });

  it("maps 404 (wrong domain or an API version that does not exist yet) to a non-retryable error", async () => {
    server = await startServer((_req, res) => text(res, 404, "Not Found"));
    await expect(client(server.url).ping()).rejects.toMatchObject({ code: "UPSTREAM_ERROR", retryable: false });
  });

  it("maps a non-JSON 200 to an upstream error", async () => {
    server = await startServer((_req, res) => text(res, 200, "<html>maintenance</html>"));
    await expect(client(server.url).ping()).rejects.toMatchObject({ code: "UPSTREAM_ERROR" });
  });

  it("never logs the access token or the response body", async () => {
    vi.stubEnv("LOG_LEVEL", "debug");
    const out = vi.spyOn(console, "log").mockImplementation(() => {});
    server = await startServer((_req, res) => json(res, 200, { data: { customer: { email: "rep@example.com" } } }));
    await client(server.url).query("{ customer(id: \"gid://shopify/Customer/1\") { email } }");
    const logged = out.mock.calls.flat().join("\n");
    expect(logged).not.toContain("shpat_secret");
    expect(logged).not.toContain("rep@example.com");
  });
});

describe("GraphQL helpers", () => {
  it("quotes search values so user input can't change the query", () => {
    expect(searchValue("rep@example.com")).toBe('"rep@example.com"');
    expect(searchValue('a" OR email:*')).toBe('"a\\" OR email:*"');
    expect(searchValue("back\\slash")).toBe('"back\\\\slash"');
  });

  it("converts between GraphQL and numeric ids", () => {
    expect(legacyId("gid://shopify/Order/5480000000")).toBe("5480000000");
    expect(legacyId("5480000000")).toBeNull();
    expect(legacyId(null)).toBeNull();
    expect(toGid("Customer", 42)).toBe("gid://shopify/Customer/42");
  });
});
