---
name: integrate-shopify-admin
description: Use when an affiliate dashboard needs data from a brand's Shopify store (orders, customers, products, subscriptions) through the Admin GraphQL API; when installing or wiring @kwikit/shopify-admin-client into a Next.js, Express or plain Node project; when adding a back-office endpoint that reads Shopify; or when Shopify calls fail with 401, ACCESS_DENIED, THROTTLED, "query cost", "not approved to use" or a 404 on the GraphQL endpoint.
---

# Integrate the Shopify Admin API

## Why there is one shared client

Every back-office read from Shopify needs the same plumbing: the access-token header, the versioned
GraphQL endpoint, timeouts, retries, and turning Shopify's errors into the dashboard's error contract.
Shopify reports most failures (throttling, missing scopes, bad fields) inside an **HTTP 200**, so a
hand-rolled `fetch` that only checks `response.ok` silently renders empty widgets.

`@kwikit/shopify-admin-client` does that once, tested:

- `query<T>(gql, variables)` returns `data`, or throws a `BffError`. Any GraphQL error fails the call;
  partial data is never returned. Reads are retried on 429/5xx; mutations are refused (see "Known
  limitations").
- `ping()` for health checks.
- `shopifyAdminConfig()` reads one store's settings from env.
- Helpers: `searchValue` (quote user input in search queries), `legacyId` / `toGid`, and the
  `ShopifyPage<T>` / `ShopMoney` types.

**Don't write your own `fetch` to Shopify.** Add a query next to your loader and call `client.query`.

| Shopify answers | You get | FE sees |
|---|---|---|
| 401 / 403 (bad, revoked or expired token) | `UPSTREAM_DENIED` | 502, not retryable |
| 200 with `ACCESS_DENIED` (the app lacks a scope) | `UPSTREAM_DENIED` | 502, not retryable |
| 200 with "This app is not approved to use the … field" (protected customer data, see below) | `UPSTREAM_ERROR` | 502, not retryable |
| 200 with `THROTTLED` | `UPSTREAM_RATE_LIMITED` | 503, retryable |
| 404 (wrong domain, or an API version that doesn't exist yet) | `UPSTREAM_ERROR` | 502, not retryable |
| 200 with any other GraphQL error | `UPSTREAM_ERROR` | 502, not retryable |
| 429 / 5xx after retries, timeout | `UPSTREAM_*` from bff-core | 502–504 |

## Prerequisites

- **Node 20 or later** (20.6 or later to run the smoke test with `--env-file`). Server-side only: the
  token must never reach a browser bundle.
- **An ES module project**: Next.js (route handlers, server components, server actions), or Express and
  plain Node code written as ES modules (`"type": "module"` in `package.json`, or `.mjs` files). The
  package ships compiled ESM JavaScript with type declarations, so no build step or transpiler is needed.
- **TypeScript is optional.** If you use it, `compilerOptions.moduleResolution` must be `"bundler"`,
  `"node16"` or `"nodenext"`: they read the package's `exports`. With `"node16"`/`"nodenext"` the
  importing file must be an ES module (`"type": "module"`, or `.mts`). With the legacy `"node"`
  (`"node10"`) the main entry resolves but `@kwikit/bff-core/testing` doesn't. `@types/node` covers
  `fetch` and `Response`; the DOM lib isn't needed.
- **A GitHub account** that can read the KwikIT packages (see Install).

## Before you start: what to ask the client

| Question | Why it matters | Where it goes |
|---|---|---|
| **Which stores?** One per market or region, plus staging? | Each store has its own domain and token. One client per store | One `shopifyAdminConfig()` per store (see "Several stores") |
| The store's **`*.myshopify.com`** domain (not the custom domain) | The Admin API only answers on myshopify.com | `SHOPIFY_SHOP_DOMAIN` |
| **Does the store already have a legacy custom-app token?** (an app created in the Shopify admin under Settings → Apps and sales channels → Develop apps) | Shopify no longer lets anyone create new admin-created custom apps. Existing ones keep working, and their Admin API access token doesn't expire [1]. This client takes a fixed token, so an existing legacy token is the easy path | Its Admin API access token goes in `SHOPIFY_ADMIN_ACCESS_TOKEN` |
| If not: **who creates an app in the Dev Dashboard**, and in which Shopify organization? | Dev Dashboard apps have a client ID and secret, not a fixed token. The client-credentials grant exchanges them for a token that **expires after 24 h** [2], and it only works for stores in **your own Shopify organization**, not a client's store [3]. This package doesn't refresh tokens, so agree the auth path with the tech lead before integrating | See "What this package does not do" |
| The **Admin API access token** | Every call is authenticated with it. Both `shpat_…` and `shpca_…` tokens work: the client sends whatever it's given | `SHOPIFY_ADMIN_ACCESS_TOKEN` (secret: Vercel env or a pipeline secret, never committed) |
| **Which scopes** the app has. List what your widgets read: `read_orders`, `read_customers`, `read_products`, … and **`read_all_orders`** for orders older than 60 days | A missing scope comes back as `ACCESS_DENIED` (`UPSTREAM_DENIED`) | Ask for read scopes only, unless a feature needs writes |
| **Which customer fields** the loader needs (email, name, address, phone), and **is the app approved for them?** | They're protected customer data. An unapproved field comes back as HTTP 200 with an error ("This app is not approved to use the … field") [4], and this client fails the whole call with `UPSTREAM_ERROR` | The app's protected customer data settings (Dev Dashboard → the app → Settings → Access requests [4]) |
| Which **API version** to pin | Shopify supports each version for at least 12 months. After that it doesn't fail: it silently answers with the oldest version it still supports [6], so fields can change under you | `SHOPIFY_API_VERSION`, e.g. `2026-07`. Put a reminder in the calendar to move up |
| **How is a rep linked to their Shopify customer?** Sign-in email, or a customer metafield holding the RepDID (AVA: `apex.rep_id`) | Decides the lookup in every "my orders / my customers" loader | The loader (brand repo) |
| How orders are marked as **autoship / enrollment** (tags, `sourceName`, an app) | Shopify has no order type | The loader's mapping |

## Per-brand config

```bash
SHOPIFY_SHOP_DOMAIN=brand-us.myshopify.com   # a pasted https://…/ is tolerated
SHOPIFY_ADMIN_ACCESS_TOKEN=shpat_…           # or shpca_…; secret, never committed
SHOPIFY_API_VERSION=2026-07                  # required, no default: YYYY-01/04/07/10, or "unstable"
```

- `shopifyAdminConfig()` reads these from `process.env` (or from the object you pass it). It returns
  `null` when any of them is unset or empty (show the widget's "not configured" state), and **throws** on
  a custom domain or a malformed version, since that's a deploy mistake.
- **`SHOPIFY_API_VERSION` must be set.** There's deliberately no default: a default goes stale, and Shopify
  then silently answers with another version [6]. In the affiliate dashboard template, an empty value makes the config `null`,
  so the page **falls back to mock data without any warning**. If a page shows sample orders, check
  this first.

## Install

1. **Get a GitHub token.** Create a personal access token (classic) with the `read:packages` scope
   (GitHub → Settings → Developer settings → Personal access tokens → Tokens (classic)). A fine-grained
   token won't work: "GitHub Packages only supports authentication using a personal access token
   (classic)" [5]. Your account needs read access to the package, which follows access to the
   `KwikIT/affiliate-dashboard-template` repo. If the organization enforces SSO, authorize the token for it.
2. **Add `.npmrc`** at the project root. Commit it: it names the variable, not the token.

   ```ini
   @kwikit:registry=https://npm.pkg.github.com
   //npm.pkg.github.com/:_authToken=${NPM_TOKEN}
   ```

3. **Set `NPM_TOKEN` wherever `npm install` or `npm ci` runs.** npm reads it from the environment, not
   from your app's `.env` file.
   - **Locally:** add `export NPM_TOKEN=ghp_…` to your shell profile (`~/.zshrc`, `~/.bashrc`) and open a
     new terminal.
   - **Vercel:** Project → Settings → Environment Variables → `NPM_TOKEN`, for every environment that
     builds. Vercel's install step reads it.
   - **Azure DevOps pipelines:** add `NPM_TOKEN` as a secret pipeline variable. Secret variables aren't
     passed to scripts automatically, so map it on the step that installs:

     ```yaml
     - script: npm ci
       env:
         NPM_TOKEN: $(NPM_TOKEN)
     ```

   - **Docker builds:** pass it as a build secret, never as `ARG` or `ENV` (both end up in the image's
     layers or history):

     ```dockerfile
     # syntax=docker/dockerfile:1
     COPY package.json package-lock.json .npmrc ./
     RUN --mount=type=secret,id=npm_token NPM_TOKEN="$(cat /run/secrets/npm_token)" npm ci
     ```

     ```bash
     docker build --secret id=npm_token,env=NPM_TOKEN .
     ```

     In Azure DevOps, run that `docker build` in a script step with `NPM_TOKEN` mapped as above.
4. **Install both packages:**

   ```bash
   npm i @kwikit/shopify-admin-client @kwikit/bff-core
   ```

   `@kwikit/bff-core` is required: your code imports `BffError` (and, in tests, the local test server)
   from it, and it has to be the same copy the client uses. With matching versions npm installs one copy.
   If the install fails with `E401`, `E403` or `E404` from `npm.pkg.github.com`: check `.npmrc`, that
   `NPM_TOKEN` is set in this shell (`echo ${NPM_TOKEN:+set}`), that it's a classic token with
   `read:packages`, and that your account can read the package.
5. **Give Claude Code this skill.** Copy it into your repo (again after upgrading the package):

   ```bash
   mkdir -p .claude/skills/integrate-shopify-admin
   cp node_modules/@kwikit/shopify-admin-client/SKILL.md .claude/skills/integrate-shopify-admin/SKILL.md
   ```

## Smoke test: fetch one order

Before wiring anything, prove that the domain, token, scope and API version work. Only the client: no
session, auth, cache or health route. Do it in your app's folder after "Install", or in an empty folder:
`npm i` there creates the `package.json` (the `.npmrc` and `NPM_TOKEN` steps still apply).

1. Put the three `SHOPIFY_*` values (see "Per-brand config") in a `.env` file next to the script, and
   add `.env` to `.gitignore`.
2. Save this as `smoke-order.mjs`:

   ```js
   // Run with: node --env-file=.env smoke-order.mjs
   import { createShopifyAdminClient, shopifyAdminConfig } from "@kwikit/shopify-admin-client";

   try {
     const config = shopifyAdminConfig();
     if (!config) throw new Error("Set SHOPIFY_SHOP_DOMAIN, SHOPIFY_ADMIN_ACCESS_TOKEN and SHOPIFY_API_VERSION in .env");
     const shopify = createShopifyAdminClient(config);
     const { orders } = await shopify.query("{ orders(first: 1) { nodes { name createdAt } } }");
     // Print the order name only: the rest of an order is customer data, keep it out of terminals and logs.
     console.log(orders.nodes[0]?.name ?? "No orders (or none in the last 60 days without read_all_orders)");
   } catch (err) {
     // A BffError has a code (e.g. UPSTREAM_DENIED) and Shopify's message in detail. Never the token.
     console.error(err.code ?? err.name, err.detail ?? err.message);
     process.exitCode = 1;
   }
   ```

3. Run it from that folder:

   ```bash
   node --env-file=.env smoke-order.mjs
   ```

   Expected output: one order name (Shopify's default order, not necessarily the newest), for example

   ```text
   #1001
   ```

   You may also see JSON log lines from the transport (`upstream_failed`, or `upstream_request` with
   `LOG_LEVEL=debug`). They carry the path, status and timing, never the token or
   response data. Run with `LOG_LEVEL=error node --env-file=.env smoke-order.mjs` to hide them.

**TypeScript variant** with tsx. The `.mts` extension keeps it an ES module, so top-level `await` works
whatever your `package.json` says:

```bash
npm i -D tsx
npx tsx --env-file=.env smoke-order.mts
```

```ts
// smoke-order.mts
import { createShopifyAdminClient, shopifyAdminConfig } from "@kwikit/shopify-admin-client";

const config = shopifyAdminConfig();
if (!config) throw new Error("Set SHOPIFY_SHOP_DOMAIN, SHOPIFY_ADMIN_ACCESS_TOKEN and SHOPIFY_API_VERSION in .env");
const shopify = createShopifyAdminClient(config);
const { orders } = await shopify.query<{ orders: { nodes: { name: string; createdAt: string }[] } }>(
  "{ orders(first: 1) { nodes { name createdAt } } }",
);
console.log(orders.nodes[0]?.name ?? "No orders (or none in the last 60 days without read_all_orders)");
```

If it fails, the `.mjs` script prints the error code and Shopify's message:

| Output starts with | Meaning | Fix |
|---|---|---|
| `UPSTREAM_DENIED ACCESS_DENIED: …` | The app lacks the `read_orders` scope | Add `read_orders` to the app's Admin API access scopes (legacy app: its configuration in the Shopify admin; Dev Dashboard app: a new app version), approve the change on the store, run again |
| `UPSTREAM_ERROR HTTP 404 (wrong shop domain or API version?)` | Wrong domain, or a version that doesn't exist yet (e.g. `2030-01`) | `SHOPIFY_SHOP_DOMAIN` must be the `*.myshopify.com` domain, not the custom one. `SHOPIFY_API_VERSION` must be a released version, e.g. `2026-07`. (An old, retired version doesn't 404: Shopify answers with the oldest version it still supports [6].) |
| `UPSTREAM_DENIED HTTP 401` | Bad, revoked or expired token | Get a new token. Client-credentials tokens expire after 24 h |
| `Error Set SHOPIFY_…` or `Error SHOPIFY_… must …` | A variable is missing or malformed | Check `.env`, and that you ran with `--env-file=.env` from the script's folder |
| `UPSTREAM_ERROR This app is not approved to use …` | Protected customer data | The query above reads none; if you changed it, see the customer-fields question |

## Wire it into a dashboard

1. **Nothing to add to the build config.** The published package is compiled JavaScript, so a Next.js
   app doesn't need a `transpilePackages` entry for it. (The affiliate dashboard template lists its
   packages there only because it compiles them from source.) Import it only from server code: route
   handlers, server components, server actions or Express routes, never a `"use client"` file.
2. Create one client per server instance, in the app (not the package):

```ts
// src/server/bff/shopify.ts
import { BffError } from "@kwikit/bff-core";
import { createShopifyAdminClient, shopifyAdminConfig, type ShopifyAdminClient } from "@kwikit/shopify-admin-client";

let shared: ShopifyAdminClient | undefined;

// Throws BffError NOT_CONFIGURED when the SHOPIFY_* vars are missing or malformed.
export function shopifyAdmin(): ShopifyAdminClient {
  if (shared) return shared;
  let config;
  try {
    config = shopifyAdminConfig();
  } catch (err) {
    throw new BffError("NOT_CONFIGURED", { upstream: "shopify", detail: err instanceof Error ? err.message : "invalid config" });
  }
  if (!config) throw new BffError("NOT_CONFIGURED", { upstream: "shopify" });
  shared = createShopifyAdminClient(config);
  return shared;
}
```

3. Write a loader per endpoint (below), call it from the page's server component and, if anything
   else needs it, from an API route (`src/app/api/<path>/route.ts` in Next.js).

## Worked example: a rep's own orders (NEWU Personal Orders, API27)

The query, its types and the mapping live in the **brand repo**, next to the loader: each widget
selects its own fields. The affiliate dashboard template runs the full version (all order fields,
statuses, payment, tracking, NOT_CONFIGURED → mock fallback):

| Piece | File in the template |
|---|---|
| Shared client | `src/server/bff/shopify.ts` |
| Queries, types, loader and mapping | `src/server/bff/loaders/personalOrders.ts` |
| API route | `src/app/api/orders/personal/route.ts` |
| Page | `src/app/(app)/orders/personal/page.tsx` |
| Tests (stub client) | `src/server/bff/__tests__/personalOrders.test.ts` |

A trimmed version, to read first:

```ts
// src/server/bff/loaders/personalOrders.ts
import { createCache } from "@kwikit/bff-core";
import { legacyId, searchValue, type ShopMoney, type ShopifyAdminClient, type ShopifyPage } from "@kwikit/shopify-admin-client";
import { shopifyAdmin } from "../shopify";

// Typed for exactly the fields selected, as Shopify sends them (amounts are decimal strings).
interface ShopifyOrder {
  id: string;
  name: string;                      // "#1440"
  createdAt: string;
  cancelledAt: string | null;
  displayFinancialStatus: string | null;
  displayFulfillmentStatus: string;
  totalPriceSet: ShopMoney;
  lineItems: { nodes: { sku: string | null; name: string; quantity: number }[] };
}

const CUSTOMER_BY_EMAIL = `
  query CustomerByEmail($query: String!) {
    customers(first: 1, query: $query) { nodes { id } }
  }`;

// Cost with first = 20: about 20 × 25 line items ≈ 500, under Shopify's 1000-point limit.
const CUSTOMER_ORDERS = `
  query CustomerOrders($customerId: ID!, $first: Int!, $after: String) {
    customer(id: $customerId) {
      orders(first: $first, after: $after, sortKey: CREATED_AT, reverse: true) {
        pageInfo { hasNextPage endCursor }
        nodes {
          id name createdAt cancelledAt displayFinancialStatus displayFulfillmentStatus
          totalPriceSet { shopMoney { amount currencyCode } }
          lineItems(first: 25) { nodes { sku name quantity } }
        }
      }
    }
  }`;

const MAX_ORDERS = 200;
const cache = createCache({ ttlMs: 30_000 });

export interface OrderRow { id: string; number: string; date: string; status: string; total: number; currency: string | undefined }

// Scope: only the signed-in rep's own customer is asked for. The token could read every customer.
export async function loadPersonalOrders(rep: { email: string }, client: ShopifyAdminClient = shopifyAdmin()): Promise<OrderRow[]> {
  return cache.get(`personal-orders:${rep.email}`, async () => {
    const { customers } = await client.query<{ customers: { nodes: { id: string }[] } }>(CUSTOMER_BY_EMAIL, {
      query: `email:${searchValue(rep.email)}`,             // always quote input in search queries
    });
    const customerId = customers.nodes[0]?.id;
    if (!customerId) return [];                              // no customer yet = no orders, not an error

    const orders: ShopifyOrder[] = [];
    let after: string | null = null;
    do {
      const data: { customer: { orders: ShopifyPage<ShopifyOrder> } | null } = await client.query(CUSTOMER_ORDERS, { customerId, first: 20, after });
      if (!data.customer) break;
      orders.push(...data.customer.orders.nodes);
      after = data.customer.orders.pageInfo.hasNextPage ? data.customer.orders.pageInfo.endCursor : null;
    } while (after && orders.length < MAX_ORDERS);

    return orders.filter((o) => !o.cancelledAt).map((o) => ({
      id: legacyId(o.id) ?? o.id,
      number: o.name.replace(/^#/, ""),
      date: o.createdAt,
      status: o.displayFulfillmentStatus === "FULFILLED" ? "Shipped" : o.displayFinancialStatus === "PAID" ? "Posted" : "Processing",
      total: Number(o.totalPriceSet.shopMoney.amount),
      currency: o.totalPriceSet.shopMoney.currencyCode,
    }));
  });
}
```

The route needs the signed-in rep. **`getSession()` below is the template's own session** (`@/lib/auth`,
built on `@kwikit/oidc-session`): it returns the rep with a verified `email`, or `null`. It won't exist in
another app. Replace it with your app's server-side session lookup (your auth library's session helper
in Next.js, `req.session` in Express) that gives the signed-in rep's verified email. Never take the
email from the query string, the body or a header the browser controls: the loader scopes Shopify by it.

```ts
// src/app/api/orders/personal/route.ts (Next.js)
import { BffError, errorResponse } from "@kwikit/bff-core";
import { getSession } from "@/lib/auth";                    // the template's session: replace with yours
import { loadPersonalOrders } from "@/server/bff/loaders/personalOrders";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) return errorResponse(new BffError("FORBIDDEN"));
  if (!session.email) return Response.json([], { headers: { "Cache-Control": "private, no-store" } });
  try {
    return Response.json(await loadPersonalOrders({ email: session.email }), { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    return errorResponse(err);                               // { error: { code, message, retryable } }
  }
}
```

In Express, `errorResponse` doesn't fit (it returns a web `Response`), so send the same body yourself:

```js
// Express (ES module)
import { BffError } from "@kwikit/bff-core";

function sendError(res, err) {
  const e = err instanceof BffError ? err : new BffError("INTERNAL");   // never leak other errors' details
  res.status(e.status).json({ error: { code: e.code, message: e.message, retryable: e.retryable } });
}

app.get("/api/orders/personal", async (req, res) => {
  const rep = req.session?.user;                             // your app's session: replace with yours
  if (!rep) return sendError(res, new BffError("FORBIDDEN"));
  try {
    res.set("Cache-Control", "private, no-store").json(rep.email ? await loadPersonalOrders({ email: rep.email }) : []);
  } catch (err) {
    sendError(res, err);
  }
});
```

What to copy from it for the next endpoint:

- **Postman first.** Get the query right against the store before writing code: `POST
  https://<shop>.myshopify.com/admin/api/<version>/graphql.json` with the headers
  `X-Shopify-Access-Token: <token>` and `Content-Type: application/json`, and the body
  `{ "query": "query CustomerOrders($customerId: ID!) { … }", "variables": { "customerId": "gid://shopify/Customer/123" } }`.
- **Scope in the loader.** Ask Shopify only for the signed-in rep's data, from session values.
- **Map in the loader** to the shape the page already renders, so the client component doesn't change.
  Fields owned by another system (QV/CV from ByDesign, next autoship from the subscription app) stay
  `null` with a comment, never invented.
- **Short cache** (`createCache`, ~30 s) keyed by the rep, and an optional `client` argument so
  tests pass a stub.
- **Pages:** fall back to mock data only on `NOT_CONFIGURED` (CI without env vars); show `err.message`
  for anything else (it's written to be safe for reps).

## Several stores

One config and one client per store. Read each store's vars under its own prefix in the app and pass
them in:

```ts
const us = shopifyAdminConfig({
  SHOPIFY_SHOP_DOMAIN: process.env.SHOPIFY_US_SHOP_DOMAIN,
  SHOPIFY_ADMIN_ACCESS_TOKEN: process.env.SHOPIFY_US_ADMIN_ACCESS_TOKEN,
  SHOPIFY_API_VERSION: process.env.SHOPIFY_API_VERSION,
});
```

Shopify ids are store-local: never use a customer or order id from one store against another.

## Test it

- **The package's unit tests** (`npm test` in the template) cover: config parsing, the request shape and
  headers, retries on 503, mutations refused, every error mapping in the table above (including errors
  next to partial data), no token or body in the logs, `searchValue` escaping and the id helpers.
- **Your loader:** test the client calls against a real local HTTP server and the mapping and paging
  against a stub client. `startServer` and `json` come from `@kwikit/bff-core/testing`:

  ```ts
  import { afterEach, expect, it } from "vitest";
  import { json, startServer, type TestServer } from "@kwikit/bff-core/testing";
  import { createShopifyAdminClient } from "@kwikit/shopify-admin-client";

  let server: TestServer | undefined;
  afterEach(async () => { await server?.close(); server = undefined; });

  it("reads the first order", async () => {
    // The handler gets (req, res, n): n is the 1-based request number, handy for "fail, then succeed".
    server = await startServer((_req, res) => json(res, 200, { data: { orders: { nodes: [{ name: "#1001" }] } } }));
    const client = createShopifyAdminClient(
      { shopDomain: "brand-test.myshopify.com", accessToken: "shpat_test", apiVersion: "2026-07" },
      { origin: server.url, sleep: async () => {} },          // origin: the test server; sleep: no real waits
    );
    expect(await client.query("{ orders(first: 1) { nodes { name } } }")).toEqual({ orders: { nodes: [{ name: "#1001" }] } });
    expect(server.requests[0].headers["x-shopify-access-token"]).toBe("shpat_test");
  });
  ```

- **Against the store:** run the smoke test above. In the template, `GET /api/health/upstreams` should
  also show `shopify: ok`. Then sign in as a rep who has orders and open the widget.

## Gotchas

- **Errors come back in a 200.** That's why there's one client.
- **Query cost.** Over 1000 points is rejected. `first: 250` on a connection with nested connections
  will fail; keep pages at 20–50 and nested `first:` small.
- **`read_all_orders`.** Without it, orders older than 60 days are silently missing (not an error).
- **Retired API versions don't fail.** Shopify answers with the oldest version it still supports, so a
  forgotten `SHOPIFY_API_VERSION` keeps working until a field it relies on changes. Move it up at least
  once a year.
- **Protected customer data.** A field the app isn't approved for fails the whole query with
  `UPSTREAM_ERROR`, even though Shopify sent the other fields. Select only the fields the widget shows.
- **Shopify's customer counters** (`numberOfOrders`, `amountSpent`) didn't match the customer's order
  list on NEWU's store (2 vs 11). Compute totals from the orders you fetched.
- **Search syntax.** An unquoted email or name in `query:` can change the search (`a OR email:*`).
  Always `searchValue()`.
- **Writes.** `query()` refuses mutations because it retries. A feature that writes needs its own
  method: no retries, and check `userErrors` in the payload (Shopify reports validation failures
  there, with HTTP 200 and no `errors`).
- **Never log** the token or response bodies: orders and customers are PII. bff-core's transport logs
  the path, status and timing only.

## Known limitations

- **The mutation check only looks at the start of the document** (`/^\s*mutation\b/i`). A mutation that
  starts with a `#` comment or a fragment, or follows a query in the same document, is not caught: it's
  sent to Shopify and retried on 429/5xx like a read. Never pass a mutation to `query()`.
- **ES modules only.** There's no CommonJS build: `require("@kwikit/shopify-admin-client")` fails with
  `ERR_PACKAGE_PATH_NOT_EXPORTED`.

## What this package does not do

- **Queries and loaders.** They belong to the brand repo (one per widget), as above.
- **Rep → customer resolution.** Email or metafield is a brand decision.
- **Token refresh / Dev Dashboard auth.** It takes a fixed access token. A client-credentials token
  from a Dev Dashboard app expires after 24 h, and nothing here fetches or renews it.
- **Mutations, webhooks, bulk operations, the Storefront API.** Add them when a feature needs them.

## Sources

1. Shopify, [Generate access tokens for admin-created custom apps](https://shopify.dev/docs/apps/build/authentication-authorization/legacy/admin-custom-apps):
   "You can no longer create new admin-created custom apps"; the token "doesn't expire". Changelog,
   [Admin-created custom apps now appear in the Dev Dashboard](https://shopify.dev/changelog/posts/admin-created-custom-apps-are-now-built-and-managed-in-the-dev-dashboard)
   (17 Nov 2026): "Existing Admin API access tokens continue to work."
2. Shopify, [Create apps using the Dev Dashboard](https://shopify.dev/docs/apps/build/dev-dashboard/create-apps-using-dev-dashboard):
   client ID and secret; "Tokens expire after 24 hours".
3. Shopify, [Authenticate an app for stores in your organization](https://shopify.dev/docs/apps/build/authentication-authorization/client-credentials-grant):
   the client-credentials grant "only works when the app and the store belong to the same Shopify
   organization" and "can't reach a store outside your organization, including a client's".
4. Shopify, [Work with protected customer data](https://shopify.dev/docs/apps/launch/protected-customer-data):
   name, address, email and phone are protected fields; requests for unapproved fields return
   "an HTTP 200 Ok response with an error message in the errors hash".
5. GitHub, [Working with the npm registry](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-npm-registry)
   and [About permissions for GitHub Packages](https://docs.github.com/en/packages/learn-github-packages/about-permissions-for-github-packages):
   "GitHub Packages only supports authentication using a personal access token (classic)", with
   `read:packages` to install.
6. Shopify, [About Shopify API versioning](https://shopify.dev/docs/api/usage/versioning): "Each stable
   version is supported for a minimum of 12 months"; "If your app targets an inaccessible version, Shopify
   falls forward and responds using the oldest accessible stable version."
