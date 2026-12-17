# Source and AVA review: Shopify Admin client

The base is **NEWU's client**, not AVA's.

Reviewed:
- NEWU: `newulife-backoffice`, branch `1ame4r2z899-Reusable-Shopify-Client` @ `912ef75`
  (`src/server/bff/clients/shopify.ts`, `loaders/personalOrders.ts`, `loaders/README.md`). It is not on
  NEWU's `main` yet; it's in `staging` and `test`;
- AVA: `newulife/AVA-Affiliate-Dashboard`, `main` @ `9c94da0` (`server/src/lib/shopifyCustomers.js`).

Verdicts:
- **reused**: the logic was carried over, possibly cleaned up;
- **superseded**: we do it differently, for the reason given;
- **brand repo**: brand-specific, so it belongs in the brand's own code (and in the skill as an example);
- **left behind**: not carried over.

## NEWU client

| NEWU piece | Verdict | Where it went / why |
|---|---|---|
| `createShopifyClient`: endpoint, `X-Shopify-Access-Token`, retried reads (`idempotent: true`), `origin`/`timeoutMs`/`retries`/`sleep` options | reused | `createShopifyAdminClient` (renamed for the Admin API, since there's also a Storefront API) |
| `readGraphQLResponse`: 401/403 → denied, `THROTTLED` → rate limited, other errors → upstream error, no data → error | reused, extended | Also `ACCESS_DENIED` (missing scope) → `UPSTREAM_DENIED`, 404 → non-retryable `UPSTREAM_ERROR` with a hint, non-JSON → `UPSTREAM_ERROR` |
| `ping()` | reused | Same |
| `searchValue()` (quoting for search syntax) | reused | Exported, so every brand query uses it |
| `ShopifyPage<T>`, `ShopMoney` types | reused | Exported. They're Shopify's shapes, not NEWU's |
| `shopifyConfig()` in the app's `lib/config.ts` | reused, stricter | `shopifyAdminConfig()`. Same env names. Now requires a myshopify.com domain and a valid API version |
| `findCustomerByEmail`, `listCustomerOrders` and their types (API27) | brand repo | Each widget selects its own fields. In the template's `src/server/bff/loaders/personalOrders.ts`, on `client.query` |
| `loaders/personalOrders.ts`, its route, page and tests (mapping, paging, 30 s cache, totals from orders) | brand repo | Ported into the template app on the package (Personal Orders is live), and trimmed into the skill's worked example. Changes: a session without an email gives an empty history instead of failing, and the email is lowercased before the search and the cache key |
| `loaders/README.md` ("Adding a Shopify endpoint") | reused | The skill's worked example and "what to copy" list |
| `UNAUTHORIZED` error code (added to NEWU's `lib/errors.ts`) | left behind | bff-core has no such code; the template's routes answer `FORBIDDEN` without a session. Add it to bff-core if a brand needs a 401 |

## AVA `adminGraphql` (`lib/shopifyCustomers.js`)

| AVA piece | Verdict | Where it went / why |
|---|---|---|
| `adminGraphql(domain, query, variables)` | superseded | NEWU's client covers it, with retries and typed `BffError`s. AVA: no retries, plain `Error`s, 8 s timeout, unversioned fallback |
| GraphQL `errors` logged by count and returned **alongside partial data** | superseded | Any error fails the call. A widget showing half an answer as if complete is worse than an error |
| Two stores (`stg` / `prd`) with tokens from env or an admin-set secret, and `normalizeShopDomain` matching only configured domains | brand repo | One config and client per store (skill, "Several stores"). Admin-set secrets need a database; the template has none |
| `SHOPIFY_ADMIN_API_VERSION` defaulting to `2025-10` | superseded | The version is required. A silent default goes stale, and Shopify then silently answers with the oldest version it still supports (fields can change under the dashboard) |
| `customerByIdentifier` with the `apex.rep_id` metafield, then email | brand repo | A pre-integration question in the skill ("how is a rep linked to their Shopify customer?") |
| `fetchShopifyCustomersById` (batches of 100 via `nodes(ids:)`, failures logged and skipped) | left behind | A loader concern. Skipping failed batches silently is the partial-data problem above |
| Mutations (`customerAddressCreate`, `metafieldsSet`) with `assertNoUserErrors` | left behind | No NEWU endpoint writes. `query()` refuses mutations because it retries; the skill says how to add a write method (no retries, check `userErrors`) |
| `resolveOrderShopDomain` (store provenance of ingested orders) | left behind | Belongs to the orders intake (`shopify-orders-intake`) |

## Tests

NEWU's client tests are ported (request shape, retry on 503, throttling, other GraphQL errors, 401), plus
config parsing, mutation refusal, `ACCESS_DENIED`, errors next to partial data, 404, non-JSON, no
secrets or bodies in logs, and the helpers. The customer and orders method tests stay with the loader in
the brand repo.
