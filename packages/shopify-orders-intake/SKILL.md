---
name: integrate-shopify-orders
description: Use when an affiliate dashboard needs Shopify orders in its own database (team orders, customer orders, volume per order); when registering Shopify order webhooks for a store; when an order is missing, shows on the wrong rep, shows volume equal to its price, or keeps volume after a refund; or when a webhook answers 401 or 503.
---

# Integrate the Shopify orders intake

## Why this exists

Shopify is where the money happens; ByDesign is where commissions are computed. The dashboard sits
between them: it shows a rep their orders and the volume those orders earned, **without inventing
numbers**. AVA got this wrong three ways, and the package exists so no brand repeats them:

1. **It computed volume itself.** `cvCents = qvCents = amountCents`: CV and QV were the order total.
   It reached production and had to be force-hidden (`FORCE_HIDE_VOLUME = true`). Here, volume comes
   only from ByDesign through a `VolumeResolver`, and resolvers receive `VolumeInput`, which has **no
   money fields at all**. A test asserts that, and another scans the package for code setting `qv`/`cv`
   from a price.
2. **It ignored refunds.** No refund or cancel webhook was handled, so volume stayed after the money
   went back. Here every event (create, update, cancel, refund) re-reads the order, so `status`,
   `total_refunded` and the refund list are current.
3. **It trusted unverified payloads.** Orders were ingested even when neither the HMAC nor the Flow
   token verified. Here an unverified request is answered 401 **before anything is parsed or written**.

## How it works

```
webhook ─ verify (HMAC with the secret of the store it names) ─ order id ─┐
re-sync ─ one Admin API page, cursor saved after it ──────────────────────┼─ Admin API read of the order
retry ─── orders an earlier page couldn't store ──────────────────────────┤─ attribution (config keys)
                                                                          ├─ upsert (shop + order id)
                                                                          └─ volume from ByDesign, after the response
```

- **The webhook body is only a trigger.** The order is always re-read through `@kwikit/shopify-admin-client`,
  so webhooks and the re-sync store the same shape, and fields webhooks don't carry (customer and order
  metafields) are there. A forged number in a body can't reach the database.
- **Out-of-order events** are harmless: a row only changes when Shopify's `updatedAt` isn't older.
- **Volume is looked up after the 200** (`after()` in Next), since Shopify waits 5 s at most. If it
  fails, the re-sync retries; product-level volume is replaced once ByDesign has the order.
- **Shopify retries non-2xx answers for 48 h.** The route answers 503 when Shopify or the database is
  down, so outages heal; 401 for unverified, 400 for a signed body that isn't JSON.
- **A re-sync never skips an order for good.** An order that fails inside a page is recorded in
  `shopify_sync_failures`; the next run retries it first (`retryFailedOrders`). If even that record
  can't be written, the page stops and its cursor isn't saved, so the page is read again.

## Before you start: what to ask the client

| Question | Why it matters | Where it goes |
|---|---|---|
| Which stores (markets) are there, and their myshopify domains? | One config, secret and Admin token per store | `SHOPIFY_STORES` + `SHOPIFY_<KEY>_*` (or the unprefixed `SHOPIFY_*` for one store) |
| **Which field names the order's rep?** A customer metafield, an order metafield, a note (cart) attribute, or a tag? | Attribution is config, never guessed. **Ask before building** | `attribution.rep` |
| Which field names the sponsor (who referred them)? | Team/customer order screens | `attribution.sponsor` |
| What does a RepDID look like (digits only? prefix?) | Fields often hold names or made-up codes too; those must not attribute | `attribution.repDidPattern` |
| Does the ByDesign order sync store the Shopify order on `IntegrationReference`? As the numeric order id or the name (`#1440`)? | How the ByDesign order (and its recorded volume) is found | `byDesignVolume({ referenceId })` |
| Which ByDesign volume column is QV and which CV? | ByDesign's captions are often blank | `byDesignVolume({ columns })` |
| How is an autoship order recognised (channel, tag, metafield)? | Autoship products have their own ByDesign price rows | `inventory.priceType` (a function of the order) |
| Does the store put volume on carts or orders itself (metafields)? | **Not used**, whatever the answer: see "Where volume comes from". Ask so nobody wires it in later | Nowhere |
| Is the Admin app approved for **protected customer data** (customer object and email)? | The order read selects them; without approval every read fails (see "Shopify access") | The app's settings, before go-live |
| Should orders ever be matched to reps **by email**? | Off by default: emails change and are shared | `attribution.emailMatch` (explicit opt-in) |
| Does a refund reverse volume in the same commission period or the next? | Confirm with ByDesign. The dashboard stores the raw refund and leaves the comp effect to ByDesign | Skill notes, two-dashboard check |

## Install

Same registry setup as `@kwikit/shopify-admin-client`: the packages are on GitHub Packages.

1. **`.npmrc`** at the project root (commit it: it names the variable, not the token):

   ```ini
   @kwikit:registry=https://npm.pkg.github.com
   //npm.pkg.github.com/:_authToken=${NPM_TOKEN}
   ```

2. **`NPM_TOKEN`** in the environment wherever `npm install` / `npm ci` runs: your shell profile,
   Vercel's env vars, an Azure DevOps secret mapped onto the install step, or a Docker build secret
   (never `ARG`/`ENV`). It's a classic GitHub token with `read:packages`. The step-by-step, including
   the pipeline and Docker snippets and what E401/E403/E404 mean, is in the **integrate-shopify-admin**
   skill, section "Install". npm reads `NPM_TOKEN` from the environment, not from `.env`.
3. **Packages.** All of these are imported by your code or required by the intake:

   ```bash
   npm i @kwikit/shopify-orders-intake @kwikit/shopify-admin-client @kwikit/bff-core @kwikit/bydesign-client drizzle-orm pg
   npm i -D drizzle-kit @types/pg
   ```

   - `@kwikit/shopify-admin-client` and `@kwikit/bff-core`: the Admin API client the intake reads
     orders with, and its error type. Keep one copy of each (matching versions).
   - `@kwikit/bydesign-client`: the ByDesign client `byDesignVolume` reads volume through.
   - `drizzle-orm` (peer, `>=0.45 <1`) and `pg`: the Postgres store. `drizzle-kit` creates the tables.
4. **Give Claude Code this skill:** copy `node_modules/@kwikit/shopify-orders-intake/SKILL.md` to
   `.claude/skills/integrate-shopify-orders/SKILL.md` (again after upgrading).

## Database: Postgres and `DATABASE_URL`

The intake writes to Postgres (any provider: Neon, Vercel Postgres, RDS, a local Docker
`postgres:16`). Set `DATABASE_URL` (use the provider's **pooled** URL in serverless).

Tables: `shopify_orders` (unique on shop + order id, raw Admin node as JSONB), `shopify_sync_cursors`,
`shopify_sync_failures`, `shopify_store_secrets`. The schema is exported, so your migrations create them:

```ts
// src/server/db/schema.ts
export { shopifyOrders, shopifySyncCursors, shopifySyncFailures, shopifyStoreSecrets } from "@kwikit/shopify-orders-intake/drizzle";
```

```ts
// drizzle.config.ts
import { defineConfig } from "drizzle-kit";
export default defineConfig({ dialect: "postgresql", schema: "./src/server/db/schema.ts", out: "./drizzle", dbCredentials: { url: process.env.DATABASE_URL ?? "" } });
```

Then `npx drizzle-kit generate` (writes SQL to `./drizzle`, commit it) and apply it to `DATABASE_URL`.
In the template the schema is already listed and the migrations are in `./drizzle`: run `npm run db:migrate`.

**The template's scripts read `.env.local`, not `.env`.** `npm run db:migrate` and `npm run shopify:sync`
run with `--env-file-if-exists=.env.local`; Next (`npm run dev`) reads both. A `DATABASE_URL` or
`SHOPIFY_*` that is only in `.env` works in the app but not in the scripts.

## Shopify access

- **The Admin token:** how to get one (legacy custom app vs Dev Dashboard app) and where it goes is in
  the **integrate-shopify-admin** skill, sections "Before you start: what to ask the client" and
  "Per-brand config". The intake needs `read_orders`, `read_customers` and `read_all_orders` (orders
  older than 60 days).
- **Protected customer data.** The order read selects the customer (`customer { id … }`), its
  `defaultEmailAddress` and the customer metafields the attribution keys name. Those are protected
  customer data: the customer object, and email on top of it. Approve them in the Dev Dashboard → the
  app → Settings → Access requests → Protected customer data → Manage. Custom apps can enable the fields
  themselves; for an app created in the Shopify admin, email depends on the store's plan.
  - **What failure looks like:** Shopify answers HTTP 200 with an error ("This app is not approved to
    use the email field…"), and the client fails the whole read with `UPSTREAM_ERROR`. Webhooks answer
    503 (`orders_intake.webhook_failed`, `code: "UPSTREAM_ERROR"`), Shopify retries for 48 h and then
    drops the event; `shopify:sync` stops with an error on its first page and its cursor doesn't move.
    Nothing is stored, so the fix is approval, then a re-sync.
  - **Development stores don't enforce approval.** A test order on a dev store works without it; check
    the production store's app before go-live.

## Register the webhooks, per store

Four topics, all to `https://<dashboard>/api/webhooks/shopify/orders`, JSON format:
`orders/create`, `orders/updated`, `orders/cancelled`, `refunds/create` (`ORDER_TOPICS`).

**Either** in Shopify admin (simplest):
1. Settings → Notifications → Webhooks → **Create webhook**, once per topic, latest API version.
2. Copy the signing key shown at the bottom of that page into `SHOPIFY_<KEY>_WEBHOOK_SECRET`
   (one key per store for all its admin-created webhooks).
3. Use **Send test** on each webhook: the dashboard log shows `orders_intake.webhook_rejected` with
   `bad_signature` if the secret is wrong. Shopify's test order doesn't exist, so a correct setup logs
   nothing worse than `order_not_found`.

**Or** from the custom app (the one whose Admin token you use): declare the subscriptions in the app's
config (`shopify.app.toml` `[webhooks]`) or create them with `webhookSubscriptionCreate`. App
webhooks are signed with the **app's client secret**, so that's the store's `WEBHOOK_SECRET`.
`@kwikit/shopify-admin-client` refuses mutations on purpose; run the mutation from the CLI or GraphiQL.

The route must be public: in the template, `/api/webhooks` is in the middleware's public paths. The
HMAC is the check.

**Local development needs a public URL.** Shopify can't reach `localhost`. Run a tunnel and register
its https URL: `cloudflared tunnel --url http://localhost:3000` (or `ngrok http 3000`), then
`https://<tunnel-host>/api/webhooks/shopify/orders`. The URL changes on every start: update the
webhooks, and delete them when you're done (Shopify keeps retrying a dead URL).

**Vercel deployment protection.** Preview deployments behind Vercel Authentication answer Shopify with
Vercel's own 401 before the app runs, so the app logs nothing. Register webhooks on a domain that isn't
protected (production). To test a protected preview, append Vercel's Protection Bypass for Automation
secret to the URL (`?x-vercel-protection-bypass=<secret>`): it then sits in Shopify's webhook config
and access logs, so use it only on previews and rotate it afterwards.

## Env vars

| Variable | Needed | Read by |
|---|---|---|
| `DATABASE_URL` | yes | the Drizzle stores, migrations |
| `SHOPIFY_SHOP_DOMAIN`, `SHOPIFY_ADMIN_ACCESS_TOKEN`, `SHOPIFY_API_VERSION`, `SHOPIFY_WEBHOOK_SECRET` | one store | `intakeStoresFromEnv()` (store key `default`) |
| `SHOPIFY_STORES` | several stores | comma-separated keys, e.g. `us,hk`; then the per-store vars below |
| `SHOPIFY_<KEY>_SHOP_DOMAIN`, `SHOPIFY_<KEY>_ADMIN_ACCESS_TOKEN`, `SHOPIFY_<KEY>_WEBHOOK_SECRET` | per listed store | `intakeStoresFromEnv()` |
| `SHOPIFY_<KEY>_API_VERSION` | optional | falls back to `SHOPIFY_API_VERSION` |
| `SHOPIFY_FLOW_TOKEN` | optional | your wiring → `flowToken` (Shopify Flow posts; off when unset) |
| `SHOPIFY_SECRETS_KEY` | optional | `secretsKeyFromEnv()`: turns on encrypted credentials (32+ characters) |
| `BYDESIGN_API_BASE_URL`, `BYDESIGN_API_USERNAME`, `BYDESIGN_API_PASSWORD` | for volume | `byDesignConfig()` from `@kwikit/bydesign-client` |
| `BYDESIGN_ORDER_REFERENCE` (`order_id`/`order_name`), `BYDESIGN_VOLUME_PRICE_TYPE` | template wiring | `byDesignVolume({ referenceId, inventory })` in `src/server/bff/ordersIntake.ts` |
| `LOG_LEVEL` | optional | `@kwikit/bff-core` logging (`info` by default) |
| `NPM_TOKEN` | install only | npm, from the shell or CI, never `.env` |

## Wire it into an app

```ts
// src/server/ordersIntake.ts: one intake per process.
import { byDesignConfig, createByDesignClient } from "@kwikit/bydesign-client";
import { createShopifyAdminClient } from "@kwikit/shopify-admin-client";
import { byDesignVolume, createOrdersIntake, intakeStoresFromEnv, parseAttributionKey, type OrdersIntake } from "@kwikit/shopify-orders-intake";
import { createDrizzleOrderStore } from "@kwikit/shopify-orders-intake/drizzle";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

let intake: OrdersIntake | undefined;

export function ordersIntake(): OrdersIntake {
  if (intake) return intake;
  const byDesign = byDesignConfig();
  intake = createOrdersIntake({
    stores: intakeStoresFromEnv(),                                   // N stores from env
    adminClientFor: (store) => createShopifyAdminClient(store),
    store: createDrizzleOrderStore(drizzle(new Pool({ connectionString: process.env.DATABASE_URL, max: 5 }))),
    attribution: {
      // The keys the client named ("custom" is Shopify's default metafield namespace).
      rep: [parseAttributionKey("customer_metafield:custom.rep_id")],
      sponsor: [parseAttributionKey("order_metafield:custom.sponsor_id"), parseAttributionKey("customer_metafield:custom.sponsor_id")],
      repDidPattern: /^\d{1,12}$/,
    },
    // Volume only from ByDesign. Without ByDesign config, orders are stored with no volume ("—").
    volume: byDesign
      ? byDesignVolume({
          client: createByDesignClient(byDesign),
          columns: { cv: "volume1", qv: "volume2" },
          referenceId: "order_id",
          inventory: { priceType: (order) => (order.tags.includes("autoship") ? "Wholesale AutoShip" : "Wholesale") },
        })
      : undefined,
    flowToken: process.env.SHOPIFY_FLOW_TOKEN?.trim() || null,
  });
  return intake;
}
```

```ts
// src/app/api/webhooks/shopify/orders/route.ts: public; the HMAC is the check.
import { after } from "next/server";
import { ordersIntake } from "@/server/ordersIntake";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request): Promise<Response> {
  const raw = await req.text();                                      // the exact signed bytes
  try {
    const result = await ordersIntake().handleWebhook(raw, (name) => req.headers.get(name));
    if (result.background) after(result.background);                 // volume after the 200
    return Response.json(result.body, { status: result.status });
  } catch {
    // Not configured (no store, no database): 503, so Shopify keeps the event and retries.
    return Response.json({ ok: false, reason: "unavailable" }, { status: 503 });
  }
}
```

- **Re-sync:** per store, `await intake.retryFailedOrders(key)`, then `syncPage(key, { since })` until
  `hasMore` is false, then `resolveVolumes(key)`. The template's `npm run shopify:sync -- --since 2026-01-01`
  does exactly that (first load), then nightly without `--since`. It resumes from the saved cursor after
  a crash. Safe to run twice.
- In Next, add the intake to `transpilePackages` only if you compile it from source (inside the template);
  the published package is plain ESM.
- Another database: implement `OrderStore` (9 methods). `createMemoryOrderStore()` is for tests.

## Encrypted store credentials (optional)

By default each store's Admin token and webhook secret come from env. To set them at runtime (an admin
page, a one-off script) instead, set `SHOPIFY_SECRETS_KEY` (32+ random characters, e.g.
`openssl rand -base64 32`; keep it in the deployment's secrets). Values are stored AES-256-GCM encrypted
in `shopify_store_secrets`; a stored value wins over env, env is the fallback.

```ts
// src/server/storeSecrets.ts
import { createStoreSecrets, intakeStores, secretsKeyFromEnv } from "@kwikit/shopify-orders-intake";
import { createDrizzleSecretStore } from "@kwikit/shopify-orders-intake/drizzle";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

const db = drizzle(new Pool({ connectionString: process.env.DATABASE_URL, max: 5 }));
const key = secretsKeyFromEnv();                                     // null without SHOPIFY_SECRETS_KEY
export const secrets = key ? createStoreSecrets({ store: createDrizzleSecretStore(db), key }) : null;
// Pass as createOrdersIntake({ stores, … }): re-read per call, cached 30 s, so a change needs no restart.
export const stores = () => intakeStores({ secrets });

// From an admin action or a one-off script. "" or null clears a value (env applies again).
export async function rotateUsToken(token: string, by: string) {
  await secrets?.set("us", { adminToken: token }, by);
  return secrets?.status(["us"]);                                    // source, last 4, who set it; never the value
}
```

- Domains, API versions and the store list stay in env; only the two secrets can be stored.
- **Changing `SHOPIFY_SECRETS_KEY` makes stored values unreadable.** They fall back to env and
  `status()` shows `undecryptable: true`: set them again.
- The template wires this in `src/server/bff/ordersIntake.ts` (`storeSecrets()`); it has no admin page.

## Where volume comes from, and how to check it against ByDesign

`volume_source` on every order says which rule answered:

| Source | Rule | Trust |
|---|---|---|
| `bydesign_order` | The ByDesign order found via `IntegrationReference`: the volume ByDesign recorded on its top-level lines (kit components skipped) | The real number |
| `bydesign_inventory` | ByDesign product volume × quantity, from the `InventoryPrice` rows valid on the order date (filtered by price type / rank price type). **Only when every applicable row agrees**; otherwise none | Right for most products; replaced by `bydesign_order` once the order syncs |
| _null_ | Nothing answered. Shown as "—", never as 0 or as the price | — |

**Cart and order volume metafields are not a source.** A store may stamp volume on the order (e.g.
`<ns>.volume1` / `<ns>.volume2`), but those are copied from cart metafields at checkout, and the buyer's
browser can set cart metafields. Anyone could give their order any volume. The intake never reads them as
volume; `bydesign_inventory` already covers orders ByDesign doesn't have yet.

**Verify for a test rep:** pick an order with `volume_source = bydesign_order`; compare `qv`/`cv`
with the order in ByDesign (`api/order/Order/{id}/LineItemDetails`, or the back office). Then sum a
rep's `qv` for a week and compare with ByDesign's volume report for the same week. If they differ,
ByDesign is right: find which orders are missing or only have `bydesign_inventory`.

## Refunds and cancellations

- Every refund or cancel re-reads the order: `status` (`partially_refunded`, `refunded`,
  `cancelled`), `current_total_price`, `total_refunded` and each refund (id, date, amount) update.
- **Volume is not reduced by the package.** ByDesign decides whether and when a refund reverses volume
  (same period or next). The volume lookup reruns on each event, so it follows ByDesign once ByDesign
  reflects the return.
- Screens should hide or mark cancelled and refunded orders using `status`; AVA stored a status
  and never filtered on it.

## Test order: end to end on a dev store

1. **A development store** (Dev Dashboard → Stores), with the Admin app installed, its token and webhook
   secret in `.env.local`, `DATABASE_URL` set and `npm run db:migrate` done.
2. **Payments:** Settings → Payments → activate **(for testing) Bogus Gateway**. At checkout, card
   number `1` succeeds and `2` is declined; any name, a future expiry date, any CVV.
3. **A customer with the attribution key:** Settings → Custom data → Customers → add the definition the
   wiring reads (e.g. `custom.rep_id`, single line text). Open a customer and set it to a RepDID that
   matches `repDidPattern` (a real test rep, so the dashboard has someone to show it to).
4. **Webhooks** registered to your tunnel URL (see above), or skip them and use the re-sync in step 6.
5. **Place the order** as that customer: the storefront checkout with the Bogus Gateway, or Orders →
   Create order → pick the customer → Collect payment → Mark as paid.
6. **Check the stored row** (the webhook stores it within seconds; or run
   `npm run shopify:sync -- --since <today> --pages 1`):

   ```sql
   select shopify_order_id, name, status, rep_did, rep_source, sponsor_rep_did, volume_source, qv, cv, total_refunded
   from shopify_orders
   where shop_domain = 'your-dev-store.myshopify.com'
   order by shop_created_at desc
   limit 1;
   ```

   Expect `status = paid`, `rep_did` = the RepDID, `rep_source = customer_metafield:custom.rep_id`, and
   `volume_source` = `bydesign_order`, `bydesign_inventory` or null (null when the SKU isn't in ByDesign).
   Also check `select * from shopify_sync_failures;` is empty.
7. **Refund part of it** in Shopify: within seconds `status = partially_refunded` and `total_refunded` change.

A test order doesn't count in Shopify's customer order count (`numberOfOrders` stays 0, and a customer
search for `orders_count:>0` doesn't find them), so don't use that to find your test customers.

## Gotchas

- **Never derive volume from price**, not even "for now". It's the AVA story above. If no source has
  volume, show "—". **Never take volume from cart or order metafields** either: the buyer can set them.
- **Metafields aren't in webhook bodies.** That's one reason the package re-reads every order.
- **Shop domain header + HMAC:** the store is picked from `X-Shopify-Shop-Domain`, then the HMAC is
  checked with *that* store's secret. A request naming store B signed with A's secret is rejected.
- **Don't parse the body before verifying.** Next's `req.json()` loses the exact bytes; use `req.text()`.
- **Attribution is kept once stored.** It describes the order when placed; a later metafield change
  doesn't move old orders. Fix a wrong one in the database deliberately.
- **Shopify Flow** is off unless `flowToken` is set (bearer header only; AVA also took `?token=`,
  which leaks into logs). Flow bodies go through `sanitizeFlowJson`. One token for all stores.
- **`SHOPIFY_STORES=default`** is refused: `default` is the unprefixed single store.

## Known limits

- **Per order, the first 50 line items and the first 20 refunds are read.** Shopify's totals
  (`total_price`, `current_total_price`, `total_refunded`) are always complete, but the stored line and
  refund lists stop there, and `bydesign_inventory` volume would undercount an order with more than
  50 lines. Query cost per order is about 1 + 50 + 20, so keep `pageSize` around 10.
- `retryFailedOrders` takes 100 recorded failures per run (oldest first). A failure is never dropped:
  `attempts` grows until it's stored, so look at `shopify_sync_failures` when the sync prints failures.
- Refund volume is ByDesign's call (see above); the package stores the refund, not a volume change.

## Test it

- `npm test`: unverified webhooks write nothing (package and route level, including a wrong Flow token
  with Flow on); create/update/cancel/refund update status and refund totals; out-of-order events;
  attribution kept; N stores each verified with their own secret; re-sync pages, resumes from the
  cursor, is idempotent, and retries orders that failed inside a page on the next run; email matching
  only when enabled; volume only from ByDesign resolvers, with source, never from price; encrypted
  credentials (round trip, env fallback, key change, status without values). Storage tests run on
  memory and on Postgres (PGlite).
- **Scratch dry-run:** the test order above.
