// Shopify Admin GraphQL client: auth, retried reads and error mapping. Nothing else.
//
// The access token can read every customer and order in the store, so callers must scope each query
// to what the signed-in rep may see (e.g. their own customer). This client does not.
//
// Queries live in the brand repo, next to the loader that uses them: each widget selects its own
// fields. Keep them typed for exactly the fields they select, as Shopify sends them (money amounts are
// decimal strings), and map to the page's shape in the loader.
//
// Query cost: Shopify rejects a query whose estimated cost is over 1000 points. A connection costs
// roughly first × (cost of each node), so keep nested `first:` values small.

import { BffError, request, type ErrorCode } from "@kwikit/bff-core";
import type { ShopifyAdminConfig } from "./config";

export const SHOPIFY_UPSTREAM = "shopify";

export interface ShopifyAdminClientOptions {
  // Replaces https://<shopDomain>, e.g. a local test server.
  origin?: string;
  timeoutMs?: number;
  // Extra attempts after the first (default 2). Reads only: see query().
  retries?: number;
  // Overridable in tests so retries don't actually wait.
  sleep?: (ms: number) => Promise<void>;
}

interface GraphQLResponse<T> {
  data?: T | null;
  // An array of GraphQL errors, or a plain string on auth failures.
  errors?: { message: string; extensions?: { code?: string } }[] | string;
}

export function createShopifyAdminClient(config: ShopifyAdminConfig, options: ShopifyAdminClientOptions = {}) {
  const origin = options.origin ?? `https://${config.shopDomain}`;
  const endpoint = `${origin}/admin/api/${config.apiVersion}/graphql.json`;

  // Runs a read query and returns its `data`. Any GraphQL error fails the whole call: partial data
  // is never returned. Reads are retried on 429/5xx, so mutations are refused here (a retried
  // mutation could apply twice): writes go through mutate().
  async function query<T>(gql: string, variables?: Record<string, unknown>): Promise<T> {
    if (/^\s*mutation\b/i.test(gql)) throw new Error("shopify-admin-client: query() is for reads only, not mutations");

    const response = await request(endpoint, {
      upstream: SHOPIFY_UPSTREAM,
      method: "POST",
      // Queries only read, so they are safe to retry.
      idempotent: true,
      headers: {
        "X-Shopify-Access-Token": config.accessToken,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ query: gql, variables }),
      timeoutMs: options.timeoutMs,
      retries: options.retries,
      sleep: options.sleep,
    });

    return readGraphQLResponse<T>(response);
  }

  // Runs a mutation once: never retried, since a retried write could apply twice. The caller reads the
  // mutation's own userErrors; GraphQL errors (scopes, throttling) throw like query().
  async function mutate<T>(gql: string, variables?: Record<string, unknown>): Promise<T> {
    if (!/^\s*mutation\b/i.test(gql)) throw new Error("shopify-admin-client: mutate() is for mutations only");

    const response = await request(endpoint, {
      upstream: SHOPIFY_UPSTREAM,
      method: "POST",
      idempotent: false,
      headers: {
        "X-Shopify-Access-Token": config.accessToken,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ query: gql, variables }),
      timeoutMs: options.timeoutMs,
      retries: 0,
      sleep: options.sleep,
    });

    return readGraphQLResponse<T>(response);
  }

  // Cheapest possible call, used by health checks.
  async function ping(): Promise<{ shopName: string }> {
    const data = await query<{ shop: { name: string } }>("{ shop { name } }");
    return { shopName: data.shop.name };
  }

  return { query, mutate, ping };
}

export type ShopifyAdminClient = ReturnType<typeof createShopifyAdminClient>;

// Shopify reports GraphQL errors (including throttling and missing scopes) inside an HTTP 200.
async function readGraphQLResponse<T>(response: Response): Promise<T> {
  const { status } = response;
  if (status === 401 || status === 403) throw shopifyError("UPSTREAM_DENIED", `HTTP ${status}`);
  if (status === 404) throw shopifyError("UPSTREAM_ERROR", "HTTP 404 (wrong shop domain or API version?)", false);
  if (!response.ok) throw shopifyError("UPSTREAM_ERROR", `HTTP ${status}`);

  const body = (await response.json().catch(() => null)) as GraphQLResponse<T> | null;
  if (!body) throw shopifyError("UPSTREAM_ERROR", "response is not JSON");

  if (Array.isArray(body.errors) && body.errors.length > 0) {
    const codes = body.errors.map((e) => e.extensions?.code);
    if (codes.includes("THROTTLED")) throw shopifyError("UPSTREAM_RATE_LIMITED", "THROTTLED");
    // The token's app lacks a scope the query needs (e.g. read_orders).
    if (codes.includes("ACCESS_DENIED")) throw shopifyError("UPSTREAM_DENIED", `ACCESS_DENIED: ${body.errors[0].message}`);
    throw shopifyError("UPSTREAM_ERROR", body.errors[0].message, false);
  }

  if (!body.data) throw shopifyError("UPSTREAM_ERROR", "no data");
  return body.data;
}

function shopifyError(code: ErrorCode, detail: string, retryable?: boolean): BffError {
  return new BffError(code, { upstream: SHOPIFY_UPSTREAM, detail, retryable });
}
